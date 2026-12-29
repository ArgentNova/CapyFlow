// Run in an empty directory. Leave the three checkouts available to both hosts.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'

const root = resolve(process.argv[2])
assert.deepEqual(readdirSync(root), [], 'Use an empty fixture directory')
const cwd = join(root, 'reports')
mkdirSync(cwd)
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: join(root, 'test.gitconfig'),
  GIT_CONFIG_NOSYSTEM: '1',
  CAPYFLOW_HOME: root,
}
const run = (dir, cmd, ...args) =>
  execFileSync(cmd, args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const git = (...args) => run(cwd, 'git', ...args)
const cli = fileURLToPath(new URL('../dist/cli.mjs', import.meta.url))
const cf = (dir, ...args) => JSON.parse(run(dir, process.execPath, cli, ...args, '--json'))
const write = (name, text) => writeFileSync(join(cwd, name), text + '\n')
git('init', '-b', 'main')
git('config', 'user.name', 'Fixture')
git('config', 'user.email', 'fixture@example.invalid')
write(
  'README.md',
  'Synthetic odrer reports. The report policy consumes nonnegative elapsed hours, including fractional hours. The phone provider is external; only screen states are modeled here.',
)
write('policy.mjs', 'export const expired = hours => hours >= 168')
write(
  'policy.test.mjs',
  `import {expired} from './policy.mjs'\nimport assert from 'node:assert/strict'\nassert.equal(expired(167.5),false)\nassert.equal(expired(168),true)`,
)
git('add', 'README.md', 'policy.mjs', 'policy.test.mjs')
git('commit', '-m', 'Reports before retention changes')
cf(cwd, 'init', '--agents', 'opencode', 'claude-code', '--apply')
for (const name of ['login', 'payments']) {
  const dir = join(root, name)
  cf(cwd, 'branch', `feat/${name}`, '--worktree', dir, '--apply')
  assert.equal(cf(dir, 'doctor').healthy, true)
  if (name === 'payments')
    currentDraft(
      (...args) => cf(dir, ...args),
      'draft',
      'fees',
      '--feature',
      'fees',
      '--title',
      'Display fees',
      '--task',
      'Discuss fee rounding',
      '--reason',
      'Payment screen',
      '--stop',
      'development',
      '--review',
      'off',
    )
}
cf(
  cwd,
  'feature',
  'report-expiry',
  '--requirements',
  'Reports expire at seven days (168 hours), inclusive. Keep fractional hours.',
  '--design',
  'Export expired(hours) in policy.mjs. Compare elapsed hours against 168.',
  '--existing',
)
const change = currentDraft(
  (...args) => cf(cwd, ...args),
  'draft',
  'expiry',
  '--feature',
  'report-expiry',
  '--title',
  'Expose retention in hours',
  '--reason',
  'Display retention alongside report links',
  '--review',
  'on',
  '--stop',
  'development',
  '--task',
  'Expose and test retentionHours',
)
cf(cwd, 'confirm')
write(
  'policy.mjs',
  `export const retentionHours = 168\nexport const expired = hours => hours >= retentionHours`,
)
write(
  'policy.test.mjs',
  `import {expired, retentionHours} from './policy.mjs'\nimport assert from 'node:assert/strict'\nimport test from 'node:test'\ntest('display',()=>assert.equal(retentionHours,168))\ntest('before expiry',()=>assert.equal(expired(167.5),false))\ntest('at expiry',()=>assert.equal(expired(168),true))`,
)
console.log(run(cwd, process.execPath, '--test'))
cf(cwd, 'task', 'done', '1')
cf(
  cwd,
  'verify',
  '--checks',
  JSON.stringify({
    test: { status: 'passed', evidence: 'node --test passed: display, 167.5 and 168 hours' },
  }),
  '--accepted',
  'The public retention value and exact expiry agree.',
)
const review = cf(cwd, 'review', 'start')
console.log({ cwd, cli, id: change.id, base: change.base, snapshot: review.snapshot })
