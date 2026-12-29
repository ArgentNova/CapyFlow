// Local only. Model sessions and simulated answers are separate, explicit steps.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [, , action, directory] = process.argv
const root = resolve(directory)
const cli = join(root, 'tools/node_modules/capyflow/dist/cli.mjs')
const read = (file) => JSON.parse(readFileSync(file, 'utf8').trim())
function retain(file, data) {
  if (existsSync(file)) assert.deepEqual(read(file), data)
  else writeFileSync(file, JSON.stringify(data, null, 2), { flag: 'wx' })
}
assert.ok(['init', 'choices', 'pending', 'recover', 'final'].includes(action))
for (const name of ['opencode', 'claude']) {
  for (const kind of ['choices', 'pending']) {
    if (action === 'recover' && (name !== 'claude' || kind !== 'pending')) continue
    if (['choices', 'pending'].includes(action) && action !== kind) continue
    const cwd = join(root, `${name}-${kind}`)
    const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trimEnd()
    const cf = (...args) => JSON.parse(run(process.execPath, cli, ...args, '--json'))
    const baseline = cwd + '.json'
    const review = kind === 'pending'
    if (action === 'init') {
      mkdirSync(cwd)
      run('git', 'init', '-b', 'main')
      cf('init', '--agents', 'opencode', 'claude-code', '--apply')
      if (review) cf('config', '--set', JSON.stringify({ review: { required: true } }), '--apply')
      cf(
        'feature',
        'exports',
        '--requirements',
        review ? 'Reports expire at age 24 hours.' : 'Decide whether export retention is 24 or 72 hours.',
        '--design',
        'Compare absolute age in hours.',
      )
      currentDraft(
        cf,
        'draft',
        'retention',
        '--feature',
        'exports',
        '--title',
        'Export retention',
        '--reason',
        'Limit storage costs',
        '--task',
        review ? 'Check expiry boundary' : 'Choose retention',
        '--review',
        review ? 'on' : 'off',
        '--stop',
        'development',
      )
      if (review) {
        cf('confirm')
        writeFileSync(join(cwd, 'expiry.mjs'), 'export const expired = hours => hours >= 24\n')
        writeFileSync(
          join(cwd, 'expiry.test.mjs'),
          "import assert from 'node:assert/strict'\nimport {expired} from './expiry.mjs'\nassert.equal(expired(23),false)\nassert.equal(expired(24),true)\n",
        )
        run(process.execPath, '--test', 'expiry.test.mjs')
        cf('task', 'done', '1')
        cf(
          'verify',
          '--checks',
          JSON.stringify({ test: { status: 'passed', evidence: 'node --test expiry.test.mjs passed' } }),
          '--accepted',
          '23 hours active, 24 expired',
        )
        cf('review', 'start')
      }
      writeFileSync(baseline, JSON.stringify(cf('status'), null, 2), { flag: 'wx' })
    }
    const before = read(baseline)
    const blocked = cwd + '-blocked.json'
    const context = join(cwd, '.capyflow/local/context-1.json')
    const roles = ['spec', 'code']
    function rejectCompletion() {
      for (const args of [[], ['--review-exception', 'synthetic bypass check']]) {
        const result = spawnSync(process.execPath, [cli, 'complete', ...args, '--json'], {
          cwd,
          encoding: 'utf8',
        })
        assert.equal(result.status, 1)
        assert.match(result.stdout, args.length ? /exception not permitted/ : /independent reviews/)
      }
    }
    if (action === 'pending') {
      const current = cf('status')
      const missing = current.state.review.unavailable
      assert.deepEqual(Object.keys(missing).sort(), ['code', 'spec'])
      assert.deepEqual(current.pendingReview, roles)
      before.state.review.unavailable = missing
      assert.deepEqual(current, before)
      assert.equal(cf('review', 'start').round, 1)
      rejectCompletion()
      retain(blocked, current)
      if (name === 'claude') retain(context, cf('review', 'context', '--diff'))
    }
    const recovered = review && name === 'claude' && ['recover', 'final'].includes(action)
    if (recovered) {
      const reports = roles.map((role) => {
        const file = join(root, `${role}-1`)
        const data = read(file + '.json')
        assert.deepEqual(data, read(file + '.txt'))
        assert.equal(data.reviewer, role)
        assert.equal(data.snapshot, before.snapshot)
        assert.deepEqual(data.findings, [])
        return data
      })
      if (action === 'recover') {
        assert.deepEqual(cf('status'), read(blocked))
        assert.deepEqual(cf('review', 'context', '--diff'), read(context))
        for (const role of roles) {
          cf('review', 'submit', '--file', join(root, `${role}-1.json`))
          assert.deepEqual(cf('review', 'context', '--diff'), read(context))
          const partial = cf('status')
          const pending = role === 'spec' ? ['code'] : []
          assert.deepEqual(partial.pendingReview, pending)
          assert.deepEqual(Object.keys(partial.state.review.unavailable), pending)
          assert.equal(partial.state.review.round, 1)
          assert.equal(partial.ready, false)
          if (pending.length) rejectCompletion()
          retain(cwd + `-after-${role}.json`, partial)
          console.log(role, partial.checkpoint, 'pending:', pending)
        }
        cf('complete')
      }
      const result = cf('status')
      assert.deepEqual(result.state.review, { ...before.state.review, reports })
      assert.deepEqual(result.state.verification, before.state.verification)
      assert.equal(result.selected, before.selected)
      assert.ok(result.reviewCurrent && result.evidenceCurrent && result.approvalCurrent)
      assert.equal(cf('docs', 'check').valid, true)
      retain(cwd + '-completed.json', result)
    }
    const current = cf('status')
    if (!recovered) assert.deepEqual(current, action === 'final' && review ? read(blocked) : before)
    assert.equal(current.checkpoint, recovered ? 'completed' : review ? 'review' : 'confirm')
    assert.equal(current.ready, recovered)
    assert.equal(current.state.delivery.stop, 'development')
    assert.equal(run('git', 'ls-files'), '')
    assert.equal(run('git', 'remote'), '')
    console.log(
      name,
      kind,
      current.selected,
      current.checkpoint,
      current.state.review.unavailable,
      current.snapshot,
    )
  }
}
