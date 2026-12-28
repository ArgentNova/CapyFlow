// Compare two completed Windows runs. This reads the original, unannotated evidence only.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { checklist, localGroups } from './candidate-checklist.mjs'

const dirs = process.argv.slice(2)
assert.equal(dirs.length, 2, 'Pass one Node 24 and one Node 26 run directory')
const runs = dirs.map((dir) => {
  const read = (file) => readFileSync(join(dir, file), 'utf8')
  const summary = JSON.parse(read('summary.json'))
  const report = JSON.parse(read('vitest.json'))
  const archive = readFileSync(resolve(dir, '..', 'candidate.tgz'))
  assert.equal(createHash('sha256').update(archive).digest('hex'), summary.sha256)
  assert.equal(summary.platform, 'win32')
  assert.ok(summary.types && summary.pack && summary.tests && report.success, `Incomplete run: ${dir}`)
  assert.equal(summary.local.length, 12)
  assert.ok(
    summary.local.every(
      (group) => group.passed && group.checks.length && group.checks.every((c) => c.status === 'passed'),
    ),
  )
  const assertions = report.testResults.flatMap((s) => s.assertionResults)
  assert.equal(assertions.length, report.numTotalTests)
  assert.equal(report.numPassedTests, summary.passed)
  assert.equal(summary.passed, summary.total)
  assert.equal(summary.total, assertions.length)
  assert.ok(assertions.every((t) => t.status === 'passed'))
  assert.deepEqual(summary.local, localGroups(assertions, summary.pack))
  assert.equal(read('CHECKLIST.md'), checklist(summary))
  const { node, ...shared } = summary
  console.log(
    node,
    report.testResults.length,
    'files,',
    summary.total,
    'tests,',
    summary.local.length,
    'local groups',
  )
  return { major: node.split('.')[0], shared, titles: assertions.map((t) => t.title).sort() }
})
assert.deepEqual(runs.map((r) => r.major).sort(), ['v24', 'v26'])
assert.deepEqual(runs[0].titles, runs[1].titles)
assert.deepEqual(runs[0].shared, runs[1].shared)
console.log('Matched local evidence:', runs[0].shared.sha256)
