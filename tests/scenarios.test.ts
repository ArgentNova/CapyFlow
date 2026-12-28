import { test, expect } from 'vitest'
import fs from 'node:fs'
import { fixture, managed, cli } from './support.js'
import { configure, settings } from '../src/config.js'
import { Repo, run } from '../src/git.js'
import { setup, doctor } from '../src/installer.js'
import { branch, commit } from '../src/delivery.js'
import { feature, show } from '../src/knowledge.js'
import {
  draft,
  confirm,
  complete,
  edit,
  lifecycle,
  load,
  status,
  verificationResult,
  verify,
} from '../src/workflow.js'

test('E2E-03: phone login UI, per-change review override and required provider check', () => {
  const r = fixture()
  configure(
    r,
    'project',
    { review: { enabled: true }, verification: { required: ['test', 'provider'] } },
    true,
  )
  const id = draft(r, 'phone-login', 'Phone-code login', {
    reason: 'Expose phone login in the demo',
    feature: ['login'],
    task: ['Test login screen'],
    review: 'off',
    stop: 'development',
  }).id
  feature(
    r,
    'login',
    'Show code entry after successful provider dispatch only.',
    'The UI consumes provider status; verification stays with the provider.',
  )
  confirm(r)
  fs.writeFileSync(
    r.file('login.mjs'),
    `export const screen = status => status === 'sent' ? 'enter-code' : 'request-code'\n`,
  )
  fs.writeFileSync(
    r.file('login.test.mjs'),
    `import assert from 'node:assert/strict';import {screen} from './login.mjs';assert.equal(screen('sent'),'enter-code');assert.equal(screen('unavailable'),'request-code')\n`,
  )
  expect(run(r.root, process.execPath, ['--test', 'login.test.mjs'])).toContain('login.test.mjs')
  edit(r, (_, tasks) => {
    tasks[0].done = true
  })
  expect(() =>
    verificationResult(r, {
      test: { status: 'passed', evidence: 'node --test login.test.mjs' },
      provider: { status: 'missing', evidence: 'No provider environment' },
    }),
  ).toThrow(/provider/)
  expect(cli(r, 'status').data).toMatchObject({
    selected: id,
    checkpoint: 'verify',
    ready: false,
    state: {
      failed: { provider: 'No provider environment' },
      review: { enabled: false },
      delivery: { stop: 'development' },
    },
  })
  expect(settings(r).review.enabled).toBe(true)
  expect(() => complete(r)).toThrow(/verification/)
  expect(show(r, id).documents[0].text).not.toContain('## Verification')
  expect(r.rev('HEAD')).toBe(r.head)
})

test('E2E-06: repair a payment fixture from a production tag without touching paused export files', () => {
  const baseline = fixture(false)
  fs.writeFileSync(baseline.file('pay.mjs'), 'export const fee = cents => cents * 0.01\n')
  baseline.git('add', 'pay.mjs')
  baseline.git('commit', '-m', 'payment')
  baseline.git('tag', 'production')
  fs.writeFileSync(baseline.file('existing.txt'), 'later work\n')
  baseline.git('add', 'existing.txt')
  baseline.git('commit', '-m', 'post production')
  const r = new Repo(baseline.root)
  setup(r, 'init', { apply: true })
  const id = managed(r)
  fs.appendFileSync(r.file('existing.txt'), 'staged\n')
  r.git('add', 'existing.txt')
  fs.appendFileSync(r.file('existing.txt'), 'unstaged\n')
  fs.writeFileSync(r.file('draft.csv'), 'untracked')
  const state = () => [r.snapshot(), r.snapshot('INDEX'), r.changes(), r.rev('HEAD')]
  const before = state()
  lifecycle(r, 'pause')
  const fix = new Repo(branch(r, 'fix/fee', 'production', r.root + ' payment', true).target)
  expect(fix.head).toBe(r.rev('production'))
  expect(fix.head).not.toBe(r.head)
  expect(doctor(fix).healthy).toBe(true)
  expect(fix.changes().map((entry) => entry.path)).toEqual(['.capyflow/config.yaml'])
  feature(fix, 'payment', 'Round the one percent fee to whole cents.', 'Use nearest cent.')
  const change = draft(fix, 'fee', 'Round fee', {
    feature: ['payment'],
    task: ['Check fee'],
    reason: 'Fractional cents',
    review: 'off',
    stop: 'commit',
  })
  confirm(fix)
  fs.writeFileSync(
    fix.file('pay.test.mjs'),
    `import {fee} from './pay.mjs';import assert from 'node:assert/strict';assert.equal(fee(155),2)\n`,
  )
  const check = () => run(fix.root, process.execPath, ['--test', 'pay.test.mjs'])
  expect(check).toThrow(/AssertionError/)
  fs.writeFileSync(fix.file('pay.mjs'), 'export const fee = cents => Math.round(cents / 100)\n')
  expect(check()).toContain('pay.test.mjs')
  edit(fix, (_, tasks) => {
    tasks[0].done = true
  })
  verify(fix, { test: 'node --test pay.test.mjs passed' }, '155 cents incurs a two cent fee')
  complete(fix)
  const paths = fix.changes().map((c) => c.path)
  commit(fix, paths, undefined, commit(fix, paths).token)
  expect(fix.git('log', '-1', '--format=%B')).toContain(change.id)
  expect(fix.git('ls-tree', '-r', '--name-only', 'HEAD')).not.toMatch(/draft.csv|features\/export/)
  expect(status(new Repo(fix.root))).toMatchObject({ ready: true, selected: change.id })
  lifecycle(r, 'resume', id)
  expect(load(r).state.id).toBe(id)
  expect(state()).toEqual(before)
})
