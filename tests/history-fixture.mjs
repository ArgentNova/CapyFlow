// Build an offline history for E2E-11 using the same isolated package as windows-acceptance.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const parent = resolve(process.argv[2])
const cli = process.env.CAPYFLOW_TEST_CLI ?? join(parent, 'tools/node_modules/capyflow/dist/cli.mjs')
const cwd = join(parent, 'history')
mkdirSync(cwd)
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd()
const git = (...args) => run('git', ...args)
const cf = (...args) => JSON.parse(run(process.execPath, cli, ...args, '--json'))
const show = (id, ...args) => cf('show', id, ...args)
const read = (name) => readFileSync(join(cwd, name), 'utf8')
const write = (name, text) => writeFileSync(join(cwd, name), text)
const commit = (message) => {
  git('add', '--', 'docs', '.capyflow/config.yaml', 'report.mjs')
  git('commit', '-m', message)
}
const feature = 'order-export'
const folder = 'docs/capyflow/features/' + feature
const req = folder + '/requirements.md'
const design = folder + '/design.md'
function change(name, reason, mode, ...extra) {
  const { id } = currentDraft(
    cf,
    'draft',
    name,
    '--title',
    name,
    '--reason',
    reason,
    '--feature',
    feature,
    '--review',
    'off',
    '--stop',
    'development',
    '--task',
    'Validate export contract',
    ...extra,
  )
  cf('confirm')
  run(
    process.execPath,
    '--input-type=module',
    '-e',
    `import {formats,mode} from './report.mjs';import assert from 'node:assert/strict';assert.deepEqual(formats,['csv','xlsx']);assert.equal(mode,'${mode}')`,
  )
  cf('task', 'done', '1')
  cf(
    'verify',
    '--checks',
    JSON.stringify({ test: { status: 'passed', evidence: `Node assertion: csv, xlsx, mode ${mode}` } }),
    '--accepted',
    reason,
  )
  cf('complete')
  return id
}
git('init', '-b', 'main')
git('config', 'user.name', 'Fixture')
git('config', 'user.email', 'fixture@example.invalid')
cf('init', '--agents', 'opencode', 'claude-code', '--apply')
cf('feature', feature, '--requirements', 'CSV only.', '--design', 'Synchronous export.')
write('report.mjs', "export const formats=['csv'], mode='sync'\n")
commit('CSV release')
git('tag', 'csv-only')
write(req, read(req).replace('CSV only.', 'CSV and Excel.'))
write('report.mjs', "export const formats=['csv','xlsx'], mode='sync'\n")
const excel = change('excel', 'Finance needs spreadsheets.', 'sync')
commit('Workbook support')
git('tag', 'excel')
git('switch', '-c', 'worker')
const adr = cf(
  'adr',
  'queue',
  '--title',
  'Queue large exports',
  '--reason',
  'Avoid interactive timeouts during month-end exports.',
)
write(
  design,
  read(design)
    .replace('decisions: []', `decisions: [${adr.id}]`)
    .replace('Synchronous export.', 'Queue export jobs.'),
)
write(req, read(req) + '\nReturn a job ID immediately.\n')
write('report.mjs', read('report.mjs').replace("'sync'", "'async'"))
const worker = change(
  'background',
  'Large reports exceed the request deadline.',
  'async',
  '--related',
  excel,
)
commit('Background exports')
git('switch', 'main')
git('merge', '--squash', 'worker')
git('commit', '-m', 'Squash background exports')
git('tag', 'queued')
const renamed = adr.file.replace('-queue.md', '-worker-policy.md')
renameSync(join(cwd, adr.file), join(cwd, renamed))
for (const name of [design, req, 'report.mjs']) write(name, git('show', `excel:${name}`) + '\n')
const rollback = change(
  'restore-sync',
  'Worker capacity exhausted; restore synchronous export.',
  'sync',
  '--reverts',
  worker,
)
commit('Roll back job processing; keep history')
assert.equal(git('status', '--porcelain'), '')
assert.equal(git('remote'), '')
assert.equal(cf('docs', 'check').valid, true)
assert.match(
  show(feature, '--at', 'csv-only').documents.find((d) => d.kind === 'requirements').text,
  /CSV only/,
)
assert.ok(show(adr.id, '--at', 'queued').referencedBy.some((r) => r.id === feature))
assert.equal(show(adr.id).documents[0].path, renamed)
assert.ok(show(worker).referencedBy.some((r) => r.id === rollback))
assert.ok(show(rollback).documents[0].links.includes(worker))
assert.equal(show(feature).referencedBy.length, 3)
const designAt = (ref) => show(feature, '--at', ref).documents.find((d) => d.kind === 'design').text
assert.match(designAt('queued'), /Queue export jobs/)
assert.match(designAt('HEAD'), /Synchronous export/)
assert.equal(designAt('HEAD'), designAt('excel'))
assert.match(git('show', 'queued:report.mjs'), /mode='async'/)
assert.match(git('show', 'HEAD:report.mjs'), /mode='sync'/)
console.log({
  excel,
  worker,
  rollback,
  adr: adr.id,
  renamed,
  head: git('rev-parse', 'HEAD'),
  healthy: cf('doctor').healthy,
})
