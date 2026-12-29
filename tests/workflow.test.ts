import { test, expect } from 'vitest'
import fs from 'node:fs'
import { fixture, managed, cli } from './support.js'
import { Repo } from '../src/git.js'
import { checked, feature, decision, show } from '../src/knowledge.js'
import { front, markdown, read } from '../src/files.js'
import {
  confirm,
  beginReview,
  complete,
  edit,
  load,
  verify,
  submitReview,
  lifecycle,
  status,
} from '../src/workflow.js'
import { branch, cross } from '../src/delivery.js'
import { setup } from '../src/installer.js'

test('CLI saves a draft locally and verifies acceptance without auto commit', () => {
  const r = fixture()
  function ok(...args: string[]) {
    const result = cli(r, ...args)
    expect(result.status, JSON.stringify(result.data)).toBe(0)
    return result.data
  }
  const args = [
    'draft',
    'orders',
    '--mode',
    'current',
    '--branch',
    'main',
    '--base',
    'main',
    '--feature',
    'orders',
    '--reason',
    'CSV',
    '--title',
    '订单',
    '--task',
    'check',
    '--review',
    'off',
    '--stop',
    'development',
  ]
  const draft = ok(...args, '--approve', ok(...args, '--preview').token)
  expect(fs.existsSync(r.file('docs/capyflow'))).toBe(false)
  ok('feature', 'orders', '--requirements', 'CSV', '--design', 'async', '--existing')
  ok('confirm')
  expect(cli(r, 'complete').status).toBe(1)
  ok('task', 'done', '1')
  ok('verify', '--checks', '{"test":{"status":"passed","evidence":"fixture passed"}}', '--accepted', 'ok')
  expect(
    cli(r, 'verify', '--checks', '{"test":{"status":"failed","evidence":"fixture failed"}}').status,
  ).toBe(1)
  expect(cli(r, 'complete').status).toBe(1)
  ok('verify', '--checks', '{"test":{"status":"passed","evidence":"fixture passed"}}', '--accepted', 'ok')
  ok('complete')
  expect(ok('status')).toMatchObject({ ready: true, selected: draft.id })
  expect(cli(r, 'commit', '--files', '.capyflow/config.yaml').data.error).toContain('stop')
  expect(r.rev('HEAD')).toBe(r.head)
})
test('verification invalidates on edits and revisions; real worktree switch preserves selection and staging', () => {
  const r = fixture(),
    id = managed(r)
  fs.appendFileSync(r.file('existing.txt'), 'change')
  r.git('add', 'existing.txt')
  fs.appendFileSync(r.file('existing.txt'), 'more')
  fs.writeFileSync(r.file('new.txt'), 'new')
  expect(() => complete(r)).toThrow(/verification/)
  const before = r.snapshot(),
    index = r.snapshot('INDEX')
  lifecycle(r, 'pause')
  const wt = branch(r, 'fix/payment', 'main', r.root + ' 支付', true)
  const other = new Repo(wt.target)
  expect(other.common).toBe(r.common)
  expect(status(other).selected).toBeNull()
  expect(() => lifecycle(other, 'resume', id)).toThrow(/mismatch/)
  expect(cross(r, 'main').others[0].root).toBe(other.root)
  expect(lifecycle(r, 'resume', id).id).toBe(id)
  expect(r.snapshot()).toBe(before)
  expect(r.snapshot('INDEX')).toBe(index)
  fs.appendFileSync(r.file('docs/capyflow/features/export/requirements.md'), 'one day')
  expect(status(r)).toMatchObject({
    checkpoint: 'reconfirm',
    approvalCurrent: false,
    evidenceCurrent: false,
  })
  expect(() => verify(r, { test: 'ok' }, 'ok')).toThrow(/confirm/)
  expect(confirm(r, 'retain one day').id).toBe(id)
  expect(status(r)).toMatchObject({ checkpoint: 'verify', approvalCurrent: true })
  expect(show(r, id).documents[0].text).toContain('retain one day')
  lifecycle(r, 'cancel')
  expect(lifecycle(r, 'reopen').status).toBe('developing')
})
test('independent reports are snapshot bound, idempotent and limited to three rounds', () => {
  const r = fixture()
  managed(r, true)
  for (let i = 1; i <= 3; i++) {
    const { review } = beginReview(r)
    expect(review.round).toBe(i)
    expect(beginReview(r).review.round).toBe(i)
    const spec = { reviewer: 'spec', snapshot: review.snapshot, summary: 'fixture', findings: [] }
    submitReview(r, spec)
    submitReview(r, spec)
    expect(() => complete(r)).toThrow(/reviews/)
    expect(() => submitReview(r, { ...spec, reviewer: 'code', snapshot: 'old' })).toThrow(/stale/)
    submitReview(r, {
      ...spec,
      reviewer: 'code',
      findings: [
        {
          severity: 'blocker',
          location: 'export',
          trigger: '60m',
          evidence: 'timeout',
          impact: 'job fails',
          remedy: 'decouple',
        },
      ],
    })
    expect(() => complete(r)).toThrow(/reviews/)
    expect(status(r)).toMatchObject({ checkpoint: i === 3 ? 'human' : 'blocked' })
    fs.appendFileSync(r.file('existing.txt'), 'fix\n')
    verify(r, { test: 'ok' }, 'ok')
  }
  lifecycle(r, 'pause')
  const paused = load(r).raw
  setup(r, 'agent', { agents: ['claude-code'], apply: true })
  expect(load(r).raw).toBe(paused)
  lifecycle(r, 'resume')
  expect(cli(r, 'status').data).toMatchObject({
    checkpoint: 'human',
    state: {
      review: {
        round: 3,
        reports: expect.arrayContaining([expect.objectContaining({ reviewer: 'code' })]),
      },
    },
    ready: false,
    reviewLimit: 3,
    requiredAction: expect.stringContaining('Stop and ask'),
  })
  expect(() => beginReview(r)).toThrow(/limit/)
  const key = load(r).state.verification!.snapshot
  const allow = (k: string) =>
    cli(
      r,
      'review',
      'continue',
      '--snapshot',
      k,
      '--reason',
      'Developer approved one review of the repaired job',
    )
  expect(allow('stale').status).toBe(1)
  expect(allow(key).data).toMatchObject({
    round: 4,
    prior: expect.arrayContaining([expect.objectContaining({ reviewer: 'code' })]),
    reports: [],
    manual: [{ round: 4, snapshot: key }],
  })
  expect(allow(key).status).toBe(1)
  expect(beginReview(r).review.round).toBe(4)
  expect(status(r)).toMatchObject({ checkpoint: 'review', pendingReview: ['spec', 'code'] })
  expect(() => complete(r)).toThrow(/reviews/)
  for (const reviewer of ['spec', 'code'])
    submitReview(r, { reviewer, snapshot: key, summary: 'rechecked', findings: [] })
  expect(complete(r).review.prior).toHaveLength(6)
  expect(show(r, load(r).state.id).documents[0].text).toContain('Human-authorized review round 4')
  expect(status(r)).toMatchObject({ ready: true })
  lifecycle(r, 'reopen')
  fs.appendFileSync(r.file('existing.txt'), 'manual edit\n')
  verify(r, { test: 'ok' }, 'changed')
  expect(() => beginReview(r)).toThrow(/limit/)
  expect(allow(key).status).toBe(1)
  expect(status(r)).toMatchObject({ checkpoint: 'human', ready: false })
})
test('manual review requires an exhausted budget, changed content and a new verification', () => {
  const r = fixture()
  managed(r, true)
  const decision = { snapshot: load(r).state.verification!.snapshot, reason: 'fixture approval' }
  expect(() => beginReview(r, decision)).toThrow(/remain/)
  expect(load(r).state.review.round).toBe(0)
  beginReview(r)
  fs.appendFileSync(r.file('existing.txt'), 'edit')
  expect(() => beginReview(r, decision)).toThrow(/Verify/)
  expect(load(r).state.review.round).toBe(1)
})
test('links survive tags and renames; duplicate, broken and cyclic records are rejected', () => {
  const r = fixture(),
    a = decision(r, 'queue', 'queue', 'for reliability'),
    b = decision(r, 'replacement', 'faster', 'latency', [a.id])
  feature(r, 'orders', 'CSV', 'async', false, [], [a.id])
  expect(show(r, a.id).referencedBy).toHaveLength(2)
  r.git('add', 'docs')
  r.git('commit', '-m', 'csv')
  r.git('tag', 'csv')
  const req = r.file('docs/capyflow/features/orders/requirements.md')
  fs.appendFileSync(req, 'Excel')
  fs.renameSync(r.file(a.file), r.file('docs/capyflow/decisions/moved.md'))
  expect(show(r, 'orders', 'csv').documents.some((d) => d.text.includes('Excel'))).toBe(false)
  expect(show(r, a.id, 'csv').documents[0].path).toBe(a.file)
  expect(show(r, a.id).documents[0].path).toContain('moved')
  const p = r.file('docs/capyflow/decisions/moved.md'),
    { data, body } = front(read(p))
  fs.copyFileSync(p, r.file(a.file))
  expect(() => checked(r)).toThrow(/Duplicate/)
  fs.unlinkSync(r.file(a.file))
  fs.writeFileSync(p, markdown({ ...data, supersedes: [b.id] }, body))
  expect(() => checked(r)).toThrow(/Circular/)
  fs.unlinkSync(p)
  expect(() => checked(r)).toThrow(/missing/)
})
