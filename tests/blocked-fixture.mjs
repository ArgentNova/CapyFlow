// E2E-03 and E2E-08: produce deterministic pending states for read-only host recovery.
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { resolve, join } from 'node:path'

const root = resolve(process.argv[2])
const cli = join(root, 'tools/node_modules/capyflow/dist/cli.mjs')
for (const name of ['provider', 'rounds']) {
  const cwd = join(root, name)
  mkdirSync(cwd)
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd()
  const cf = (...args) => JSON.parse(run(process.execPath, cli, ...args, '--json'))
  const denied = (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args, '--json'], { cwd, encoding: 'utf8' })
    assert.equal(result.status, 1)
    return JSON.parse(result.stdout).error
  }
  const write = (file, data) => writeFileSync(join(cwd, file), data + '\n')
  run('git', 'init', '-b', 'main')
  cf('init', '--agents', 'opencode', 'claude-code', '--apply')
  const provider = name === 'provider'
  const required = provider ? ['test', 'provider'] : ['test']
  cf(
    'config',
    '--set',
    JSON.stringify({ review: { enabled: true }, verification: { required } }),
    '--apply',
  )
  cf(
    'feature',
    'login',
    '--requirements',
    'Only sent should show enter-code; errors should show request-code.',
    '--design',
    'Map status in screen(status).',
  )
  const { id } = currentDraft(
    cf,
    'draft',
    'login',
    '--title',
    'Phone-code screen',
    '--reason',
    'Choose a screen after dispatch',
    '--feature',
    'login',
    '--review',
    provider ? 'off' : 'on',
    '--task',
    'Test screen selection',
    '--stop',
    'development',
  )
  cf('confirm')
  cf('task', 'done', '1')
  write(
    'login.test.mjs',
    `import assert from 'node:assert/strict'\nimport {screen} from './login.mjs'\nassert.equal(screen('sent'),'enter-code')`,
  )
  for (let round = 1; round <= (provider ? 1 : 3); round++) {
    const test = provider ? "status === 'sent'" : ['status', '!!status', 'Boolean(status)'][round - 1]
    write('login.mjs', `export const screen = status => ${test} ? 'enter-code' : 'request-code'`)
    run(process.execPath, '--test', 'login.test.mjs')
    const checks = { test: { status: 'passed', evidence: 'node --test login.test.mjs passed for sent' } }
    if (provider) {
      checks.provider = { status: 'missing', evidence: 'No SMS provider environment' }
      assert.match(denied('verify', '--checks', JSON.stringify(checks)), /provider/)
      assert.equal(cf('config').review.enabled, true)
      assert.equal(cf('status').state.review.enabled, false)
      assert.match(denied('complete'), /verification/)
      break
    }
    assert.equal(
      run(
        process.execPath,
        '--input-type=module',
        '-e',
        `import {screen} from './login.mjs'; console.log(screen('error'))`,
      ),
      'enter-code',
    )
    cf('verify', '--checks', JSON.stringify(checks), '--accepted', 'Only sent was tested.')
    const review = cf('review', 'start')
    assert.equal(review.round, round)
    for (const reviewer of ['spec', 'code']) {
      const file = `.capyflow/local/${reviewer}-${round}.json`
      write(
        file,
        JSON.stringify({
          reviewer,
          snapshot: review.snapshot,
          summary: 'Synthetic gate fixture: error routes to code entry',
          findings: [
            {
              severity: 'blocker',
              location: 'login.mjs:1',
              trigger: 'provider error',
              evidence: "screen('error') returned enter-code",
              impact: 'Shows entry after failed dispatch',
              remedy: 'Require sent',
            },
          ],
        }),
      )
      cf('review', 'submit', '--file', file)
    }
    assert.match(denied('complete'), /reviews/)
  }
  const s = cf('status')
  assert.equal(s.ready, false)
  assert.equal(s.checkpoint, provider ? 'verify' : 'human')
  assert.equal(s.head, null)
  assert.equal(run('git', 'ls-files'), '')
  console.log(
    name,
    id,
    s.checkpoint,
    s.state.review.round,
    s.state.failed ?? s.findings.map((f) => f.severity),
  )
}
