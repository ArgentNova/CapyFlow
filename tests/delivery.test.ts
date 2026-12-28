import fs from 'node:fs'
import { test, expect } from 'vitest'
import { cli, fixture, managed } from './support.js'
import { Repo } from '../src/git.js'
import { commit, push, cross, crossResult } from '../src/delivery.js'
import { beginReview, complete, submitReview, status, verify } from '../src/workflow.js'
import { configure } from '../src/config.js'

test('scoped commit preserves staging, refuses mixed files and stale approvals', () => {
  const r = fixture(),
    id = managed(r)
  fs.appendFileSync(r.file('existing.txt'), 'keep me\n')
  r.git('add', 'existing.txt')
  const index = r.git('show', ':existing.txt')
  fs.appendFileSync(r.file('existing.txt'), 'unstaged\n')
  expect(() => commit(r, ['existing.txt'])).toThrow(/Mixed/)
  const files = r
    .changes()
    .map((x) => x.path)
    .filter((p) => p !== 'existing.txt')
  const plan = commit(r, files)
  fs.appendFileSync(r.file('existing.txt'), 'extra\n')
  expect(() => commit(r, files, undefined, plan.token)).toThrow(/Preview/)
  commit(r, files, undefined, commit(r, files).token)
  expect(r.git('log', '-1', '--format=%B')).toContain(id)
  expect(r.git('show', ':existing.txt')).toBe(index)
  expect(r.changes()).toEqual([{ index: 'M', work: 'M', path: 'existing.txt' }])
})
test('review survives identical commit, push to local remote, readiness and stale manual edit', () => {
  const r = fixture()
  configure(r, 'project', { git: { requireReview: ['release'], protectedBranches: ['blocked'] } }, true)
  managed(r, true)
  const { review } = beginReview(r)
  for (const reviewer of ['spec', 'code'])
    submitReview(r, { snapshot: review.snapshot, reviewer, summary: 'fixture', findings: [] })
  complete(r)
  const files = r.changes().map((c) => c.path)
  commit(r, files, undefined, commit(r, files).token)
  const current = new Repo(r.root)
  expect(status(current)).toMatchObject({ ready: true })
  r.git('init', '--bare', r.root + '-remote')
  r.git('remote', 'add', 'origin', r.root + '-remote')
  const p = push(current, 'origin', 'release')
  if (!('token' in p)) throw Error('expected preview')
  push(current, 'origin', 'release', p.token)
  expect(push(current, 'origin', 'release')).toMatchObject({ alreadyPushed: true })
  expect(() => r.git('push', 'origin', 'HEAD:blocked')).toThrow(/Protected/)
  const scope = cross(current, r.head!)
  expect(
    crossResult(current, r.head!, undefined, {
      reviewer: 'cross',
      snapshot: scope.snapshot,
      summary: 'fixture',
      findings: [],
    }),
  ).toMatchObject({ ready: true, localOnly: true })
  fs.appendFileSync(r.file('existing.txt'), 'manual')
  expect(status(current)).toMatchObject({ ready: false })
  expect(crossResult(current, r.head!).ready).toBe(false)
})
test('pre-commit validates staged documents only; pre-push blocks missing review', () => {
  const r = fixture()
  configure(r, 'project', { git: { requireReview: ['release'] } }, true)
  managed(r)
  const file = r.file('docs/capyflow/features/export/design.md')
  r.git('add', 'docs')
  fs.writeFileSync(file, 'bad')
  r.git('commit', '-m', 'valid staged docs')
  r.git('add', 'docs')
  expect(() => r.git('commit', '-m', 'invalid')).toThrow(/front matter/)
  r.git('init', '--bare', r.root + '-remote')
  r.git('remote', 'add', 'origin', r.root + '-remote')
  expect(() => r.git('push', 'origin', 'HEAD:release')).toThrow(/needs review/)
  expect(r.git('push', 'origin', 'HEAD:feedback')).toBe('')
})
test('rejected push preserves the outgoing commit, remote refs and unrelated staging', () => {
  const r = fixture()
  const remote = r.root + '-origin'
  r.git('clone', '--bare', '--no-hardlinks', '.', remote)
  r.git('remote', 'add', 'origin', remote)
  r.git('fetch', 'origin')
  r.git('branch', '--set-upstream-to=origin/main')
  fs.appendFileSync(r.file('existing.txt'), 'staged\n')
  r.git('add', 'existing.txt')
  fs.appendFileSync(r.file('existing.txt'), 'unstaged\n')
  fs.writeFileSync(r.file('untracked.csv'), 'untracked\n')
  managed(r)
  complete(r)
  expect(cli(r, 'limit', 'push').status).toBe(0)
  const files = r
    .changes()
    .map((x) => x.path)
    .filter((p) => p.startsWith('docs/'))
  const head = commit(r, files, undefined, commit(r, files).token)
  // Exercise Git's failure path separately from a host refusing to launch the CLI.
  const hooks = r.file('.git/reject-push')
  fs.mkdirSync(hooks)
  fs.writeFileSync(hooks + '/pre-push', '#!/bin/sh\necho fixture-denial >&2\nexit 1\n', { mode: 0o755 })
  r.git('config', 'core.hooksPath', hooks)
  const capture = () => ({
    status: cli(r, 'status').data,
    refs: r.git('ls-remote', 'origin'),
    index: r.git('ls-files', '--stage', '-z'),
    staged: r.git('diff', '--cached', '--binary'),
    unstaged: r.git('diff', '--binary'),
    csv: fs.readFileSync(r.file('untracked.csv'), 'utf8'),
  })
  const before = capture()
  expect(before.status.state.delivery).toEqual({ stop: 'push', commit: r.rev('HEAD') })
  expect(before.status.ready).toBe(true)
  expect(before.staged).toContain('+staged')
  expect(before.unstaged).toContain('+unstaged')
  const plan = cli(r, 'push', 'origin', 'main')
  expect(plan.data).toMatchObject({ old: r.head, head: r.rev('HEAD'), commits: [expect.any(String)] })
  expect('commit' in head && head.commit).toBe(plan.data.head)
  expect(capture()).toEqual(before)
  expect(cli(r, 'push', 'origin', 'main', '--approve', plan.data.token)).toMatchObject({
    status: 1,
    data: { error: expect.stringContaining('fixture-denial') },
  })
  expect(cli(r, 'push', 'origin', 'main')).toEqual(plan)
  expect(capture()).toEqual(before)
  // Restore the installed hooks, re-preview, then approve the one pending update.
  r.git('config', '--unset', 'core.hooksPath')
  const fresh = cli(r, 'push', 'origin', 'main')
  expect(fresh).toEqual(plan)
  expect(capture()).toEqual(before)
  const received = remote + '/received.log'
  fs.writeFileSync(remote + '/hooks/pre-receive', '#!/bin/sh\ncat >> received.log\n', { mode: 0o755 })
  const retry = cli(r, 'push', 'origin', 'main', '--approve', fresh.data.token)
  expect(retry).toMatchObject({ status: 0, data: { head: plan.data.head, pushed: true } })
  const { status, refs, ...local } = capture()
  expect(status.state.delivery).toEqual({
    ...before.status.state.delivery,
    push: `origin/main@${plan.data.head}`,
  })
  expect(status.observed).toMatchObject({ matchesUpstream: true, upstream: plan.data.head })
  expect(refs).toBe(before.refs.replaceAll(plan.data.old, plan.data.head))
  expect({ ...local, status: before.status, refs: before.refs }).toEqual(before)
  expect(cli(r, 'push', 'origin', 'main')).toMatchObject({
    status: 0,
    data: { alreadyPushed: true, head: plan.data.head },
  })
  expect(fs.readFileSync(received, 'utf8')).toBe(`${plan.data.old} ${plan.data.head} refs/heads/main\n`)
})
