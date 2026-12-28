// Run from the source checkout against a frozen local installation. Never start a model.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { checklist, localGroups } from './candidate-checklist.mjs'

const root = resolve(process.argv[2])
const archive = join(root, 'candidate.tgz')
const installed = join(root, 'tools/node_modules/capyflow')
const cli = join(installed, 'dist/cli.mjs')
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const sha256 = hash(archive)
assert.equal(sha256, process.argv[3], 'Pass the expected archive SHA-256 after the fixture directory')
const tar = (...args) => execFileSync('tar', args)
const files = tar('-tf', archive).toString().trim().split(/\r?\n/)
for (const path of files) {
  assert.match(path, /^package\//)
  const file = path.slice(8)
  const expected = tar('-xOf', archive, path)
  assert.ok(expected.equals(readFileSync(join(installed, file))), `Installed file changed: ${file}`)
  assert.ok(expected.equals(readFileSync(file)), `Checkout differs from archive: ${file}`)
}
const dir = mkdtempSync(join(root, `run-${process.version}-`))
console.log('Evidence:', dir)
const env = {
  ...process.env,
  CAPYFLOW_TEST_CLI: cli,
  GIT_ALLOW_PROTOCOL: 'file',
  npm_config_offline: 'true',
}
function run(name, ...args) {
  const result = spawnSync(process.execPath, args, { env, encoding: 'utf8', maxBuffer: 10_000_000 })
  const log = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join('\n')
  writeFileSync(join(dir, name + '.log'), log)
  if (result.status !== 0) console.error(name, log.slice(-1800))
  return result.status === 0
}
const report = join(dir, 'vitest.json')
const types = run('types', 'node_modules/typescript/bin/tsc', '--noEmit')
const tests = run(
  'tests',
  'node_modules/vitest/vitest.mjs',
  'run',
  '--testTimeout=90000',
  '--reporter=json',
  `--outputFile=${report}`,
)
const pack = run('install', 'tests/package-smoke.mjs', archive)
const results = JSON.parse(readFileSync(report, 'utf8'))
const assertions = results.testResults.flatMap((s) => s.assertionResults)
const local = localGroups(assertions, pack)
for (const { id, passed, checks } of local)
  console.log(id, passed ? 'local assertions passed' : checks.filter((t) => t.status !== 'passed'))
assert.equal(hash(archive), sha256)
const summary = {
  version: JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')).version,
  git: execFileSync('git', ['--version'], { encoding: 'utf8' }).trim(),
  sha256,
  cli: hash(cli),
  files: files.length,
  node: process.version,
  platform: process.platform,
  types,
  tests,
  pack,
  passed: results.numPassedTests,
  total: results.numTotalTests,
  local,
  excluded: ['live model calls', 'GitHub', 'release certification'],
}
writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
writeFileSync(join(dir, 'CHECKLIST.md'), checklist(summary))
console.log(process.version, `${summary.passed}/${summary.total} tests`, { types, pack, sha256 })
if (
  !types ||
  !pack ||
  !tests ||
  assertions.some((t) => t.status !== 'passed') ||
  !local.every((x) => x.passed) ||
  summary.passed !== summary.total
)
  process.exitCode = 1
