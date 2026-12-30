// Optional live compatibility check. Both CLIs operate only on a disposable local clone.
// node tests/upgrade-workspace.mjs <absolute path to alpha.1 dist/cli.mjs>
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { currentDraft } from './fixture-draft.mjs'

const previous = resolve(process.argv[2]),
  next = resolve('dist/cli.mjs')
const root = mkdtempSync(join(tmpdir(), 'capyflow-upgrade-'))
const main = join(root, 'main'),
  media = join(root, 'media')
const env = {
  ...process.env,
  CAPYFLOW_HOME: root,
  GIT_CONFIG_GLOBAL: join(root, 'empty'),
  GIT_CONFIG_NOSYSTEM: '1',
}
const run = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, env, encoding: 'utf8' }).trim()
const git = (cwd, ...args) => run(cwd, 'git', ...args)
const cf =
  (dir, bin) =>
  (...args) =>
    JSON.parse(run(dir, process.execPath, bin, ...args, '--json'))
try {
  assert.equal(run(root, process.execPath, previous, '--version'), '1.0.0-alpha.1')
  git(root, 'init', '-b', 'main', main)
  git(main, 'config', 'user.name', 'Fixture')
  git(main, 'config', 'user.email', 'fixture@example.invalid')
  writeFileSync(join(main, 'AGENTS.md'), 'Keep tracked rules.\n')
  const oldMain = cf(main, previous),
    old = cf(media, previous),
    updated = cf(media, next)
  oldMain('init', '--agents', 'opencode', '--apply')
  git(main, 'add', '-f', 'AGENTS.md', '.capyflow/config.yaml')
  git(main, 'commit', '-m', 'Shared rules')
  oldMain('branch', 'feat/media', '--base', 'main', '--worktree', media, '--apply')
  const { id } = old(
    'draft',
    'media',
    '--feature',
    'media',
    '--title',
    'Media',
    '--reason',
    'Control playback',
    '--task',
    'Probe',
    'Device',
    'UI',
    '--review',
    'off',
    '--stop',
    'development',
  )
  old('feature', 'media', '--requirements', 'Controls', '--design', 'Probe')
  old('confirm')
  old('task', 'done', '1')
  writeFileSync(join(media, 'probe.rs'), 'work in progress')
  const progress = join(main, '.git', 'capyflow', 'active', id + '.md')
  const raw = readFileSync(progress),
    before = old('status')
  const instructions = readFileSync(join(media, 'AGENTS.md'))
  assert.ok(updated('update').changes.some((c) => c.file.endsWith('references/workspace.md')))
  updated('update', '--apply')
  const after = updated('status')
  assert.deepEqual(after, {
    ...before,
    workspaceSetup: null,
    verificationStatus: 'missing',
    observed: { ...before.observed, includedCommit: null, mergeStatus: 'unknown' },
  })
  assert.deepEqual(readFileSync(progress), raw)
  assert.deepEqual(readFileSync(join(media, 'AGENTS.md')), instructions)
  assert.equal(readFileSync(join(media, 'probe.rs'), 'utf8'), 'work in progress')
  // The old Git hook still points at a different CLI path in this isolated test.
  assert.deepEqual(
    updated('doctor').problems.filter((p) => !p.startsWith('Unavailable hook:')),
    [],
  )
  updated('task', 'done', '2')
  assert.equal(old('status').next, 'UI')
  // A completed check on the other checkout must stay valid if the working tree is unchanged.
  oldMain(
    'draft',
    'rules',
    '--feature',
    'rules',
    '--title',
    'Rules',
    '--reason',
    'Keep project rules',
    '--task',
    'Check instructions',
    '--review',
    'off',
    '--stop',
    'development',
  )
  oldMain('feature', 'rules', '--requirements', 'Keep tracked rules', '--design', 'Preserve AGENTS.md')
  oldMain('confirm')
  assert.match(readFileSync(join(main, 'AGENTS.md'), 'utf8'), /Keep tracked rules/)
  oldMain('task', 'done', '1')
  oldMain(
    'verify',
    '--checks',
    JSON.stringify({ test: { status: 'passed', evidence: 'AGENTS.md contains original rules' } }),
    '--accepted',
    'Tracked rules preserved',
  )
  const verified = oldMain('status'),
    updatedMain = cf(main, next)
  assert.ok(verified.evidenceCurrent)
  updatedMain('update', '--apply')
  assert.deepEqual(updatedMain('status'), {
    ...verified,
    workspaceSetup: null,
    verificationStatus: 'current',
    observed: { ...verified.observed, includedCommit: null, mergeStatus: 'unknown' },
  })
  updatedMain('complete')
  assert.ok(oldMain('status').ready)
  const modern = currentDraft(
    updatedMain,
    'draft',
    'other',
    '--title',
    'Other',
    '--feature',
    'other',
    '--reason',
    'Parallel work',
    '--review',
    'off',
    '--stop',
    'development',
  )
  assert.equal(oldMain('status').selected, modern.id)
  assert.equal(old('status').selected, id)
  console.log('alpha.1 -> current: progress, snapshot, tracked instructions and mixed worktrees verified')
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
