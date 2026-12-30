import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { expect, test, vi } from 'vitest'
import { digest } from '../src/files.js'
import { checked, feature } from '../src/knowledge.js'
import { Repo } from '../src/git.js'
import { cross, crossResult } from '../src/delivery.js'
import {
  available,
  complete,
  confirm,
  draft,
  edit,
  lifecycle,
  list,
  load,
  selected,
  status,
  verify,
} from '../src/workflow.js'
import { workspaceOptions } from '../src/workspace.js'
import { cli, fixture, managed, testCli } from './support.js'

function text(r: Repo, lang = 'zh-CN') {
  return execFileSync(process.execPath, [testCli, 'status', '--lang', lang], {
    cwd: r.root,
    encoding: 'utf8',
  })
}

// Interrupt a real atomic write after the rename, before the next checkout check.
function interruptWrite(
  match: (file: string) => boolean,
  interrupt: (file: string) => void,
  run: () => void,
) {
  const rename = fs.renameSync
  let hit = false
  const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    rename(from, to)
    if (!hit && match(String(to))) {
      hit = true
      interrupt(String(to))
    }
  })
  try {
    run()
  } finally {
    spy.mockRestore()
  }
  expect(hit).toBe(true)
}

test('a checkout between progress and selection restores the paused change and keeps the old selection', () => {
  const r = fixture()
  const first = managed(r)
  lifecycle(r, 'pause')
  const before = load(r).raw
  r.git('switch', '-c', 'other')
  const other = new Repo(r.root)
  const second = draft(other, 'other', 'Other', { feature: ['other'], reason: 'test', review: 'off' }).id
  lifecycle(other, 'pause')
  const selection = fs.readFileSync(r.local('current.json'))
  r.git('switch', 'main')
  interruptWrite(
    (p) => p === r.shared(`active/${first}.md`),
    () => r.git('switch', 'other'),
    () => expect(() => lifecycle(r, 'resume', first)).toThrow(/Workspace mismatch/),
  )
  expect(load(r, first).raw).toBe(before)
  expect(fs.readFileSync(r.local('current.json'))).toEqual(selection)
  expect(lifecycle(other, 'resume', second).paused).toBe(false)
  lifecycle(other, 'pause')
  r.git('switch', 'main')
  expect(lifecycle(r, 'resume', first).paused).toBe(false)
  expect(selected(r)).toBe(first)
})

test('an interrupted draft leaves no active change or setup record', () => {
  const r = fixture()
  const create = () =>
    draft(
      r,
      'new',
      'New',
      { feature: ['new'], reason: 'test', review: 'off', stop: 'commit' },
      {
        mode: 'current',
        branch: 'main',
        root: r.root,
        head: r.head,
        baseBranch: 'main',
        baseCommit: r.head,
        review: 'off',
        stop: 'commit',
      },
    )
  interruptWrite(
    (p) => p.endsWith('.md'),
    () => r.git('switch', '-c', 'other'),
    () => expect(create).toThrow(/Workspace mismatch/),
  )
  expect(list(r)).toEqual([])
  expect(fs.readdirSync(r.shared('workspaces'))).toEqual([])
  expect(fs.existsSync(r.local('current.json'))).toBe(false)
  r.git('switch', 'main')
  expect(create().status).toBe('draft')
})

test('concurrent progress edits survive recovery and unselected active work still holds the directory', () => {
  const r = fixture()
  const id = managed(r)
  lifecycle(r, 'pause')
  fs.unlinkSync(r.local('current.json'))
  interruptWrite(
    (p) => p === r.shared(`active/${id}.md`),
    (p) => {
      fs.appendFileSync(p, '- [ ] User task\n')
      r.git('switch', '-c', 'other')
    },
    () => expect(() => lifecycle(r, 'resume', id)).toThrow(/Concurrent update/),
  )
  expect(load(r, id).tasks.at(-1)?.title).toBe('User task')
  expect(() => available(new Repo(r.root))).toThrow(/Pause current work/)
  r.git('switch', 'main')
  expect(lifecycle(r, 'resume', id).paused).toBe(false)
})

test('first confirmation is retryable after checkout and never replaces edited documents', () => {
  const r = fixture()
  feature(r, 'new', 'New', 'Design')
  const { id } = draft(r, 'new', 'New', { feature: ['new'], reason: 'test', review: 'off' })
  const before = load(r).raw
  const doc = r.file(`docs/capyflow/changes/${id.slice(3, 7)}/${id.slice(7, 9)}/${id}-new.md`)
  interruptWrite(
    (p) => p === doc,
    () => r.git('switch', '-c', 'other'),
    () => expect(() => confirm(r)).toThrow(/Workspace mismatch/),
  )
  expect(load(r, id).raw).toBe(before)
  r.git('switch', 'main')
  const original = fs.readFileSync(doc, 'utf8')
  fs.appendFileSync(doc, 'User edit\n')
  expect(() => confirm(r)).toThrow(/Duplicate change/)
  expect(fs.readFileSync(doc, 'utf8')).toBe(original + 'User edit\n')
  expect(load(r).raw).toBe(before)
  fs.writeFileSync(doc, original)
  expect(confirm(r).status).toBe('developing')
  expect(fs.readFileSync(doc, 'utf8')).toBe(original)
  expect(checked(r).entries.filter((e) => e.id === id)).toHaveLength(1)
})

test('switching to main before and after merge shows history without consuming the selection', () => {
  const r = fixture()
  r.git('switch', '-c', 'fix/menu')
  const dev = new Repo(r.root)
  const id = managed(dev)
  complete(dev)
  dev.git('add', '-A')
  dev.git('commit', '-m', 'Menu')
  const commit = dev.rev('HEAD')
  edit(
    new Repo(r.root),
    (s) => {
      s.delivery = {
        stop: 'pr',
        commit,
        push: `origin/fix/menu@${commit}`,
        pr: 'https://example.invalid/pull/7',
      }
    },
    true,
  )
  const before = load(dev).raw
  const selection = fs.readFileSync(r.local('current.json'), 'utf8')
  dev.git('switch', 'main')
  const previous = { id, status: 'completed', branch: 'fix/menu', verificationStatus: 'unchecked' }
  expect(cli(r, 'status').data).toMatchObject({
    selected: null,
    candidates: [],
    previous: { ...previous, observed: { includedCommit: null, mergeStatus: 'unknown' } },
  })
  expect(text(r, 'en')).not.toContain('Verification is stale')
  r.git('merge', '--no-ff', 'fix/menu', '-m', 'Integrate')
  const merged = cli(r).data
  const includedCommit = r.tryGit('--no-lazy-fetch', '--version') ? commit : null
  expect(merged).toMatchObject({
    selected: null,
    changes: [],
    previous: { ...previous, observed: { includedCommit, mergeStatus: 'unknown' } },
  })
  expect(merged).not.toHaveProperty('state')
  const output = text(r)
  expect(output).toContain('当前分支无进行中的需求')
  expect(output).toContain('已完成')
  expect(output).toContain('合并状态未知')
  expect(output).not.toMatch(/验证结果已失效|Workspace mismatch|已合并/)
  expect(cli(r, 'complete', '--lang', 'zh-CN').data.error).toContain('没有选中')
  expect(cli(r, 'reopen', id).data.error).toMatch(/Workspace mismatch/)
  expect(fs.readFileSync(r.local('current.json'), 'utf8')).toBe(selection)
  expect(load(r, id).raw).toBe(before)
  r.git('switch', 'fix/menu')
  const restored = cli(r, 'status').data
  expect(restored.snapshot).toBe(restored.state.completed)
  expect(restored.approvalIssue).toBeUndefined()
  expect(restored).toMatchObject({ selected: id, ready: true, verificationStatus: 'current' })
  fs.appendFileSync(r.file('existing.txt'), 'real edit\n')
  expect(cli(r, 'status').data).toMatchObject({
    checkpoint: 'reopen',
    verificationStatus: 'stale',
    ready: false,
  })
  expect(text(r)).toContain('验证结果已失效')
})

test('a verified change still occupies its directory on another branch or detached HEAD', () => {
  const r = fixture()
  const id = managed(r)
  const before = load(r).raw
  r.git('switch', '-c', 'same-head')
  for (const branch of ['same-head', null]) {
    if (!branch) r.git('switch', '--detach')
    const w = new Repo(r.root)
    expect(status(w)).toMatchObject({
      selected: null,
      branch,
      head: r.head,
      candidates: [],
      previous: { id, status: 'verifying', verificationStatus: 'unchecked' },
    })
    expect(selected(w)).toBeUndefined()
    expect(workspaceOptions(w).selected).toBeNull()
    expect(() => available(w)).toThrow(/Pause current work/)
    expect(() => complete(w)).toThrow(/No selection/)
    expect(() => lifecycle(w, 'resume', id)).toThrow(/Workspace mismatch/)
    expect(text(w)).toContain('继续或暂停')
    expect(load(w, id).raw).toBe(before)
  }
  r.git('switch', 'main')
  expect(status(r)).toMatchObject({ selected: id, checkpoint: 'complete', verificationStatus: 'current' })
})

test('only matching candidates are offered; even a single candidate requires explicit resume', () => {
  const r = fixture()
  const first = managed(r)
  lifecycle(r, 'pause')
  r.git('switch', '-c', 'other')
  const other = new Repo(r.root)
  const second = draft(other, 'other', 'Other', { feature: ['other'], reason: 'Example', review: 'off' }).id
  expect(status(other)).toMatchObject({ selected: second, verificationStatus: 'missing' })
  lifecycle(other, 'pause')
  r.git('switch', 'main')
  expect(status(r)).toMatchObject({
    selected: null,
    candidates: [{ id: first }],
    previous: { id: second, paused: true },
  })
  expect(text(r)).toContain(`请回到原工作区和分支，执行 capyflow resume ${second}`)
  expect(text(r, 'en')).toContain(`Return to the original checkout and run capyflow resume ${second}`)
  expect(cli(r, 'resume').status).toBe(1)
  expect(cli(r, 'resume', first).status).toBe(0)
  expect(selected(r)).toBe(first)
  expect(load(r, second).state.paused).toBe(true)
})

test('unrelated baseline with identical files keeps a warning and never reports stale evidence', () => {
  const r = fixture()
  const id = managed(r)
  const tree = r.snapshot()
  const unrelated = r.git('commit-tree', 'HEAD^{tree}', '-m', 'Rewrite').trim()
  r.git('update-ref', 'refs/heads/main', unrelated)
  const w = new Repo(r.root)
  expect(w.snapshot()).toBe(tree)
  expect(status(w)).toMatchObject({
    selected: id,
    checkpoint: 'workspace',
    warning: expect.stringContaining('Baseline changed'),
    snapshot: null,
    verificationStatus: 'unchecked',
    evidenceCurrent: false,
    ready: false,
  })
  expect(text(w)).not.toContain('已失效')
  expect(() => complete(w)).toThrow(/Baseline changed/)
})

test('v1 mixed CRLF and LF approvals survive checkout normalization but reject actual edits', () => {
  const r = fixture()
  r.git('switch', '-c', 'mixed')
  const dev = new Repo(r.root)
  feature(dev, 'old', 'Existing', 'Design')
  feature(dev, 'new', 'Added', 'Design')
  for (const name of ['requirements', 'design']) {
    const path = dev.file(`docs/capyflow/features/old/${name}.md`)
    fs.writeFileSync(path, fs.readFileSync(path, 'utf8').replaceAll('\n', '\r\n'))
  }
  draft(dev, 'mixed', 'Mixed endings', {
    feature: ['old', 'new'],
    reason: 'test',
    review: 'off',
    task: ['test'],
  })
  confirm(dev)
  const { entries } = checked(dev)
  edit(dev, (s, tasks) => {
    // Recreate the raw, per-group approval of an alpha.2 change.
    for (const kind of ['requirements', 'design'] as const)
      s.confirmed![kind] = digest(entries.filter((e) => e.kind === kind))
    tasks[0].done = true
  })
  verify(dev, { test: 'fixture' }, 'ok')
  complete(dev)
  dev.git('add', '-A')
  dev.git('commit', '-m', 'Mixed lines')
  dev.git('switch', 'main')
  dev.git('switch', 'mixed')
  expect(status(dev)).toMatchObject({ ready: true, verificationStatus: 'current' })
  fs.appendFileSync(dev.file('docs/capyflow/features/new/design.md'), 'new design\n')
  expect(status(dev)).toMatchObject({ approvalCurrent: false, ready: false, verificationStatus: 'stale' })
})

test('a temporary document read error on an unchanged snapshot is unchecked', () => {
  const r = fixture()
  managed(r)
  const { completed } = complete(r)
  const read = fs.readFileSync
  const path = r.file('docs/capyflow/features/export/design.md')
  const spy = vi.spyOn(fs, 'readFileSync').mockImplementation((file, options) => {
    if (file === path) throw new Error('temporary read failure')
    return read(file, options)
  })
  try {
    expect(status(r)).toMatchObject({
      snapshot: completed,
      checkpoint: 'workspace',
      ready: false,
      approvalIssue: expect.stringContaining('temporary read failure'),
      verificationStatus: 'unchecked',
    })
  } finally {
    spy.mockRestore()
  }
  expect(status(r)).toMatchObject({ ready: true })
})

test('status does not lazy-fetch missing delivery objects from a promisor remote', () => {
  const r = fixture()
  managed(r)
  complete(r)
  edit(
    r,
    (s) => {
      s.delivery.commit = 'f'.repeat(40)
    },
    true,
  )
  r.git('remote', 'add', 'origin', r.root + '-missing')
  r.git('config', 'remote.origin.promisor', 'true')
  r.git('config', 'remote.origin.partialclonefilter', 'blob:none')
  r.git('switch', '-c', 'other')
  const trace = r.shared('trace.json')
  vi.stubEnv('GIT_TRACE2_EVENT', trace.replaceAll('\\', '/'))
  expect(cli(r, 'status').data.previous.observed.includedCommit).toBeNull()
  expect(fs.readFileSync(trace, 'utf8')).not.toMatch(/"cmd_name".*"name":"fetch"/)
})

test('Git without --no-lazy-fetch skips delivery observation without retrying a normal lookup', () => {
  const r = fixture()
  managed(r)
  const missing = 'f'.repeat(40)
  edit(r, (s) => {
    s.delivery.commit = missing
  })
  const git = Repo.prototype.git
  const spy = vi.spyOn(Repo.prototype, 'git').mockImplementation(function (this: Repo, ...args) {
    if (args[0] === '--no-lazy-fetch') throw new Error('unknown option: --no-lazy-fetch')
    return git.apply(this, args)
  })
  try {
    expect(status(r)).toMatchObject({ observed: { includedCommit: null, mergeStatus: 'unknown' } })
    expect(spy.mock.calls.filter((args) => args.includes(missing))).toEqual([
      ['--no-lazy-fetch', 'merge-base', '--is-ancestor', missing, r.head],
    ])
  } finally {
    spy.mockRestore()
  }
})

test('a stale Repo cannot write completion, progress or cross review on a same-commit branch', () => {
  const r = fixture()
  const id = managed(r)
  const { raw, state } = load(r)
  const doc = r.file(state.confirmed!.paths[0])
  const before = fs.readFileSync(doc)
  const snapshot = cross(r, 'main').snapshot
  r.git('switch', '-c', 'other')
  expect(() => complete(r)).toThrow(/Workspace mismatch/)
  expect(() =>
    crossResult(r, 'main', undefined, { reviewer: 'cross', snapshot, summary: 'ok', findings: [] }),
  ).toThrow(/Workspace mismatch/)
  expect(load(r, id).raw).toBe(raw)
  expect(fs.readFileSync(doc)).toEqual(before)
  r.git('switch', 'main')
  expect(() =>
    edit(r, (s) => {
      s.title = 'must not persist'
      r.git('switch', 'other')
    }),
  ).toThrow(/Workspace mismatch/)
  expect(load(r, id).raw).toBe(raw)
})
