import { expect, test } from 'vitest'
import fs from 'node:fs'
import { configure } from '../src/config.js'
import { Repo } from '../src/git.js'
import { feature } from '../src/knowledge.js'
import { confirm, draft, edit, lifecycle, load, selected, status } from '../src/workflow.js'
import { branch, pr } from '../src/delivery.js'
import { start, workspaceOptions } from '../src/workspace.js'
import { cli, fixture } from './support.js'

const options = {
  title: 'Remote control',
  feature: ['media'],
  reason: 'Play and pause',
  task: ['Check playback'],
  mode: 'current',
  base: 'main',
  branch: 'main',
  review: 'off',
  stop: 'development',
}
function preview(r: Repo, changes = {}) {
  const result = start(r, 'media', { ...options, ...changes, preview: true })
  if (!('token' in result)) throw new Error('Expected a read-only preview')
  return result
}

test('native setup instructions and CLI: no silent draft, no writes until matching confirmation', () => {
  const r = fixture()
  for (const host of ['.opencode', '.claude']) {
    const skill = fs.readFileSync(r.file(`${host}/skills/capyflow/references/workspace.md`), 'utf8')
    expect(skill).toContain('AskUserQuestion')
    expect(skill).toContain('`question`')
  }
  const args = [
    'draft',
    'media',
    '--title',
    'Media',
    '--feature',
    'media',
    '--reason',
    'Controls',
    '--review',
    'off',
    '--stop',
    'development',
  ]
  expect(cli(r, ...args).status).toBe(1)
  args.push(
    '--base',
    'main',
    '--mode',
    'worktree',
    '--branch',
    'feat/media',
    '--worktree',
    r.root + ' media',
  )
  expect(cli(r, ...args).status).toBe(1)
  const tree = r.snapshot()
  const p = cli(r, ...args, '--preview').data
  expect(p).toMatchObject({
    applied: false,
    workspace: { baseBranch: 'refs/heads/main', baseCommit: r.head },
  })
  expect(cli(r, ...args, '--approve', p.token, '--task', 'Other work').status).toBe(1)
  expect(fs.existsSync(p.workspace.root)).toBe(false)
  expect(selected(r)).toBeUndefined()
  const d = cli(r, ...args, '--approve', p.token)
  expect(d.status, d.data.error).toBe(0)
  const w = new Repo(p.workspace.root)
  expect(status(w)).toMatchObject({
    selected: d.data.id,
    branch: 'feat/media',
    workspaceSetup: p.workspace,
    checkpoint: 'confirm',
  })
  expect(cli(r, ...args, '--approve', p.token).status).toBe(1)
  expect(r.snapshot()).toBe(tree)
  expect(selected(r)).toBeUndefined()
  expect(workspaceOptions(r).branches.find((b) => b.name === 'feat/media')?.worktree).toBe(w.root)
  const reuse = { mode: 'reuse', branch: 'feat/media', worktree: w.root }
  expect(() => preview(r, reuse)).toThrow(/Pause current work/)
  expect(() => preview(r, { mode: 'worktree', branch: 'feat/other', worktree: w.file('nested') })).toThrow(
    /outside existing worktrees/,
  )
  lifecycle(w, 'cancel')
  const file = w.file('unrelated.txt')
  fs.writeFileSync(file, 'first')
  const plan = preview(r, reuse)
  fs.writeFileSync(file, 'second')
  expect(() => start(r, 'media', { ...options, ...reuse, approve: plan.token })).toThrow(/preview changed/)
  start(r, 'media', { ...options, ...reuse, approve: preview(r, reuse).token })
  expect(selected(w)).not.toBe(d.data.id)
  expect(selected(r)).toBeUndefined()
  expect(fs.readFileSync(file, 'utf8')).toBe('second')
})

test('switch refuses ignored file collisions and preflights the rules on the selected branch', () => {
  const r = fixture(false)
  configure(r, 'project', {}, true)
  r.git('add', '.capyflow/config.yaml')
  r.git('commit', '-m', 'Configuration')
  r.git('switch', '-c', 'other')
  configure(r, 'project', { git: { requireReview: ['other'] } }, true)
  fs.writeFileSync(r.file('local.txt'), 'tracked')
  r.git('add', 'local.txt', '.capyflow/config.yaml')
  r.git('commit', '-m', 'Stricter rules')
  r.git('switch', 'main')
  expect(cli(r, 'init', '--agents', 'opencode', '--apply').status).toBe(0)
  fs.appendFileSync(r.common + '/info/exclude', '\n/local.txt\n')
  fs.writeFileSync(r.file('local.txt'), 'private settings')
  const source = new Repo(r.root),
    reuse = { mode: 'reuse', branch: 'other' }
  expect(() => preview(source, reuse)).toThrow(/review is required in target/)
  const approved = { ...reuse, review: 'on' }
  const p = preview(source, approved)
  expect(() => start(source, 'media', { ...options, ...approved, approve: p.token })).toThrow(/git switch/)
  expect(new Repo(r.root).branch).toBe('main')
  expect(selected(r)).toBeUndefined()
  expect(fs.readFileSync(r.file('local.txt'), 'utf8')).toBe('private settings')
})

test('cannot clear a stop or silently replace the approved PR target', () => {
  const r = fixture()
  expect(() => preview(r, { stop: 'unset' })).toThrow()
  const plan = { stop: 'pr', target: 'release' }
  start(r, 'media', { ...options, ...plan, approve: preview(r, plan).token })
  feature(r, 'media', 'Controls', 'Probe')
  confirm(r)
  expect(cli(r, 'limit', 'unset').status).toBe(1)
  expect(load(r).state.delivery.stop).toBe('pr')
  expect(() => pr(r, 'origin', 'other', 'body')).toThrow(/Confirmed PR target: release/)
})

test('local, remote and protected bases: reject ambiguity, policy conflicts and moved refs', () => {
  const r = fixture()
  configure(r, 'project', { git: { protectedBranches: ['main'] }, review: { required: true } }, true)
  r.git('update-ref', 'refs/remotes/origin/main', r.head!)
  r.git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
  r.git('branch', 'origin/main')
  const info = workspaceOptions(r)
  expect(info.branches).toHaveLength(3)
  expect(info.branches.find((b) => b.name === 'main')).toMatchObject({ protected: true })
  expect(() => preview(r)).toThrow(/Protected/)
  const dest = {
    mode: 'worktree',
    branch: 'feat/remote',
    worktree: r.root + ' remote',
    base: 'refs/remotes/origin/main',
  }
  expect(() => preview(r, dest)).toThrow(/review is required/)
  const choices = { ...dest, review: 'on' }
  for (const base of ['HEAD', 'main~1', 'unknown', 'origin/main'])
    expect(() => preview(r, { ...choices, base })).toThrow(/existing --base/)
  expect(() => preview(r, { ...choices, stop: 'pr' })).toThrow(/--target/)
  expect(() => preview(r, { ...choices, stop: 'pr', target: choices.branch })).toThrow(/different PR/)
  const plan = preview(r, { ...choices, stop: 'pr', target: 'main' })
  expect(plan.workspace).toMatchObject({ baseBranch: dest.base, targetBranch: 'main' })
  const next = r.git('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'upstream').trim()
  r.git('update-ref', dest.base, next)
  expect(() =>
    start(r, 'media', { ...options, ...choices, stop: 'pr', target: 'main', approve: plan.token }),
  ).toThrow(/preview changed/)
  expect(fs.existsSync(dest.worktree)).toBe(false)
})

test('explicit empty-repository setup, preview invalidation and dirty checkout isolation', () => {
  const r = fixture(true, false)
  const initial = { mode: 'initial', base: undefined }
  const p = preview(r, initial)
  expect(p.workspace.baseCommit).toBeNull()
  fs.writeFileSync(r.file('note.txt'), 'mine')
  expect(() => start(r, 'media', { ...options, ...initial, approve: p.token })).toThrow(/preview changed/)
  start(r, 'media', { ...options, ...initial, approve: preview(r, initial).token })
  expect(status(r)).toMatchObject({ checkpoint: 'confirm', workspaceSetup: { mode: 'initial' } })
})

test('branch in place and reuse retain the actual starting commit separately from the baseline', () => {
  const r = fixture()
  const dest = { mode: 'branch', branch: 'feat/media' }
  expect(() => preview(r, dest)).toThrow(/dirty/)
  r.git('add', '.capyflow/config.yaml')
  r.git('commit', '-m', 'Configuration')
  const w = new Repo(r.root)
  start(w, 'media', { ...options, ...dest, approve: preview(w, dest).token })
  const dev = new Repo(w.root)
  expect(dev.branch).toBe(dest.branch)
  expect(() => preview(dev, { branch: dest.branch })).toThrow(/Pause current work/)
  lifecycle(dev, 'cancel')
  dev.git('commit', '--allow-empty', '-m', 'Inherited change')
  dev.git('switch', 'main')
  const source = new Repo(w.root)
  const reuse = { mode: 'reuse', branch: dest.branch }
  const p = preview(source, reuse)
  expect(new Repo(source.root).branch).toBe('main')
  expect(p.inherited).toContain('Inherited change')
  start(source, 'media', { ...options, ...reuse, approve: p.token })
  expect(status(new Repo(w.root))).toMatchObject({
    workspaceSetup: { baseCommit: w.head },
    state: { base: w.rev(dest.branch) },
  })
})

test('upgrade leaves a v1 worktree, paused or active progress and uncommitted code intact', () => {
  const r = fixture()
  const w = new Repo(branch(r, 'feat/media', 'main', r.root + ' media', true).target)
  const manifest = w.local('install.json')
  const old = JSON.parse(fs.readFileSync(manifest, 'utf8'))
  old.version = '1.0.0-alpha.1'
  for (const file of Object.keys(old.files).filter((f) => f.endsWith('/workspace.md'))) {
    fs.unlinkSync(w.file(file))
    delete old.files[file]
  }
  fs.writeFileSync(manifest, JSON.stringify(old))
  const id = draft(w, 'media', 'Remote control', {
    feature: ['media'],
    reason: 'Play and pause',
    task: ['Offline', 'Device', 'UI'],
    review: 'off',
    stop: 'development',
  }).id
  feature(w, 'media', 'Controls', 'Probe')
  confirm(w)
  edit(w, (_, tasks) => {
    tasks[0].done = true
  })
  fs.writeFileSync(w.file('probe.rs'), 'work in progress')
  const before = load(w).raw,
    tree = w.snapshot()
  expect(cli(w, 'update').data.applied).toBe(false)
  expect(cli(w, 'update', '--apply').data.applied).toBe(true)
  expect(load(w).raw).toBe(before)
  expect(w.snapshot()).toBe(tree)
  expect(cli(w, 'status').data).toMatchObject({
    workspaceSetup: null,
    selected: id,
    approvalCurrent: true,
    checkpoint: 'tasks',
    next: 'Device',
    state: { review: { enabled: false }, delivery: { stop: 'development' } },
  })
  expect(cli(w, 'pause').status).toBe(0)
  expect(cli(w, 'resume', id).status).toBe(0)
  expect(cli(w, 'task', 'done', '2').status).toBe(0)
  expect(status(w)).toMatchObject({ selected: id, next: 'UI' })
  expect(selected(r)).toBeUndefined()
})

test('a tracked, inherited instruction block stays unowned and survives updates', () => {
  const r = fixture()
  r.git('add', '-f', 'AGENTS.md', '.capyflow/config.yaml')
  r.git('commit', '-m', 'Shared instructions')
  const w = new Repo(branch(new Repo(r.root), 'feat/media', 'main', r.root + ' media', true).target)
  const original = fs.readFileSync(w.file('AGENTS.md'), 'utf8')
  expect(cli(w, 'doctor').data.problems).toEqual([])
  expect(cli(w, 'update', '--apply').data.warnings).toEqual([])
  expect(cli(w, 'uninstall', '--apply').status).toBe(0)
  expect(fs.readFileSync(w.file('AGENTS.md'), 'utf8')).toBe(original)
})
