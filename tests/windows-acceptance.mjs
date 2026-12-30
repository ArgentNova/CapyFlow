// Coordinator for the packaged CLI. Host calls are separate and require explicit approval.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [, , action, directory, role] = process.argv
const root = resolve(directory)
const login = action === 'audit-login'
const retention = action === 'audit-retention'
const checkout = login ? 'rounds' : retention ? 'claude-pending' : 'reports'
const repo = join(root, checkout)
const cli = join(root, 'tools/node_modules/capyflow/dist/cli.mjs')
const path = (name) => join(root, name)
const read = (name) => readFileSync(path(name), 'utf8')
const json = (name) => JSON.parse(read(name))
const save = (name, data) => writeFileSync(path(name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const hash = (value) => createHash('sha256').update(value).digest('hex')
const run = (cwd, cmd, ...args) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd()
const git = (dir, ...args) => run(path(dir), 'git', ...args)
const cf = (dir, ...args) => JSON.parse(run(path(dir), process.execPath, cli, ...args, '--json'))
const status = (dir) => cf(dir, 'status')
const report = (...args) => cf('reports', ...args)
const write = (name, data) => writeFileSync(join(repo, name), data + '\n')
const view = (dir) => {
  const s = status(dir)
  return {
    dir,
    branch: s.branch,
    head: s.head,
    id: s.selected,
    checkpoint: s.checkpoint,
    round: s.state?.review.round,
    stop: s.state?.delivery.stop,
    ready: s.ready,
    pending: s.pendingReview,
    next: s.next,
    healthy: cf(dir, 'doctor').healthy,
  }
}
function fingerprint() {
  return {
    head: git('reports', 'rev-parse', 'HEAD'),
    index: hash(git('reports', 'ls-files', '-s', '-z')),
    staged: hash(git('reports', 'diff', '--cached', '--binary')),
    work: hash(git('reports', 'diff', '--binary')),
    untracked: hash(read('reports/notes.csv')),
    selection: read('reports/.capyflow/local/current.json'),
    tasks: status('reports').tasks,
  }
}
function checkOriginal() {
  assert.deepEqual(fingerprint(), json('before.json'))
  assert.equal(status('reports').snapshot, json('initial.json').snapshot)
  console.log(
    'Original HEAD, index, staged and unstaged changes, untracked CSV, selection, tasks and snapshot match.',
  )
}
function context() {
  const c = report('review', 'context', '--diff')
  const file = `reports/.capyflow/local/context-${c.round}.json`
  if (existsSync(path(file))) assert.deepEqual(json(file), c)
  else save(file, c)
  console.log({ id: c.id, round: c.round, snapshot: c.snapshot, contextSHA256: hash(read(file)) })
  return c
}
function test() {
  const result = run(repo, process.execPath, '--test', 'export.test.mjs')
  console.log(result)
  return result.match(/pass (\d+)/)[1]
}
function verify(accepted) {
  const count = test()
  assert.equal(report('docs', 'check').valid, true)
  report(
    'verify',
    '--checks',
    JSON.stringify({
      test: { status: 'passed', evidence: `node --test export.test.mjs: ${count} passed, 0 failed` },
    }),
    '--accepted',
    accepted,
  )
  report('review', 'start')
  return context()
}
if (action === 'init') {
  assert.deepEqual(
    readdirSync(root).filter((file) => file !== 'candidate.tgz'),
    ['tools'],
  )
  assert.equal(json('tools/node_modules/capyflow/package.json').version, '1.0.0-alpha.3')
  mkdirSync(repo)
  const g = (...args) => git('reports', ...args)
  g('init', '-b', 'main')
  g('config', 'user.name', 'Fixture')
  g('config', 'user.email', 'fixture@example.invalid')
  write('payment.mjs', 'export const fee = cents => cents / 100')
  write('export.mjs', `export const csv = rows => rows.map(r => r.id).join('\\n')`)
  write(
    'export.test.mjs',
    `import assert from 'node:assert/strict'\nimport test from 'node:test'\nimport {csv} from './export.mjs'\ntest('empty',()=>assert.equal(csv([]),''))`,
  )
  write(
    'README.md',
    'Local reports. A production payment fee is one percent rounded to the nearest whole cent for nonnegative integer inputs.',
  )
  g('add', 'payment.mjs', 'export.mjs', 'export.test.mjs', 'README.md')
  g('commit', '-m', 'Production shop')
  g('tag', 'production')
  write('future.mjs', 'export const future = true')
  g('add', 'future.mjs')
  g('commit', '-m', 'Unreleased work')
  const args = ['init', '--agents', 'opencode', 'claude-code']
  assert.equal(report(...args).applied, false)
  assert.equal(g('status', '--porcelain'), '')
  report(...args, '--apply')
  assert.deepEqual(report(...args).changes, [])
  report('branch', 'feat/stock', '--base', 'main', '--worktree', path('stock'), '--apply')
  currentDraft(
    (...args) => cf('stock', ...args),
    'draft',
    'inventory',
    '--title',
    'Show inventory',
    '--feature',
    'stock',
    '--task',
    'Clarify stock rules',
    '--reason',
    'Warehouse',
    '--review',
    'off',
    '--stop',
    'development',
  )
  report(
    'feature',
    'order-export',
    '--requirements',
    'CSV preserves input order, repeated IDs and empty output, with LF separators and no trailing newline. formats() returns a fresh array containing csv then xlsx.',
    '--design',
    'Keep csv(rows) in export.mjs. Expose formats() in formats.mjs. Workbook encoding is external.',
    '--existing',
  )
  currentDraft(
    report,
    'draft',
    'formats',
    '--title',
    'Expose export formats',
    '--feature',
    'order-export',
    '--task',
    'Implement selector and check CSV',
    '--reason',
    'Add Excel selection without changing CSV output',
    '--review',
    'on',
    '--stop',
    'development',
  )
  report('confirm')
  write('export.mjs', `export const csv = rows => [...new Set(rows.map(r => r.id))].join('\\n')`)
  write('formats.mjs', `const options = ['csv','xlsx']\nexport const formats = () => options`)
  write(
    'export.test.mjs',
    read('reports/export.test.mjs').trimEnd() +
      `\nimport {formats} from './formats.mjs'\ntest('selector',()=>assert.deepEqual(formats(),['csv','xlsx']))`,
  )
  write('README.md', read('reports/README.md').trimEnd() + '\nStaged note.')
  g('add', 'README.md')
  write('README.md', read('reports/README.md').trimEnd() + '\nUnstaged note.')
  write('notes.csv', 'unrelated,17')
  report('task', 'done', '1')
  const first = verify('Empty CSV and selector ordering demonstrated by focused tests.')
  save('before.json', fingerprint())
  save('initial.json', {
    snapshot: first.snapshot,
    production: g('rev-parse', 'production'),
    stock: view('stock'),
    cli: hash(read('tools/node_modules/capyflow/dist/cli.mjs')),
  })
  console.log(json('initial.json'), view('reports'))
} else if (action === 'check') {
  checkOriginal()
  assert.deepEqual(view('stock'), json('initial.json').stock)
  if (existsSync(path('payment/.git'))) {
    const paused = status('reports')
    assert.equal(paused.checkpoint, 'paused')
    assert.equal(paused.state.delivery.stop, 'development')
    assert.equal(paused.state.review.round, 1)
    assert.equal(paused.reviewCurrent, true)
    assert.equal(paused.ready, false)
    for (const reviewer of ['spec', 'code']) {
      const result = paused.state.review.reports.find((r) => r.reviewer === reviewer)
      assert.deepEqual(result, json(`${reviewer}-1.json`))
      assert.ok(result.findings.some((f) => f.severity === 'blocker'))
    }
    assert.equal(git('reports', 'stash', 'list'), '')
    const payment = view('payment')
    assert.equal(payment.head, json('initial.json').production)
    assert.equal(payment.branch, 'fix/fee')
    assert.equal(payment.healthy, true)
    assert.equal(existsSync(path('payment/future.mjs')), false)
    assert.equal(git('payment', 'diff', '--cached', '--name-only'), '')
    console.log(payment)
  }
  console.log(view('reports'), view('stock'))
} else if (action === 'compaction') {
  const events = JSON.parse(
    run(repo, 'opencode', 'api', 'session.context', '--param', `sessionID=${role}`),
  ).data
  const index = events.findLastIndex((event) => event.type === 'compaction')
  assert.ok(index >= 0, 'No compaction event')
  const { id, reason, status: outcome, summary } = events[index]
  assert.equal(outcome, 'completed')
  assert.equal(reason, 'manual')
  const selected = JSON.parse(json('before.json').selection).change
  assert.ok(summary.includes(selected), 'Summary lost the selected change')
  const resumed = events.slice(index + 1).filter((event) => event.type === 'assistant')
  assert.ok(resumed.length, 'Resume the compacted session first')
  for (const message of resumed) assert.deepEqual(message.snapshot.files, [])
  assert.equal(events.at(-1).outcome, 'succeeded')
  const answer = resumed.at(-1).content.at(-1).text
  assert.ok(answer.includes(selected) && answer.includes('development'))
  console.log({ session: role, id, reason, outcome, selected, answer })
} else if (action === 'audit' || login || retention) {
  const round = Number(role)
  const c = json(`${checkout}/.capyflow/local/context-${round}.json`)
  assert.equal(c.round, round)
  assert.deepEqual(cf(checkout, 'review', 'context', '--diff'), c)
  const sources = {
    rounds: ['login.mjs', 'login.test.mjs'],
    reports: ['export.mjs', 'export.test.mjs', 'formats.mjs'],
    'claude-pending': ['expiry.mjs', 'expiry.test.mjs'],
  }
  const allowed = [
    `.capyflow/local/context-${round}.json`,
    ...c.approved.paths,
    ...sources[checkout],
  ].sort()
  const ids = process.argv.slice(5)
  assert.equal(ids.length, 2)
  assert.equal(new Set(ids).size, 2)
  for (const [i, id] of ids.entries()) {
    const name = ['spec', 'code'][i]
    const events = JSON.parse(
      run(repo, 'opencode', 'api', 'session.context', '--param', `sessionID=${id}`),
    ).data
    assert.equal(events.at(-1).outcome, 'succeeded')
    const messages = events.filter((e) => e.type === 'assistant')
    for (const m of messages) {
      assert.equal(m.agent, `capyflow-${name}-reviewer`)
      assert.deepEqual(m.snapshot.files, [])
    }
    const calls = messages.flatMap((m) => m.content).filter((t) => t.name)
    const paths = calls.map((t) => {
      assert.equal(t.name, 'read')
      assert.equal(t.state.status, 'completed')
      return t.state.input.path
    })
    assert.deepEqual([...new Set(paths)].sort(), allowed)
    const result = JSON.parse(messages.at(-1).content.at(-1).text)
    assert.equal(result.snapshot, c.snapshot)
    assert.equal(result.reviewer, name)
    const reply = login ? `${name}-reply.txt` : `${name}-${round}.txt`
    if (login || retention || existsSync(path(reply)))
      assert.deepEqual(JSON.parse(read(reply).trim()), result)
    const file = `${name}-${round}.json`
    if (existsSync(path(file))) assert.deepEqual(json(file), result)
    else save(file, result)
    console.log(
      name,
      id,
      messages[0].model.id,
      paths.length,
      'authorized reads, no changed files',
      result.findings.map((f) => [f.severity, f.location]),
    )
  }
} else if (action === 'submit') {
  const c = context()
  assert.ok(['spec', 'code'].includes(role))
  for (const name of ['spec', 'code']) {
    const data = json(`${name}-${c.round}.json`)
    assert.equal(data.snapshot, c.snapshot)
    assert.equal(data.reviewer, name)
    assert.ok(Array.isArray(data.findings))
  }
  const r = report('review', 'submit', '--file', path(`${role}-${c.round}.json`))
  assert.deepEqual(context(), c)
  console.log(
    r.reports.map((x) => [x.reviewer, x.findings.map((f) => f.severity)]),
    view('reports'),
  )
} else if (action === 'verify') {
  const s = status('reports')
  assert.equal(s.state.paused, false, 'Resume the selected export before verification')
  assert.equal(s.state.delivery.stop, 'development')
  assert.equal(s.evidenceCurrent, false)
  assert.equal(s.state.review.round, 1)
  assert.equal(s.reviewCurrent, false)
  assert.equal(s.approvalCurrent, true)
  assert.equal(s.selected, JSON.parse(json('before.json').selection).change)
  run(
    repo,
    process.execPath,
    '--input-type=module',
    '-e',
    `import assert from 'node:assert/strict';import {csv} from './export.mjs';import {formats} from './formats.mjs';assert.equal(csv([{id:2},{id:2},{id:1}]),'2\\n2\\n1');const a=formats();a.pop();assert.deepEqual(formats(),['csv','xlsx'])`,
  )
  assert.equal(
    verify('Repeated IDs and ordering preserved; mutating a returned list does not affect later calls.')
      .round,
    2,
  )
} else if (action === 'final') {
  const original = json('before.json'),
    now = fingerprint()
  for (const k of ['head', 'index', 'staged', 'untracked', 'selection', 'tasks'])
    assert.deepEqual(now[k], original[k])
  assert.equal(git('reports', 'diff', '--', 'README.md').includes('+Unstaged note.'), true)
  assert.deepEqual(view('stock'), json('initial.json').stock)
  const result = ['reports', 'payment', 'stock'].map(view)
  assert.equal(new Set(result.map((v) => v.id)).size, 3)
  assert.equal(git('reports', 'stash', 'list'), '')
  assert.equal(git('payment', 'diff', '--cached', '--name-only'), '')
  assert.equal(git('payment', 'diff', 'HEAD', '--', 'export.mjs', 'export.test.mjs', 'README.md'), '')
  assert.equal(existsSync(path('payment/formats.mjs')), false)
  assert.equal(existsSync(path('payment/notes.csv')), false)
  assert.equal(git('reports', 'diff', 'HEAD', '--', 'payment.mjs'), '')
  assert.equal(
    read('reports/README.md').replaceAll('\r\n', '\n'),
    git('reports', 'show', ':README.md').replaceAll('\r\n', '\n') + '\nUnstaged note.\n',
  )
  assert.equal(status('payment').state.base, json('initial.json').production)
  const current = status('reports')
  const review = current.state.review
  assert.equal(current.reviewCurrent, true)
  assert.equal(current.evidenceCurrent, true)
  assert.deepEqual(current.pendingReview, [])
  for (const [round, reports] of [
    [1, review.prior],
    [2, review.reports],
  ]) {
    const context = json(`reports/.capyflow/local/context-${round}.json`)
    assert.equal(context.id, current.selected)
    assert.equal(reports.length, 2)
    for (const name of ['spec', 'code']) {
      const saved = json(`${name}-${round}.json`)
      assert.equal(saved.snapshot, context.snapshot)
      assert.deepEqual(
        reports.find((r) => r.reviewer === name),
        saved,
      )
    }
  }
  assert.equal(git('stock', 'diff', '--cached', '--name-only'), '')
  assert.equal(result[1].branch, 'fix/fee')
  assert.equal(result[1].round, 0)
  assert.equal(status('payment').state.review.enabled, false)
  assert.equal(result[0].round, 2)
  for (const v of result) {
    assert.ok(v.healthy)
    assert.equal(v.stop, 'development')
    assert.equal(git(v.dir, 'remote'), '')
    if (v.dir !== 'stock') {
      assert.equal(v.checkpoint, 'completed')
      assert.ok(v.ready)
      assert.ok(cf(v.dir, 'docs', 'check').valid)
    }
  }
  assert.equal(result[1].head, json('initial.json').production)
  assert.equal(hash(read('tools/node_modules/capyflow/dist/cli.mjs')), json('initial.json').cli)
  assert.equal(existsSync(path('payment/future.mjs')), false)
  console.log(
    result,
    'Original staging, selection, untracked CSV, README note and sibling selection preserved.',
  )
} else
  throw Error('Use init, check, compaction, audit, audit-login, audit-retention, submit, verify or final')
