import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { cli, fixture, managed, testCli } from './support.js'
import { Repo } from '../src/git.js'
import { locked } from '../src/files.js'
import { feature, show } from '../src/knowledge.js'
import { configure } from '../src/config.js'
import { setup, doctor } from '../src/installer.js'
import { branch, commit, hook } from '../src/delivery.js'
import { beginReview, complete, confirm, draft, lifecycle, load, submitReview } from '../src/workflow.js'

test('CSV and Excel have distinct changes and share a single living pair', () => {
  const r = fixture()
  const csv = managed(r)
  complete(r)
  r.git('add', 'docs')
  r.git('commit', '-m', 'CSV export')
  r.git('tag', 'csv')
  const w = new Repo(r.root)
  const req = w.file('docs/capyflow/features/export/requirements.md')
  fs.appendFileSync(req, 'Support Excel as well.\n')
  const excel = draft(w, 'excel', 'Export Excel', {
    reason: 'Spreadsheets',
    feature: ['export'],
    task: ['Check both formats'],
    review: 'off',
  }).id
  confirm(w)
  const old = show(w, 'export', 'csv')
  expect(old.referencedBy.map((x) => x.id)).toEqual([csv])
  expect(old.documents.find((d) => d.kind === 'requirements')?.text).not.toContain('Excel')
  const current = show(w, 'export')
  expect(current.documents.map((x) => x.kind).sort()).toEqual(['design', 'requirements'])
  expect(current.referencedBy.map((x) => x.id).sort()).toEqual([csv, excel].sort())
  expect(current.documents.find((d) => d.kind === 'requirements')?.text).toContain('Excel')
  expect(excel).not.toBe(csv)
})

test('completed offline change survives agent switch and scoped code plus docs commit', () => {
  const r = fixture()
  fs.writeFileSync(r.file('export.mjs'), "export const format = 'csv'\n")
  const id = managed(r)
  complete(r)
  const before = cli(r, 'status').data
  expect(before).toMatchObject({
    ready: true,
    head: r.head,
    state: { review: { enabled: false, round: 0 } },
  })
  expect(r.git('remote')).toBe('')
  expect(r.git('diff', '--cached', '--name-only')).toBe('')
  setup(r, 'agent', { agents: ['claude-code'], apply: true })
  expect(doctor(r).agents).toEqual(['claude-code'])
  expect(cli(r, 'resume', id).status).toBe(0)
  expect(cli(r, 'status').data).toMatchObject({ selected: id, ready: true, snapshot: before.snapshot })
  const paths = ['export.mjs', ...before.state.confirmed.paths]
  const plan = commit(r, paths)
  commit(r, paths, undefined, plan.token)
  expect(r.git('diff', '--name-only', r.head!, 'HEAD').trim().split('\n').sort()).toEqual(paths.sort())
  expect(show(new Repo(r.root), id, 'HEAD').documents[0].text).toContain('## Verification')
  expect(r.git('remote')).toBe('')
})

// Building several releases and a rollback can exceed the CLI's 90-second command limit.
const historyTimeout = 180_000
test(
  'rollback restores synchronous behavior and retains the queued tag and renamed ADR',
  { timeout: historyTimeout },
  () => {
    const root = fixture(false, false).root
    execFileSync(process.execPath, [path.resolve('tests/history-fixture.mjs'), root], {
      cwd: root,
      env: { ...process.env, CAPYFLOW_TEST_CLI: testCli },
      timeout: historyTimeout,
      windowsHide: true,
    })
    const history = new Repo(path.join(root, 'history'))
    expect(history.changes()).toEqual([])
    expect(history.tree('queued')).toBe(history.tree('worker'))
    expect(history.git('show', 'HEAD:report.mjs')).toBe(history.git('show', 'excel:report.mjs'))
  },
)

test('missing design blocks completion repeatedly without touching progress or evidence', () => {
  const r = fixture()
  const id = managed(r)
  const file = r.file('docs/capyflow/features/export/design.md')
  const design = fs.readFileSync(file)
  const before = load(r).raw
  fs.unlinkSync(file)
  for (let i = 0; i < 2; i++) {
    expect(cli(r, 'complete')).toMatchObject({
      status: 1,
      data: { error: expect.stringMatching(/Missing design/) },
    })
    expect(cli(r, 'status').data).toMatchObject({ selected: id, ready: false, checkpoint: 'reconfirm' })
    expect(load(r).raw).toBe(before)
  }
  fs.writeFileSync(file, design)
  expect(cli(r, 'complete').status).toBe(0)
  expect(show(r, id).documents[0].text.match(/## Verification/g)).toHaveLength(1)
})

test('two paused candidates require explicit selection and retain their own tasks', () => {
  const r = fixture()
  const first = managed(r, true)
  beginReview(r)
  lifecycle(r, 'pause')
  const saved = load(r).raw
  const second = draft(r, 'invoice', 'Invoice', {
    feature: ['invoice'],
    reason: 'Receipts',
    task: ['Check tax'],
    review: 'off',
  }).id
  lifecycle(r, 'pause')
  fs.unlinkSync(r.local('current.json'))
  const s = cli(r, 'status').data
  expect(s.selected).toBeNull()
  expect(s.candidates.map((x: { id: string }) => x.id).sort()).toEqual([first, second].sort())
  expect(cli(r, 'resume').status).toBe(1)
  expect(cli(r, 'task', 'done', '1').status).toBe(1)
  expect(fs.existsSync(r.local('current.json'))).toBe(false)
  expect(cli(r, 'resume', second).status).toBe(0)
  expect(cli(r, 'status').data).toMatchObject({
    selected: second,
    next: 'Check tax',
    checkpoint: 'confirm',
  })
  expect(load(r, first).raw).toBe(saved)
})

test('workspace lock rejects overlapping task and review writes without losing a report', () => {
  const r = fixture()
  managed(r, true)
  const snapshot = beginReview(r).review.snapshot!
  const report = { reviewer: 'spec', snapshot, summary: 'Fixture', findings: [] }
  submitReview(r, report)
  const before = load(r).raw
  locked(r.local('workspace'), () => {
    expect(cli(r, 'task', 'undo', '1').data.error).toMatch(/EEXIST|locked/)
    expect(() => submitReview(r, { ...report, reviewer: 'code' })).toThrow(/EEXIST|locked/)
  })
  expect(load(r).raw).toBe(before)
  submitReview(r, { ...report, reviewer: 'code' })
  expect(load(r).state.review.reports.map((x) => x.reviewer)).toEqual(['spec', 'code'])
  expect(load(r).tasks[0].done).toBe(true)
})

test('per-change opt-out expires and mandatory destination checks still apply', () => {
  const r = fixture()
  configure(r, 'project', { review: { enabled: true }, git: { requireReview: ['release'] } }, true)
  managed(r, false)
  expect(complete(r).review.enabled).toBe(false)
  r.git('add', 'docs', '.capyflow/config.yaml')
  r.git('commit', '-m', 'Locally verified change')
  const w = new Repo(r.root)
  const input = `refs/heads/main ${w.head} refs/heads/release ${'0'.repeat(40)}\n`
  expect(() => hook(w, 'pre-push', input)).toThrow(/needs review/)
  expect(
    draft(w, 'second', 'Next change', { reason: 'Another format', feature: ['export'] }).review.enabled,
  ).toBe(true)
})

test('repeat setup and linked checkout preserve custom instructions and Git hooks', () => {
  const r = fixture(false)
  const hookFile = r.common + '/hooks/pre-commit'
  const original = '#!/bin/sh\nexit 0\n'
  fs.writeFileSync(hookFile, original, { mode: 0o755 })
  fs.writeFileSync(r.file('AGENTS.md'), 'Keep project rules.\n')
  r.git('add', 'AGENTS.md')
  r.git('commit', '-m', 'Local conventions')
  const w = new Repo(r.root)
  const options = { apply: true, agents: ['opencode', 'claude-code'] }
  const originalRules = fs.readFileSync(w.file('AGENTS.md'), 'utf8')
  const checkoutRules = w.git('cat-file', '--filters', 'HEAD:AGENTS.md')
  setup(w, 'init', options)
  const first = fs.readFileSync(w.file('AGENTS.md'), 'utf8')
  expect(setup(w, 'init', options).changes).toEqual([])
  const other = new Repo(branch(w, 'second', 'HEAD', w.root + ' second', true).target)
  expect(first.match(/<!-- CAPYFLOW:START -->/g)).toHaveLength(1)
  expect(first.startsWith(originalRules)).toBe(true)
  for (const repo of [w, other]) {
    const rules = repo === w ? originalRules : checkoutRules
    expect(fs.readFileSync(repo.file('AGENTS.md'), 'utf8')).toBe(rules + first.slice(originalRules.length))
    expect(doctor(repo).agents).toEqual(options.agents)
    for (const host of ['.claude', '.opencode'])
      expect(fs.existsSync(repo.file(host + '/skills/capyflow/SKILL.md'))).toBe(true)
  }
  feature(w, 'export', 'CSV', 'Sync')
  const id = draft(w, 'csv', 'CSV', {
    feature: ['export'],
    reason: 'Reports',
    task: ['Test CSV'],
    review: 'off',
  }).id
  confirm(w)
  const progress = load(w).raw
  const shared = show(w, 'export').documents
  const skill = w.file('.opencode/skills/capyflow/SKILL.md')
  fs.appendFileSync(skill, '\nUser note.\n')
  setup(w, 'update', { apply: true })
  setup(w, 'uninstall', { apply: true })
  expect(fs.readFileSync(skill, 'utf8')).toContain('User note.')
  expect(fs.readFileSync(hookFile, 'utf8')).toBe(original)
  expect(fs.readFileSync(w.file('AGENTS.md'), 'utf8')).toBe('Keep project rules.\n')
  expect(load(w, id).raw).toBe(progress)
  expect(show(w, 'export').documents).toEqual(shared)
  expect(doctor(other).agents).toEqual(options.agents)
  expect(fs.existsSync(other.file('.opencode/skills/capyflow/SKILL.md'))).toBe(true)
})
