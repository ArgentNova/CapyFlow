import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from 'vitest'
import { cli, fixture } from './support.js'
import { run } from '../src/git.js'

function setup() {
  const r = fixture(false)
  const cf = (...args: string[]) => {
    const result = cli(r, ...args)
    expect(result.status, result.data.error).toBe(0)
    return result.data
  }
  const write = (file: string, text: string) => fs.writeFileSync(r.file(file), text + '\n')
  const init = () => cf('init', '--agents', 'opencode', 'claude-code', '--apply')
  const start = (review = 'off') => {
    cf(
      'feature',
      'exports',
      '--requirements',
      'Retain for seven days',
      '--design',
      'Return seven days from retention()',
    )
    const branch = r.git('branch', '--show-current').trim()
    const args = [
      'draft',
      'retention',
      '--mode',
      'current',
      '--branch',
      branch,
      '--base',
      branch,
      '--feature',
      'exports',
      '--title',
      'Retention',
      '--task',
      'Test seven days',
      '--reason',
      'Save reports',
      '--review',
      review,
      '--stop',
      'development',
    ]
    const { id } = cf(...args, '--approve', cf(...args, '--preview').token)
    cf('confirm')
    return id
  }
  const verify = (days: number) => {
    const result = run(r.root, process.execPath, ['--test', 'retention.test.mjs'])
    expect(result).toContain('pass 1')
    cf(
      'verify',
      '--checks',
      JSON.stringify({ test: { status: 'passed', evidence: 'node --test retention.test.mjs passed' } }),
      '--accepted',
      `retention() returned ${days}`,
    )
    const { snapshot } = cf('review', 'start')
    for (const reviewer of ['spec', 'code']) {
      const file = `.capyflow/local/${reviewer}.json`
      write(file, JSON.stringify({ reviewer, snapshot, summary: 'Synthetic gate test', findings: [] }))
      cf('review', 'submit', '--file', file)
    }
  }
  const implement = (days: number) => write('retention.mjs', `export const retention = () => ${days}`)
  const check = (days: number) =>
    write(
      'retention.test.mjs',
      `import assert from 'node:assert/strict';import {retention} from './retention.mjs';assert.equal(retention(),${days})`,
    )
  return { r, cf, write, init, start, verify, implement, check }
}

test('E2E-04: looking up a paused change and a typo repair preserve selection and tasks', () => {
  const { r, cf, write, init, start } = setup()
  init()
  const id = start()
  cf('pause')
  write('README.md', 'Export reporrts')
  const before = cf('status')
  expect(cf('show', id).documents[0].text).toContain('Save reports')
  expect(cf('status')).toEqual(before)
  write('README.md', 'Export reports')
  expect(cf('list')).toHaveLength(1)
  expect(cf('status')).toMatchObject({
    selected: id,
    checkpoint: 'paused',
    state: before.state,
    tasks: before.tasks,
  })
  expect(r.git('diff', '--cached', '--name-only')).toBe('')
})

test('E2E-05: reviewed retention revision invalidates evidence and survives a local squash', () => {
  const { r, cf, write, init, start, verify, implement, check } = setup()
  r.git('switch', '-c', 'retention')
  init()
  const id = start('on')
  implement(7)
  check(7)
  cf('task', 'done', '1')
  verify(7)
  expect(cf('status')).toMatchObject({ reviewCurrent: true, checkpoint: 'complete' })
  for (const name of ['requirements', 'design']) {
    const file = `docs/capyflow/features/exports/${name}.md`
    write(file, fs.readFileSync(r.file(file), 'utf8').replace('seven days', 'one day'))
  }
  expect(cf('status')).toMatchObject({ checkpoint: 'reconfirm', evidenceCurrent: false })
  expect(cli(r, 'complete').status).toBe(1)
  const reason = 'Reduce storage costs with a one-day retention window'
  expect(cf('confirm', '--revision', reason).id).toBe(id)
  cf('task', 'add', 'Check one day')
  check(1)
  expect(() => run(r.root, process.execPath, ['--test', 'retention.test.mjs'])).toThrow(/7 !== 1/)
  implement(1)
  cf('task', 'done', '2')
  verify(1)
  expect(cf('complete').review.prior).toHaveLength(2)
  expect(cli(r, 'commit', '--files', 'retention.mjs').data.error).toMatch(/Delivery stop/)
  cf('limit', 'commit')
  const files = cf('status').changes.map((x: { path: string }) => x.path)
  const args = ['commit', '--files', ...files]
  cf(...args, '--approve', cf(...args).token)
  expect(cf('status')).toMatchObject({ ready: true, reviewCurrent: true })
  const bare = r.root + '-origin'
  r.git('clone', '--bare', '--no-hardlinks', '.', bare)
  r.git('remote', 'add', 'origin', bare)
  const refs = r.git('--git-dir', bare, 'show-ref')
  expect(refs).toContain(`${r.rev('HEAD')} refs/heads/retention`)
  r.git('switch', 'main')
  write('keep.txt', 'untracked')
  r.git('merge', '--squash', 'retention')
  r.git('commit', '-m', 'Squashed retention policy')
  expect(cf('show', id, '--at', 'main').documents[0].text).toContain(reason)
  expect(r.git('status', '--porcelain').trim()).toBe('?? keep.txt')
  expect(fs.readFileSync(r.file('keep.txt'), 'utf8')).toBe('untracked\n')
  expect(r.git('--git-dir', bare, 'show-ref')).toBe(refs)
})

test('E2E-08: partial commit cannot reuse review for the outgoing tree', () => {
  const { r, cf, init, start, verify, implement, check } = setup()
  init()
  cf('config', '--set', JSON.stringify({ git: { requireReview: ['release'] } }), '--apply')
  start('on')
  implement(7)
  check(7)
  cf('task', 'done', '1')
  verify(7)
  cf('complete')
  cf('limit', 'commit')
  const args = ['commit', '--files', 'retention.mjs']
  cf(...args, '--approve', cf(...args).token)
  const ref = r.git('rev-parse', 'HEAD').trim()
  const hook = path.join(r.common, 'hooks/pre-push')
  const input = `refs/heads/main ${ref} refs/heads/release ${'0'.repeat(40)}\n`
  expect(fs.existsSync(hook)).toBe(true)
  fs.writeFileSync(r.local('outgoing'), input)
  expect(() =>
    r.git('hook', 'run', '--to-stdin=.capyflow/local/outgoing', 'pre-push', '--', 'origin', 'local'),
  ).toThrow(/needs review/)
  expect(r.git('remote')).toBe('')
})

test('E2E-12: cancel and reopen keep files; project commands stay inert through install and hooks', () => {
  const { r, cf, write, init, start } = setup()
  fs.mkdirSync(r.file('.capyflow'))
  write('.capyflow/config.yaml', `version: 1\nverification:\n  test: node marker.mjs`)
  write('marker.mjs', `import fs from 'node:fs';fs.writeFileSync('ran.txt','unexpected')`)
  r.git('add', '.capyflow/config.yaml', 'marker.mjs')
  r.git('commit', '-m', 'Inherited project rules')
  init()
  const id = start()
  write('pending.mjs', '// in progress')
  const before = cf('status')
  cf('cancel')
  expect(cf('status').checkpoint).toBe('cancelled')
  cf('reopen', id)
  expect(cf('status')).toMatchObject({ selected: id, tasks: before.tasks, snapshot: before.snapshot })
  r.git('add', 'docs')
  r.git('commit', '-m', 'Fixture progress')
  const outgoing = `refs/heads/main ${r.rev('HEAD')} refs/heads/feedback ${'0'.repeat(40)}\n`
  fs.writeFileSync(r.local('outgoing'), outgoing)
  r.git('hook', 'run', '--to-stdin=.capyflow/local/outgoing', 'pre-push', '--', 'origin', 'local')
  const manifest = r.local('install.json')
  const saved = fs.readFileSync(manifest, 'utf8')
  fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(saved), schemaVersion: 99 }))
  const incompatible = fs.readFileSync(manifest)
  expect(cli(r, 'update', '--apply').status).toBe(1)
  expect(fs.readFileSync(manifest)).toEqual(incompatible)
  fs.writeFileSync(manifest, saved)
  cf('uninstall', '--apply')
  expect(cf('status')).toMatchObject({ selected: id, tasks: before.tasks })
  expect(fs.existsSync(r.file('ran.txt'))).toBe(false)
  expect(fs.readFileSync(r.file('pending.mjs'), 'utf8')).toContain('in progress')
})
