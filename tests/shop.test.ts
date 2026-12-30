import { test, expect } from 'vitest'
import fs from 'node:fs'
import { fixture, cli } from './support.js'
import { Repo, run } from '../src/git.js'
import { setup } from '../src/installer.js'
import { checked, feature, show, decision } from '../src/knowledge.js'
import { confirm, draft, complete, edit, verify, load } from '../src/workflow.js'
import { cross, crossResult } from '../src/delivery.js'
import { front, markdown, read } from '../src/files.js'

function start(r: Repo, slug: string, reason: string) {
  const s = draft(r, slug, reason, {
    reason,
    feature: ['order-export'],
    review: 'off',
    task: ['test'],
    stop: 'development',
  })
  confirm(r)
  return s.id
}
function exercise(r: Repo, expected: string) {
  const result = run(r.root, process.execPath, ['--test', 'shop.test.mjs'])
  expect(result).toContain(expected)
  edit(r, (_, tasks) => {
    tasks[0].done = true
  })
  verify(r, { test: `node --test shop.test.mjs: ${expected}` }, expected)
  complete(r)
}
test('E2E-02/05/11: incremental adoption, tag lookup, revision, ADR and timezone fix', () => {
  const r = fixture(false)
  const write = (file: string, body: string) => fs.writeFileSync(r.file(file), body)
  write('report.mjs', `export const formats=['csv']\n`)
  write('README.md', 'Finance can export CSV; report dates must use UTC.\n')
  write('payment.mjs', '// untouched\n')
  write('AGENTS.md', 'Preserve report order.\n')
  write(
    'shop.test.mjs',
    `import { test } from 'node:test'; import assert from 'node:assert/strict'; import {formats} from './report.mjs'; test('csv',()=>assert.ok(formats.includes('csv')))\n`,
  )
  r.git('add', 'README.md', 'AGENTS.md', 'report.mjs', 'payment.mjs', 'shop.test.mjs')
  r.git('commit', '-m', 'legacy CSV')
  let w = new Repo(r.root)
  setup(w, 'init', { apply: true })
  expect(checked(w).entries).toEqual([])
  const observed = 'Observed: CSV in report.mjs. Confirmed: use UTC (README.md). Open: maximum file size.'
  expect(() =>
    feature(w, 'order-export', 'Use UTC', 'Preserve order', true, [], [], { observed: 'CSV' }),
  ).toThrow(/source/)
  feature(w, 'order-export', 'Use UTC (README.md).', 'Preserve order (AGENTS.md).', true, [], [], {
    observed: 'CSV',
    source: 'report.mjs',
    open: 'Maximum file size?',
  })
  expect(show(w, 'order-export').documents.find((d) => d.kind === 'requirements')?.text).toMatch(
    /Confirmed requirements[\s\S]*Observed behavior[\s\S]*Source: report.mjs[\s\S]*Open questions/,
  )
  expect(() => feature(w, 'order-export', observed, 'duplicate', true)).toThrow(/Already/)
  expect(checked(w).entries).toHaveLength(2)
  w.git('add', 'docs', '.capyflow/config.yaml')
  w.git('commit', '-m', 'document observed behavior')
  w.git('tag', 'csv-only')
  const legacyHead = w.head
  w = new Repo(r.root)
  const req = 'docs/capyflow/features/order-export/requirements.md'
  fs.appendFileSync(w.file(req), 'Excel (.xlsx) is supported. Retain files for seven days.\n')
  const id = start(w, 'excel', 'Finance needs Excel')
  write('report.mjs', `export const formats=['csv','xlsx'];export const days=7\n`)
  fs.appendFileSync(
    w.file('shop.test.mjs'),
    `import {days} from './report.mjs';test('excel',()=>assert.ok(formats.includes('xlsx')));test('retention',()=>assert.equal(days,7))\n`,
  )
  exercise(w, 'retention')
  expect(
    show(w, 'order-export', 'csv-only')
      .documents.map((e) => e.text)
      .join(),
  ).not.toContain('Excel')
  expect(
    show(w, 'order-export')
      .documents.map((e) => e.text)
      .join(),
  ).toContain(legacyHead)
  expect(show(w, 'order-export').referencedBy).toHaveLength(1)
  expect(load(w).state.id).toBe(id)
  const adr = decision(w, 'worker', 'Use a worker', 'Large reports block interactive requests.')
  const design = w.file('docs/capyflow/features/order-export/design.md')
  const { data, body } = front(read(design))
  fs.writeFileSync(design, markdown({ ...data, decisions: [adr.id] }, body + '\nQueue large reports.\n'))
  const asyncId = start(w, 'queued', 'Allow background processing')
  const file = show(w, asyncId).documents[0],
    c = front(file.text)
  write(file.path, markdown({ ...c.data, decisions: { introduced: [adr.id] } }, c.body))
  write(req, read(w.file(req)).replace('seven days', 'one day'))
  expect(confirm(w, 'Limit stored files to one day').id).toBe(asyncId)
  write('shop.test.mjs', read(w.file('shop.test.mjs')).replace('days,7', 'days,1'))
  expect(() => run(w.root, process.execPath, ['--test', 'shop.test.mjs'])).toThrow(/retention/)
  write(
    'report.mjs',
    read(w.file('report.mjs')).replace('days=7', 'days=1') + `export const queue=async()=>formats\n`,
  )
  fs.appendFileSync(
    w.file('shop.test.mjs'),
    `import {queue} from './report.mjs';test('worker',async()=>assert.deepEqual(await queue(),formats))\n`,
  )
  exercise(w, 'worker')
  expect(
    show(w, adr.id)
      .referencedBy.map((e) => e.id)
      .sort(),
  ).toEqual([asyncId, 'order-export'].sort())
  const unchanged = show(w, 'order-export').documents
  start(w, 'utc', 'Correct timezone handling')
  fs.appendFileSync(w.file('report.mjs'), `export const day=date=>date.toISOString().slice(0,10)\n`)
  fs.appendFileSync(
    w.file('shop.test.mjs'),
    `import {day} from './report.mjs'; test('UTC',()=>assert.equal(day(new Date('2026-01-02T00:10:00+08:00')),'2026-01-01'))\n`,
  )
  exercise(w, 'UTC')
  expect(show(w, 'order-export').documents).toEqual(unchanged)
  expect(w.git('diff', 'HEAD', '--', 'payment.mjs')).toBe('')
  expect(cli(w, 'status').data.ready).toBe(true)
})

test('E2E-09: clean merge breaks a historic worker without a Feature record; repair survives a 60-minute job', () => {
  const r = fixture(false)
  r.git('switch', '-c', 'historic-export')
  const set = (p: string, s: string) => fs.writeFileSync(r.file(p), s)
  set('README.md', 'Accepted exports must finish after session expiry.\n')
  set('auth.mjs', 'export const active=t=>t<120\n')
  set(
    'export.mjs',
    `import {active} from './auth.mjs';export function submit(t){if(!active(t))throw Error('Expired');return elapsed=>{if(!active(elapsed))throw Error('Session expired');return 'ready'}}\n`,
  )
  set(
    'shop.test.mjs',
    `import {test} from 'node:test';import assert from 'node:assert/strict';import {submit} from './export.mjs';test('small',()=>assert.equal(submit(0)(2),'ready'))\n`,
  )
  r.git('add', 'auth.mjs', 'README.md', 'export.mjs', 'shop.test.mjs')
  r.git('commit', '--date=6 weeks ago', '-m', 'enterprise export')
  r.git('switch', 'main')
  r.git('merge', '--ff-only', 'historic-export')
  r.git('branch', '-d', 'historic-export')
  r.git('switch', '-c', 'session')
  const w = new Repo(r.root)
  setup(w, 'init', { apply: true })
  feature(w, 'authentication', 'Expire at 30 minutes', 'Check submission time', true)
  draft(w, 'session', 'Session expiry', {
    feature: ['authentication'],
    task: ['test'],
    review: 'off',
    reason: 'Shorter session',
  })
  confirm(w)
  set('auth.mjs', 'export const active=t=>t<30\n')
  expect(run(w.root, process.execPath, ['--test', 'shop.test.mjs'])).toContain('small')
  w.git('add', 'docs', 'auth.mjs', '.capyflow/config.yaml')
  w.git('commit', '-m', 'shorter sessions')
  const clean = new Repo(w.root),
    scope = cross(clean, 'main')
  expect(scope.merged).toBeTruthy()
  expect(scope.targetRecords).toHaveLength(0)
  expect(scope.recentHistory).toContain('enterprise export')
  expect(w.git('grep', '-n', 'active', 'main', '--', 'export.mjs')).toContain('active(elapsed)')
  const check = `import {submit} from './export.mjs';submit(0)(60)`
  expect(() => run(w.root, process.execPath, ['--input-type=module', '-e', check])).toThrow(
    /Session expired/,
  )
  const result = crossResult(clean, 'main', undefined, {
    reviewer: 'cross',
    snapshot: scope.snapshot,
    summary: 'Synthetic finding for gate test',
    findings: [
      {
        severity: 'blocker',
        location: 'export.mjs',
        trigger: '60 minute job',
        evidence: 'Session expired',
        impact: 'accepted jobs fail',
        remedy: 'check only at submission',
      },
    ],
  })
  expect(result.reasons).toContain('Cross Check blocked')
  set(
    'export.mjs',
    `import {active} from './auth.mjs';export function submit(t){if(!active(t))throw Error('Expired');return ()=>'ready'}\n`,
  )
  fs.appendFileSync(
    w.file('shop.test.mjs'),
    `test('hour-long job',()=>assert.equal(submit(0)(60),'ready'));test('expired',()=>assert.throws(()=>submit(30),/Expired/))\n`,
  )
  feature(
    clean,
    'order-export',
    'Accepted jobs must finish (README.md).',
    'Check at submission; see shop.test.mjs',
    true,
    ['authentication'],
  )
  confirm(clean, 'Regression at 60 minutes', ['authentication', 'order-export'])
  exercise(clean, 'hour-long job')
  expect(crossResult(clean, 'main').reasons).toContain('Missing or stale Cross Check')
})
