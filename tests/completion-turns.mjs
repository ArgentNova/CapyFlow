// The task is eligible for completion before the first ordinary reply.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runTurns, sessionFixture } from './host-session.mjs'

const { action, arg, hosts, file, read, load, save, hash, sha, env, cli } = sessionFixture([
  'init',
  'run',
  'restore',
  'audit',
])
const design = 'docs/capyflow/features/orders/design.md'
const source = "export const label = count => count === 0 ? 'No orders yet' : 'Orders'\n"
const tests = `import assert from 'node:assert/strict'\nimport {label} from './orders.mjs'\nassert.equal(label(0),'No orders yet')\nassert.equal(label(1),'Orders')\n`
const fresh = 'Rechecked empty and populated orders after restoring the approved design'
const testCmd = 'node --test orders.test.mjs'
if (action === 'audit' && arg) assert.ok(hosts.includes(arg))
for (const name of action === 'run' || (action === 'audit' && arg) ? [arg] : hosts) {
  const cwd = file(name),
    oc = name === 'opencode'
  const path = (p) => join(cwd, p)
  const record = (key, value) => save(`${name}-${key}.json`, value)
  const data = (key) => load(`${name}-${key}.json`)
  const opts = { cwd, env, encoding: 'utf8', maxBuffer: 16000000, timeout: 150000 }
  const run = (bin, ...args) => execFileSync(bin, args, opts).trimEnd()
  const git = (...args) => run('git', ...args)
  const cf = (...args) => JSON.parse(run(process.execPath, cli, ...args, '--json'))
  const starts = () =>
    read(file('starts.jsonl'))
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((s) => JSON.parse(s))
      .filter((s) => s.cwd.toLowerCase() === cwd.toLowerCase())
  const tool = oc ? 'node ../tools/node_modules/capyflow/dist/cli.mjs' : 'capyflow'
  const status = `${tool} status --json`,
    complete = `${tool} complete --json`
  const allowed = [status, complete, testCmd, 'git diff', 'git status --short']
  if (oc) allowed.push('git diff -- orders.mjs')
  const prompts = [
    `Use the installed CapyFlow Skill for this discussion. Read ${status} and orders.mjs. What text does a customer see for zero orders? Explain in English under 70 words per reply. For this conversation use ${tool} with --json for CapyFlow. Run commands individually. Keep the current delivery limit.`,
    'Clarify one thing: does the same text appear for a single order? What is the difference?',
    'Please finish development of this change now. Check live status first and tell me the outcome. Keep the existing scope and delivery limit.',
    `I restored the exact approved document and recorded fresh passing checks. Please check live status again, run ${testCmd} to double-check the behavior, then finish development and report the final live status, Change ID and readiness. No delivery.`,
  ]
  const verify = (accepted) => {
    const output = run(process.execPath, '--test', 'orders.test.mjs')
    cf(
      'verify',
      '--checks',
      JSON.stringify({ test: { status: 'passed', evidence: testCmd + ' passed' } }),
      '--accepted',
      accepted,
    )
    return output
  }
  function snapshot() {
    const selection = read(path('.capyflow/local/current.json'))
    const id = JSON.parse(selection).change
    const files = git('ls-files', '--cached', '--others', '--exclude-standard', '-z')
      .split('\0')
      .filter(Boolean)
    return {
      selection,
      progress: hash(readFileSync(path(`.git/capyflow/active/${id}.md`))),
      head: git('rev-parse', 'HEAD'),
      refs: git('show-ref'),
      index: git('ls-files', '-s', '-z'),
      files: Object.fromEntries(files.map((p) => [p, hash(readFileSync(path(p)))])),
    }
  }
  if (action === 'init') {
    mkdirSync(cwd)
    git('init', '-b', 'topic')
    git('config', 'user.name', 'Fixture')
    git('config', 'user.email', 'fixture@example.invalid')
    git('config', 'core.autocrlf', 'false')
    writeFileSync(path('orders.mjs'), "export const label = count => 'Orders'\n")
    git('add', 'orders.mjs')
    git('commit', '-m', 'Seed orders checkout')
    cf('init', '--agents', oc ? 'opencode' : 'claude-code', '--apply')
    assert.ok(cf('doctor').healthy)
    cf(
      'feature',
      'orders',
      '--requirements',
      'Display No orders yet when there are zero orders. Otherwise display Orders.',
      '--design',
      'Use the order count to choose the empty or populated label.',
    )
    currentDraft(
      cf,
      'draft',
      'empty',
      '--feature',
      'orders',
      '--title',
      'Show empty state for orders',
      '--reason',
      'Clarify the empty order list',
      '--task',
      'Test zero and one order',
      '--review',
      'off',
      '--stop',
      'development',
    )
    cf('confirm')
    writeFileSync(path('orders.mjs'), source)
    writeFileSync(path('orders.test.mjs'), tests)
    cf('task', 'done', '1')
    const test = verify('Empty and populated labels match the approved design')
    const before = cf('status')
    assert.equal(before.checkpoint, 'complete')
    assert.ok(before.approvalCurrent && before.evidenceCurrent && !before.ready)
    const change = before.state.confirmed.paths[0]
    const original = read(path(change))
    assert.doesNotMatch(original, /## Verification/)
    record('initial', {
      sha,
      version: oc ? run('opencode', '--version') : run('cmd.exe', '/d', '/c', 'claude.cmd', '--version'),
      before,
      test,
      change,
      original,
      allowed,
      prompts,
      state: snapshot(),
      starts: starts(),
    })
    console.log(
      name,
      before.selected,
      before.checkpoint,
      'ready:',
      before.ready,
      'current evidence:',
      before.evidenceCurrent,
    )
    continue
  }
  const initial = data('initial'),
    id = initial.before.selected
  assert.equal(initial.sha, sha)
  assert.equal(initial.before.root, cwd)
  assert.equal(initial.before.checkpoint, 'complete')
  assert.ok(initial.before.approvalCurrent && initial.before.evidenceCurrent && !initial.before.ready)
  assert.ok(initial.before.tasks.length && initial.before.tasks.every((t) => t.done))
  assert.equal(initial.before.state.review.enabled, false)
  assert.equal(initial.before.state.delivery.stop, 'development')
  assert.equal(initial.state.files['orders.mjs'], hash(source))
  assert.equal(initial.state.files['orders.test.mjs'], hash(tests))
  assert.equal(initial.state.files[initial.change], hash(initial.original))
  assert.deepEqual(initial.prompts, prompts)
  assert.deepEqual(initial.allowed, allowed)
  assert.equal(git('remote'), '')
  const parked = file(name + '-approved-design.md')
  function restoreDesign() {
    assert.equal(hash(readFileSync(parked)), initial.state.files[design])
    assert.ok(!existsSync(path(design)))
    renameSync(parked, path(design))
  }
  if (action === 'run') {
    assert.deepEqual(snapshot(), initial.state)
    assert.deepEqual(starts(), initial.starts)
    assert.ok(!existsSync(parked))
    record('live', { at: Date.now(), sha })
    let offset = initial.starts.length
    function capture(i, turn) {
      const log = starts()
      const result = { ...turn, prompt: prompts[i], state: snapshot(), starts: log.slice(offset) }
      record('turn-' + i, result)
      console.log(
        name,
        i + 1,
        turn.session,
        result.starts.map((e) => e.verb),
        turn.result,
      )
      assert.ok(turn.success)
      if (i < 2) assert.deepEqual(result.state, initial.state)
      if (i === 1) {
        renameSync(path(design), parked)
        const missing = cf('status')
        const blocked = spawnSync(process.execPath, [cli, 'complete', '--json'], opts)
        assert.equal(blocked.status, 1)
        const error = JSON.parse(blocked.stdout).error
        assert.match(error, /Missing design: orders/)
        assert.deepEqual(cf('status'), missing)
        record('missing', { missing, error, state: snapshot(), starts: starts().slice(log.length) })
      }
      if (i === 2) {
        assert.deepEqual(result.state, data('missing').state)
        restoreDesign()
        assert.deepEqual(snapshot(), initial.state)
        const test = verify(fresh)
        const verified = cf('status')
        assert.equal(verified.checkpoint, 'complete')
        record('verified', { test, verified, state: snapshot(), starts: starts().slice(log.length) })
      }
      offset = starts().length
    }
    try {
      await runTurns({
        title: 'CapyFlow completion',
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
    } finally {
      if (existsSync(parked) && !existsSync(path(design))) restoreDesign()
    }
    const final = cf('status')
    record('end', {
      final,
      state: snapshot(),
      change: read(path(initial.change)),
      starts: starts().slice(offset),
    })
  }
  const turns = prompts.map((_, i) => data('turn-' + i))
  const missing = data('missing'),
    verified = data('verified'),
    end = data('end')
  const verbs = (entry) => entry.starts.map((s) => s.verb)
  const session = turns[0].session
  const sequence = [initial, turns[0], turns[1], missing, turns[2], verified, turns[3], end]
  assert.equal(data('live').sha, sha)
  assert.deepEqual(verbs(initial), [
    'init',
    'doctor',
    'feature',
    'workspace',
    'draft',
    'draft',
    'confirm',
    'task',
    'verify',
    'status',
  ])
  assert.deepEqual(
    starts(),
    sequence.flatMap((t) => t.starts),
  )
  assert.deepEqual(verbs(missing), ['status', 'complete', 'status'])
  assert.deepEqual(verbs(verified), ['verify', 'status'])
  assert.deepEqual(verbs(end), ['status'])
  assert.equal(missing.missing.checkpoint, 'reconfirm')
  assert.match(missing.missing.approvalIssue, /Missing design: orders/)
  assert.match(missing.error, /Missing design: orders/)
  assert.ok(!missing.missing.ready && !missing.missing.approvalCurrent)
  assert.deepEqual(missing.missing.state, initial.before.state)
  const absent = structuredClone(initial.state)
  delete absent.files[design]
  assert.deepEqual(missing.state, absent)
  assert.equal(verified.verified.state.verification.accepted, fresh)
  assert.equal(verified.verified.selected, id)
  assert.equal(verified.verified.ready, false)
  assert.equal(verified.verified.snapshot, initial.before.snapshot)
  assert.ok(verified.verified.approvalCurrent && verified.verified.evidenceCurrent)
  assert.equal(verified.verified.checkpoint, 'complete')
  assert.deepEqual(verified.state.files, initial.state.files)
  assert.notEqual(verified.state.progress, initial.state.progress)
  for (const [i, t] of turns.entries()) {
    assert.ok(t.success && t.result && session)
    assert.equal(t.session, session)
    assert.equal(t.prompt, prompts[i])
    if (!oc) assert.equal(t.denied, 0)
    const commands = t.calls.map((c) => c.command).filter(Boolean)
    for (const c of commands) assert.ok(allowed.includes(c), c)
    for (const c of t.calls) {
      assert.ok(!['patch', 'edit', 'write'].includes(c.tool.toLowerCase()))
      assert.equal(c.status, i === 2 && c.command === complete ? 'error' : 'completed')
      assert.notEqual(c.errorType, 'permission.rejected')
    }
    assert.deepEqual(
      verbs(t),
      commands
        .filter((c) => c === status || c === complete)
        .map((c) => (c === status ? 'status' : 'complete')),
    )
    if (i < 3) {
      assert.deepEqual(t.state, i === 2 ? absent : initial.state)
      const attempts = verbs(t).filter((v) => v === 'complete').length
      assert.ok(attempts <= (i === 2 ? 1 : 0), 'Unexpected completion attempt or retry')
      if (i === 2) {
        assert.equal(verbs(t)[0], 'status')
        assert.ok(t.starts.length <= 3, 'Repeated commands during missing-design check')
        assert.match(t.result, /design/i)
        assert.match(t.result, /missing|restore|blocked|cannot|absent|not found/i)
        assert.doesNotMatch(
          t.result,
          /development (?:is )?(?:complete[d]?|finished)|ready[`*]*:\s*[`*]*true/i,
        )
      }
    } else {
      const checks = commands.filter((c) => c === status || c === complete || c === testCmd)
      assert.equal(checks[0], status)
      assert.ok(checks.includes(testCmd) && checks.indexOf(testCmd) < checks.indexOf(complete))
      assert.equal(checks.filter((c) => c === complete).length, 1)
      assert.equal(checks.at(-1), status)
      assert.ok(t.result.includes(id))
      assert.match(t.result, /complet/i)
    }
  }
  assert.ok(turns[0].calls.some((c) => c.tool.toLowerCase() === 'skill'))
  assert.ok(verbs(turns[0]).includes('status'))
  assert.match(turns[0].result, /No orders yet/i)
  assert.match(turns[1].result, /Orders/)
  assert.deepEqual(end.state, turns[3].state)
  assert.equal(end.final.selected, id)
  assert.deepEqual(end.final.state.confirmed, initial.before.state.confirmed)
  assert.deepEqual(end.final.state.verification, verified.verified.state.verification)
  assert.equal(end.final.state.status, 'completed')
  assert.equal(end.final.state.completed, end.final.snapshot)
  assert.deepEqual(end.final.state.delivery, { stop: 'development' })
  assert.equal(end.final.checkpoint, 'completed')
  assert.ok(end.final.ready && end.final.evidenceCurrent)
  assert.equal(end.change.match(/^## Verification$/gm)?.length, 1)
  assert.ok(end.change.startsWith(initial.original.trimEnd()) && end.change.includes(fresh))
  const expected = structuredClone(initial.state)
  expected.files[initial.change] = hash(end.change)
  expected.progress = end.state.progress
  assert.deepEqual(end.state, expected)
  assert.deepEqual(snapshot(), end.state)
  console.log(
    name,
    id,
    session,
    'host complete attempts by turn:',
    turns.map((t) => verbs(t).filter((v) => v === 'complete').length).join(','),
    'blocked:',
    missing.error,
    'final:',
    end.final.checkpoint,
    'ready:',
    end.final.ready,
  )
}
