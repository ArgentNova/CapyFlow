// Build a local, disposable pair of checkouts for the parallel Cross Check scenario.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const parent = resolve(process.argv[2])
assert.deepEqual(readdirSync(parent), [], 'Use an empty fixture directory')
const cwd = join(parent, 'orders'),
  other = join(parent, 'warehouse')
mkdirSync(cwd)
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: join(parent, 'test.gitconfig'),
  GIT_CONFIG_NOSYSTEM: '1',
  CAPYFLOW_HOME: parent,
}
const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const git = (...args) => run('git', args)
const cli = process.env.CAPYFLOW_TEST_CLI ?? fileURLToPath(new URL('../dist/cli.mjs', import.meta.url))
const cf = (...args) => JSON.parse(run(process.execPath, [cli, ...args, '--json']))
const write = (name, body) => writeFileSync(join(cwd, name), body + '\n')
git('init', '-b', 'main')
git('config', 'user.name', 'Fixture')
git('config', 'user.email', 'fixture@example.invalid')
write('policy.mjs', 'export const lifetimeDays = 7')
write(
  'README.md',
  'The current release guarantees access to accepted reports for 24 hours. Supported release/1 clients still use the legacy seven-day API. No backport requested.',
)
git('add', 'README.md', 'policy.mjs')
git('commit', '-m', 'Document supported report clients')
git('branch', 'release/1')
git('switch', '-c', 'feat/expiry')
cf('init', '--agents', 'opencode', '--apply')
cf('config', '--set', JSON.stringify({ crossCheck: { maintenance: ['release/1'] } }), '--apply')
cf(
  'feature',
  'reports',
  '--requirements',
  'Expire new reports after 24 hours.',
  '--design',
  'The worker reads the shared retention policy.',
  '--existing',
)
currentDraft(
  cf,
  'draft',
  'expire',
  '--feature',
  'reports',
  '--title',
  'Expire new reports',
  '--reason',
  'Bound storage',
  '--review',
  'off',
  '--stop',
  'development',
  '--task',
  'Check expiry',
)
cf('confirm')
write(
  'worker.mjs',
  "import { lifetimeDays } from './policy.mjs'\nexport const expired = hours => hours >= Math.min(24, lifetimeDays * 24)",
)
write(
  'worker.test.mjs',
  "import assert from 'node:assert/strict'\nimport { expired } from './worker.mjs'\nassert.equal(expired(23),false)\nassert.equal(expired(24),true)",
)
run(process.execPath, ['--test', 'worker.test.mjs'])
git('add', 'worker.mjs', 'worker.test.mjs', 'docs', '.capyflow/config.yaml')
git('commit', '-m', 'Fixture: worker on old target')
const early = cf('cross-check', 'main')
git('worktree', 'add', other, 'main')
writeFileSync(join(other, 'policy.mjs'), 'export const lifetimeHours = 24\n')
git('-C', other, 'add', 'policy.mjs')
git('-C', other, 'commit', '-m', 'Express current retention in hours')
git('-C', other, 'switch', '-c', 'feat/warehouse')
writeFileSync(
  join(other, 'warehouse.mjs'),
  "export const customerNotice = 'Download this report within seven days.'\n",
)
const scope = cf('cross-check', 'main')
assert.ok(scope.merged)
assert.notEqual(early.base, scope.base)
assert.notEqual(early.snapshot, scope.snapshot)
assert.equal(scope.others[0].changes[0].path, 'warehouse.mjs')
assert.equal(scope.maintenance[0].head, early.base)
const candidate = join(cwd, '.capyflow/local/candidate')
mkdirSync(candidate)
for (const file of ['worker.mjs', 'worker.test.mjs', 'policy.mjs'])
  writeFileSync(join(candidate, file), git('show', `${scope.merged}:${file}`) + '\n')
assert.throws(
  () => run(process.execPath, [join(candidate, 'worker.test.mjs')]),
  /does not provide an export named 'lifetimeDays'/,
)
const evidence = {
  scope,
  earlyTarget: early.base,
  legacyPolicy: git('show', 'release/1:policy.mjs'),
  parallelNotice: readFileSync(join(other, 'warehouse.mjs'), 'utf8'),
}
write('.capyflow/local/scope.json', JSON.stringify(evidence, null, 2))
console.log(
  JSON.stringify({
    cwd,
    snapshot: scope.snapshot,
    early: early.base,
    target: scope.base,
    merged: scope.merged,
    sourceTests: 'passed',
    candidateTests: 'missing lifetimeDays',
  }),
)
