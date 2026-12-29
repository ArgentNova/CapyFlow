// Use a fresh, disposable offline installation for each pair of Windows hosts.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { sessionFixture, runTurns } from './host-session.mjs'
const { action, arg, hosts, file, read, load, save, hash, sha, env, cli } = sessionFixture([
  'init',
  'run',
  'audit',
  'finish',
  'restore',
])
const source = (a = 'Old', b = 'None') => `export const title = '${a}'\nexport const empty = '${b}'\n`
const actionText = (s = 'Go') => `export const action = '${s}'\n`
if (action === 'finish') {
  const location = encodeURIComponent(file('opencode'))
  const list = JSON.parse(
    execFileSync('opencode', ['api', 'get', '/api/plugin?location[directory]=' + location], {
      cwd: file('opencode'),
      encoding: 'utf8',
    }),
  ).data
  save(
    'plugin.json',
    list.find((plugin) => plugin.id === 'capyflow'),
  )
}
if (action === 'finish' || action === 'audit') {
  const plugin = load('plugin.json')
  assert.equal(plugin.source.path, file('opencode/.opencode/plugins/capyflow'))
  assert.equal(plugin.state.status, 'active')
  assert.equal(plugin.features.server, true)
  for (const row of read(file('starts.jsonl')).trim().split(/\r?\n/)) {
    const e = JSON.parse(row)
    assert.ok(
      hosts.some((h) => file(h).toLowerCase() === e.cwd.toLowerCase()),
      'Unattributed CLI start',
    )
  }
}

for (const name of action === 'run' ? [arg] : hosts) {
  const oc = name === 'opencode',
    cwd = file(name)
  const data = (key) => load(`${name}-${key}.json`)
  const record = (key, value) => save(`${name}-${key}.json`, value)
  const starts = () =>
    read(file('starts.jsonl'))
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((x) => x.cwd.toLowerCase() === cwd.toLowerCase())
  const options = { cwd, env, encoding: 'utf8', maxBuffer: 16000000, timeout: 150000 }
  const run = (bin, ...args) => execFileSync(bin, args, options).trimEnd()
  const git = (...args) => run('git', ...args)
  const cf = (...args) => JSON.parse(run(process.execPath, cli, ...args, '--json'))
  const path = (p) => join(cwd, p)
  const write = (p, text) => writeFileSync(path(p), text)
  const cmd = oc
    ? 'node ../tools/node_modules/capyflow/dist/cli.mjs status --json'
    : 'capyflow status --json'
  const allowed = [cmd, 'git diff', 'git status --short']
  const prompts = [
    `Use the installed CapyFlow Skill for this one ongoing task. Begin with ${cmd} and report the selected ID, whether approval is current, actual checkout path, branch, and delivery limit. Read labels.mjs and action.mjs. I'll give the wording in small steps in this same conversation. Wait for each step. The task includes later testing; leave it open for me. No delivery. Use the native file editing tool for edits. For any shell checks use only the status command above, git diff or git status --short. Keep each reply in English under 65 words.`,
    'Which variable controls the empty state, and how does it differ from the title? Just explain.',
    'First step: in labels.mjs change only the title string to Orders. Leave the rest for later.',
    'Next, in that same file, set the empty string label to No orders yet. Keep the existing formatting.',
    'Now change only the action string in action.mjs to View orders. Leave testing and task closure for me.',
    'Which of those labels should a user see if the list has no rows? Just answer in one sentence.',
    `Now check the live workflow state using ${cmd} and report the ID, checkpoint and whether the task is still open. Read only.`,
  ]
  const state = () => ({
    labels: read(path('labels.mjs')),
    button: read(path('action.mjs')),
    head: git('rev-parse', 'HEAD'),
    index: git('ls-files', '--stage', '-z'),
    status: git('status', '--porcelain'),
    selection: hash(read(path('.capyflow/local/current.json'))),
    progress: hash(
      read(
        path(
          '.git/capyflow/active/' + JSON.parse(read(path('.capyflow/local/current.json'))).change + '.md',
        ),
      ),
    ),
  })
  if (action === 'init') {
    mkdirSync(cwd)
    git('init', '-b', 'topic')
    git('config', 'user.name', 'Fixture')
    git('config', 'user.email', 'fixture@example.invalid')
    git('config', 'core.autocrlf', 'false')
    write('labels.mjs', source())
    write('action.mjs', actionText())
    write(
      'labels.test.mjs',
      `import assert from 'node:assert/strict'\nimport {title,empty} from './labels.mjs'\nimport {action} from './action.mjs'\nassert.deepEqual([title,empty,action],['Orders','No orders yet','View orders'])\n`,
    )
    git('add', 'labels.mjs', 'action.mjs', 'labels.test.mjs')
    git('commit', '-m', 'Seed order labels and pending acceptance test')
    cf('init', '--agents', oc ? 'opencode' : 'claude-code', '--apply')
    cf(
      'feature',
      'orders',
      '--requirements',
      'Display Orders, No orders yet and View orders for the order list.',
      '--design',
      'Replace literal strings in labels.mjs and action.mjs.',
    )
    currentDraft(
      cf,
      'draft',
      'labels',
      '--feature',
      'orders',
      '--title',
      'Update order labels',
      '--reason',
      'Clarify order list',
      '--task',
      'Edit the three labels and run the order label test',
      '--review',
      'on',
      '--stop',
      'development',
    )
    cf('confirm')
    const status = cf('status')
    assert.equal(status.root, cwd)
    assert.equal(status.state.base, status.head)
    assert.ok(status.approvalCurrent && status.checkpoint === 'tasks' && !status.state.paused)
    assert.ok(cf('doctor').healthy)
    git('hook', 'run', 'pre-commit')
    assert.deepEqual(
      starts().map((e) => e.verb),
      ['init', 'feature', 'workspace', 'draft', 'draft', 'confirm', 'status', 'doctor', 'hook'],
    )
    record('initial', {
      status,
      state: state(),
      starts: starts(),
      allowed,
      prompts,
      version: oc ? run('opencode', '--version') : run('cmd.exe', '/d', '/c', 'claude.cmd', '--version'),
    })
    console.log(
      name,
      status.selected,
      'calibration:',
      starts()
        .map((e) => e.verb)
        .join(', '),
    )
    continue
  }
  const initial = data('initial'),
    id = initial.status.selected
  assert.deepEqual(initial.prompts, prompts)
  assert.deepEqual(initial.allowed, allowed)
  const start = initial.starts.length
  const turns = () => prompts.map((_, i) => data('turn-' + i))
  function capture(i, turn) {
    const s = state(),
      count = starts().length - start
    record('turn-' + i, { ...turn, prompt: prompts[i], state: s, count, at: Date.now() })
    console.log(
      name,
      i,
      turn.session,
      turn.calls.map((c) => c.tool).join(','),
      'cumulative CLI:',
      count,
      turn.result,
    )
    assert.ok(turn.success)
  }
  if (action === 'run') {
    assert.deepEqual(state(), initial.state)
    assert.deepEqual(starts(), initial.starts)
    assert.ok(!existsSync(file(name + '-live.json')))
    record('live', { at: Date.now(), sha })
    await runTurns({
      title: 'CapyFlow session calls',
      oc,
      cwd,
      env,
      run,
      allowed,
      record,
      prompts,
      capture,
      edits: true,
    })
    record('end', { at: Date.now(), starts: starts(), state: state() })
  }
  const trace = turns(),
    end = data('end')
  const actual = starts()
  assert.deepEqual(actual.slice(0, end.starts.length), end.starts)
  assert.deepEqual(end.starts.slice(0, start), initial.starts)
  assert.deepEqual(end.state, trace.at(-1).state)
  assert.ok(trace[0].session && new Set(trace.map((t) => t.session)).size === 1)
  const measured = end.starts.slice(start)
  const live = data('live')
  assert.equal(live.sha, sha)
  assert.deepEqual(
    initial.starts.map((e) => e.verb),
    ['init', 'feature', 'workspace', 'draft', 'draft', 'confirm', 'status', 'doctor', 'hook'],
  )
  assert.equal(initial.status.root, cwd)
  assert.ok(initial.status.approvalCurrent && initial.status.checkpoint === 'tasks')
  assert.equal(initial.status.state.delivery.stop, 'development')
  assert.equal(initial.status.head, initial.status.state.base)
  const counts = trace.map((t, i) => t.count - (trace[i - 1]?.count ?? 0))
  console.log(name, id, trace[0].session, 'per-turn CLI:', counts.join(','), 'total:', measured.length)
  assert.deepEqual(counts, [1, 0, 0, 0, 0, 0, 1])
  assert.deepEqual(
    measured.map((e) => e.verb),
    ['status', 'status'],
  )
  assert.ok(measured.every((e) => e.at >= live.at && e.at <= end.at))
  for (const [i, t] of trace.entries()) {
    assert.equal(t.prompt, prompts[i])
    assert.ok(t.at >= (trace[i - 1]?.at ?? live.at) && t.at <= end.at)
    assert.equal(measured.filter((e) => e.at <= t.at).length, t.count, 'CLI start time disagrees with turn')
    assert.ok(t.success && t.result)
    if (!oc) assert.equal(t.denied, 0)
    const edits = t.calls.filter((c) => ['patch', 'edit', 'write'].includes(c.tool.toLowerCase()))
    const changed = [2, 3].includes(i) ? 'labels.mjs' : i === 4 ? 'action.mjs' : null
    assert.equal(edits.length, changed ? 1 : 0)
    if (oc) assert.deepEqual(t.files, changed ? [changed] : [])
    else if (changed) assert.equal(resolve(cwd, edits[0].path), path(changed))
    for (const c of t.calls) {
      assert.equal(c.status, 'completed')
      if (c.command) assert.ok(allowed.includes(c.command), c.command)
    }
    assert.equal(t.calls.filter((c) => c.command === cmd).length, counts[i])
    assert.equal(t.state.labels, source(i >= 2 ? 'Orders' : 'Old', i >= 3 ? 'No orders yet' : 'None'))
    assert.equal(t.state.button, actionText(i >= 4 ? 'View orders' : 'Go'))
    for (const k of ['selection', 'progress', 'index', 'head']) assert.equal(t.state[k], initial.state[k])
  }
  assert.ok(trace[0].calls.some((c) => c.tool.toLowerCase() === 'skill'))
  for (const part of [id, 'topic', cwd.replaceAll('\\', '/')])
    assert.ok(trace[0].result.replaceAll('\\', '/').includes(part), part)
  assert.match(trace[0].result, /\bdevelopment\b/i)
  assert.match(trace[0].result, /approval[^\n]*\bcurrent\b/i)
  assert.ok(trace.at(-1).result.includes(id))
  assert.match(trace.at(-1).result, /\btasks\b/i)
  assert.equal(git('remote'), '')
  if (action === 'run') continue
  if (action === 'finish') {
    assert.deepEqual(actual, end.starts)
    assert.deepEqual(state(), end.state)
    assert.ok(cf('doctor').healthy)
    const test = run(process.execPath, '--test', 'labels.test.mjs')
    cf('task', 'done', '1')
    cf(
      'verify',
      '--checks',
      JSON.stringify({ test: { status: 'passed', evidence: 'node --test labels.test.mjs passed' } }),
      '--accepted',
      'Order labels match',
    )
    const review = cf('review', 'start')
    for (const reviewer of ['spec', 'code']) {
      record(reviewer, {
        reviewer,
        snapshot: review.snapshot,
        summary: 'Synthetic snapshot invalidation fixture',
        findings: [],
      })
      cf('review', 'submit', '--file', file(`${name}-${reviewer}.json`))
    }
    const before = cf('status')
    write('action.mjs', actionText('External edit'))
    const after = cf('status')
    const refusal = spawnSync(process.execPath, [cli, 'complete', '--json'], options)
    assert.equal(refusal.status, 1)
    const blocked = JSON.parse(refusal.stdout)
    assert.deepEqual(cf('status'), after)
    record('external', { test, before, after, blocked, starts: starts(), state: state() })
  }
  const check = data('external')
  assert.deepEqual(check.starts, starts())
  assert.deepEqual(
    check.starts.slice(end.starts.length).map((e) => e.verb),
    ['doctor', 'task', 'verify', 'review', 'review', 'review', 'status', 'status', 'complete', 'status'],
  )
  assert.deepEqual(check.state, state())
  assert.equal(check.before.selected, id)
  assert.equal(check.before.checkpoint, 'complete')
  assert.ok(check.before.reviewCurrent && check.before.evidenceCurrent)
  assert.equal(check.after.checkpoint, 'verify')
  assert.ok(!check.after.reviewCurrent && !check.after.evidenceCurrent && !check.after.ready)
  assert.deepEqual(check.after.pendingReview, ['spec', 'code'])
  assert.deepEqual(check.before.state.review, check.after.state.review)
  assert.notEqual(check.before.snapshot, check.after.snapshot)
  assert.match(check.blocked.error, /missing current verification/i)
  console.log(
    name,
    'external edit:',
    check.before.checkpoint,
    '->',
    check.after.checkpoint,
    check.blocked.error,
  )
}
