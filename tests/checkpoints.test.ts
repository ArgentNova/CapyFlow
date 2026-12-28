import { test, expect } from 'vitest'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fixture, managed, cli, testCli } from './support.js'
import { Repo } from '../src/git.js'
import { branch, commit, cross, crossResult, push } from '../src/delivery.js'
import { configure } from '../src/config.js'
import { setup, doctor } from '../src/installer.js'
import {
  beginReview,
  complete,
  confirm,
  draft,
  lifecycle,
  load,
  status,
  submitReview,
  reviewUnavailable,
  verify,
} from '../src/workflow.js'
import { show, checked } from '../src/knowledge.js'

test('English and Chinese presentation share machine keys; detached prompts never write', () => {
  const r = fixture(false, false)
  const text = (...args: string[]) =>
    spawnSync(process.execPath, [testCli, ...args], { cwd: r.root, encoding: 'utf8' }).stdout
  expect(text('init', '--lang', 'en')).toContain('Preview')
  expect(text('init', '--lang', 'zh-CN')).toContain('预览')
  expect(r.changes()).toEqual([])
  expect(cli(r, 'status', '--lang', 'en')).toEqual(cli(r, 'status', '--lang', 'zh-CN'))
  expect(cli(r, 'config', '--lang', 'en')).toEqual(cli(r, 'config', '--lang', 'zh-CN'))
  expect(text('status', '--lang', 'en')).toContain('No change selected')
  expect(text('status', '--lang', 'zh-CN')).toContain('未选择需求')
  const raw = text('status', '--json')
  expect(JSON.parse(raw).root).toBe(r.root)
  if (process.platform === 'win32') expect(raw).not.toMatch(/[^\x00-\x7f]/)
  expect(cli(r, 'init', '--lang', 'xx').status).toBe(1)
})
test('paused handoff rejects verification and stale context after an external edit', () => {
  const r = fixture()
  const id = managed(r, true)
  const first = beginReview(r).review.snapshot!
  const cached = cli(r, 'review', 'context').data
  expect(cached.snapshot).toBe(first)
  lifecycle(r, 'pause')
  const before = load(r).raw
  fs.appendFileSync(r.file('existing.txt'), 'manual change\n')
  expect(cli(r, 'status').data).toMatchObject({
    selected: id,
    checkpoint: 'paused',
    evidenceCurrent: false,
    reviewCurrent: false,
    ready: false,
  })
  expect(() => verify(r, { test: 'fixture' }, 'fixture')).toThrow(/Resume or reopen/)
  expect(cli(r, 'review', 'context').status).toBe(1)
  expect(cli(r, 'complete').status).toBe(1)
  expect(load(r).raw).toBe(before)
  expect(cli(r, 'resume', id).status).toBe(0)
  expect(cli(r, 'status').data).toMatchObject({
    selected: id,
    checkpoint: 'verify',
    state: { paused: false, review: { snapshot: first, round: 1 } },
  })
})
test('unavailable mandatory reviewers stay pending across handoff until each role reports', () => {
  const r = fixture()
  configure(r, 'project', { review: { required: true, allowException: true } }, true)
  const id = managed(r, true)
  const key = beginReview(r).review.snapshot!
  const context = cli(r, 'review', 'context').data
  const unavailable = (role: string, snapshot = key) =>
    cli(r, 'review', 'unavailable', role, '--snapshot', snapshot, '--reason', 'No delegation')
  for (const role of ['spec', 'code']) expect(unavailable(role).status).toBe(0)
  expect(unavailable('spec', 'stale').status).toBe(1)
  expect(cli(r, 'complete', '--review-exception', 'synthetic exception').status).toBe(1)
  lifecycle(r, 'pause')
  lifecycle(r, 'resume', id)
  expect(cli(r, 'review', 'start').data.round).toBe(1)
  expect(cli(r, 'status').data).toMatchObject({
    checkpoint: 'review',
    ready: false,
    pendingReview: ['spec', 'code'],
    state: { review: { reports: [], unavailable: { spec: 'No delegation', code: 'No delegation' } } },
  })
  const submit = (reviewer: string) =>
    submitReview(r, { reviewer, snapshot: key, summary: 'fixture', findings: [] })
  submit('spec')
  expect(unavailable('spec').status).toBe(1)
  expect(load(r).state.review.unavailable).toEqual({ code: 'No delegation' })
  expect(cli(r, 'status').data.pendingReview).toEqual(['code'])
  expect(cli(r, 'complete').status).toBe(1)
  submit('code')
  expect(load(r).state.review.unavailable).toEqual({})
  expect(cli(r, 'review', 'context').data).toEqual(context)
  expect(cli(r, 'complete').status).toBe(0)
  expect(cli(r, 'status').data).toMatchObject({ ready: true, state: { review: { round: 1 } } })
})
test('round two survives a fresh CLI, malformed reports, timeouts and duplicate callbacks', () => {
  const r = fixture(),
    id = managed(r, true)
  expect(cli(r, 'limit', 'development').status).toBe(0)
  const first = beginReview(r).review.snapshot!
  expect(() => submitReview(r, { reviewer: 'spec', snapshot: first, findings: 'malformed' })).toThrow()
  const cause = { location: 'job', trigger: '60m', impact: 'failure', remedy: 'decouple', evidence: 'test' }
  for (const reviewer of ['spec', 'code'])
    submitReview(r, {
      snapshot: first,
      reviewer,
      summary: 'fixture',
      findings: [{ ...cause, severity: reviewer === 'spec' ? 'blocker' : 'warning' }],
    })
  expect(status(r)).toMatchObject({ checkpoint: 'blocked', findings: [{ severity: 'blocker' }] })
  fs.writeFileSync(r.file('job.js'), 'export const ready=true')
  verify(r, { test: 'fixture' }, 'fixture')
  const second = beginReview(r).review.snapshot!
  const context = cli(r, 'review', 'context').data
  expect(context).toMatchObject({
    id,
    snapshot: second,
    round: 2,
    base: r.head,
    untracked: expect.arrayContaining(['job.js']),
  })
  expect(context.prior).toHaveLength(2)
  expect(context).not.toHaveProperty('patch')
  reviewUnavailable(r, 'spec', second, 'timeout')
  lifecycle(r, 'pause')
  lifecycle(r, 'resume', id)
  expect(cli(r, 'status').data).toMatchObject({
    selected: id,
    checkpoint: 'review',
    pendingReview: ['spec', 'code'],
    state: { review: { round: 2, unavailable: { spec: 'timeout' } }, delivery: { stop: 'development' } },
  })
  expect(() => complete(r)).toThrow(/reviews/)
  expect(beginReview(r).review.round).toBe(2)
  submitReview(r, { reviewer: 'spec', snapshot: second, summary: 'fixture', findings: [] })
  expect(load(r).state.review.unavailable).toEqual({})
  expect(cli(r, 'review', 'context').data).toEqual(context)
  expect(status(r)).toMatchObject({ pendingReview: ['code'] })
  fs.appendFileSync(r.file('job.js'), '\n')
  expect(cli(r, 'review', 'context').status).toBe(1)
  expect(() =>
    submitReview(r, { reviewer: 'code', snapshot: second, summary: 'fixture', findings: [] }),
  ).toThrow(/stale/)
  expect(status(r)).toMatchObject({ checkpoint: 'verify', ready: false })
})
test('review context covers baseline commits and local edits, including a checkout with no baseline', () => {
  const r = fixture()
  managed(r, true)
  fs.appendFileSync(r.file('existing.txt'), 'committed\n')
  r.git('add', 'existing.txt')
  r.git('commit', '-m', 'interim')
  fs.appendFileSync(r.file('existing.txt'), 'local\n')
  const work = new Repo(r.root)
  verify(work, { test: 'fixture' }, 'checked')
  beginReview(work)
  const ctx = cli(work, 'review', 'context', '--diff').data
  expect(ctx.base).toBe(r.head)
  expect(ctx.head).toBe(work.head)
  expect(ctx.patch).toMatch(/\+committed\n\+local/)
  const empty = fixture(true, false)
  managed(empty, true)
  beginReview(empty)
  expect(cli(empty, 'review', 'context', '--diff').data).toMatchObject({
    base: null,
    head: null,
    tracked: '',
  })
})
test('three checkouts preserve independent tasks, existing branch and shared hook ownership', () => {
  const r = fixture(),
    id = managed(r)
  const original = r.snapshot(),
    index = r.snapshot('INDEX')
  lifecycle(r, 'pause')
  const payment = new Repo(branch(r, 'fix/pay', r.head!, r.root + ' payment', true).target)
  const other = new Repo(branch(r, 'fix/tax', r.head!, r.root + ' tax', true).target)
  expect(payment.head).toBe(r.head)
  expect(doctor(other).healthy).toBe(true)
  const second = draft(payment, 'pay', '支付', {
    feature: ['pay'],
    task: ['refund'],
    reason: 'error',
    review: 'off',
  })
  fs.writeFileSync(payment.file('invoice.js'), '// related background job')
  expect(branch(r, 'fix/pay', r.head!, payment.root, true, true)).toMatchObject({
    selection: second.id,
    reused: true,
  })
  expect(cross(r, 'main').others.find((w) => w.root === payment.root)?.changes?.[0]).toBeDefined()
  expect(lifecycle(r, 'resume', id).id).toBe(id)
  expect(r.snapshot()).toBe(original)
  expect(r.snapshot('INDEX')).toBe(index)
  setup(r, 'uninstall', { apply: true })
  expect(doctor(payment).healthy).toBe(true)
  expect(load(r).state.id).toBe(id)
  expect(load(payment).tasks[0].title).toBe('refund')
  setup(other, 'uninstall', { apply: true })
  expect(doctor(payment).healthy).toBe(true)
  setup(payment, 'uninstall', { apply: true })
  expect(fs.existsSync(path.join(r.common, 'hooks/pre-commit'))).toBe(false)
  expect(r.worktrees()).toHaveLength(3)
})
test('interim scoped commit of a staged deletion leaves unrelated work intact', () => {
  const r = fixture()
  managed(r)
  r.git('rm', 'existing.txt')
  const files = ['existing.txt']
  commit(r, files, undefined, commit(r, files).token)
  expect(r.git('diff', '--cached', '--name-only')).toBe('')
  expect(r.changes().every((c) => c.index === '?')).toBe(true)
  expect(status(new Repo(r.root))).toMatchObject({ ready: false })
})
test('manual push is recognized, changed destination requires a fresh approval and remote coverage stays pending', () => {
  const r = fixture()
  configure(r, 'project', { crossCheck: { requireRemote: true } }, true)
  managed(r)
  complete(r)
  const files = r.changes().map((c) => c.path)
  commit(r, files, undefined, commit(r, files).token)
  const current = new Repo(r.root)
  const one = r.root + '-remote1',
    two = r.root + '-remote2'
  for (const name of [one, two]) r.git('init', '--bare', name)
  r.git('remote', 'add', 'origin', one)
  const plan = push(current, 'origin', 'topic')
  if (!('token' in plan)) throw Error('Expected a preview')
  expect(r.git('ls-remote', 'origin')).toBe('')
  r.git('remote', 'set-url', 'origin', two)
  expect(() => push(current, 'origin', 'topic', plan.token)).toThrow(/Preview/)
  expect(r.git('ls-remote', 'origin')).toBe('')
  r.git('push', 'origin', 'HEAD:topic')
  expect(push(current, 'origin', 'topic')).toMatchObject({ alreadyPushed: true })
  const scope = cross(current, r.head!)
  expect(
    crossResult(current, r.head!, undefined, {
      reviewer: 'cross',
      snapshot: scope.snapshot,
      summary: 'fixture',
      findings: [],
    }),
  ).toMatchObject({ ready: false, reasons: ['Remote PRs not checked'] })
})
test('rollback links retain the original rationale and staged references are validated', () => {
  const r = fixture(),
    original = managed(r)
  complete(r)
  const before = show(r, 'export').documents
  const rollback = draft(r, 'rollback', 'Restore CSV', {
    feature: ['export'],
    reason: 'Excel incompatible',
    reverts: [original],
    review: 'off',
  })
  confirm(r)
  expect(show(r, original).referencedBy[0].id).toBe(rollback.id)
  expect(show(r, 'export').documents).toEqual(before)
  r.git('add', 'docs')
  expect(checked(r, 'INDEX').ids).toContain(original)
  r.git('rm', '--cached', show(r, original).documents[0].path)
  expect(() => checked(r, 'INDEX')).toThrow(/missing/)
  expect(show(r, original).documents[0].text).toContain('reports')
})
