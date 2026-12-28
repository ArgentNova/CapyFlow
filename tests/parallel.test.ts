import { expect, test } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fixture } from './support.js'
import { Repo, run } from '../src/git.js'
import { cross, crossResult } from '../src/delivery.js'

test('clean candidate breaks on target API change; parallel edits and maintenance ref invalidate the report', () => {
  const root = fixture(false, false).root
  const temp = fs.mkdtempSync(path.join(root, 'scenario '))
  const result = JSON.parse(run(root, process.execPath, [path.resolve('tests/parallel-fixture.mjs'), temp]))
  const r = new Repo(result.cwd),
    scope = cross(r, 'main')
  expect(scope.snapshot).toBe(result.snapshot)
  expect(scope.targetDiff).toContain('policy.mjs')
  expect(scope.sourceDiff).toContain('worker.mjs')
  const report = { reviewer: 'cross', snapshot: scope.snapshot, summary: 'fixture only', findings: [] }
  fs.appendFileSync(path.join(scope.others[0].root, 'warehouse.mjs'), '// changed\n')
  expect(() => crossResult(r, 'main', undefined, report)).toThrow(/Stale/)
  const before = cross(r, 'main')
  r.git('branch', '-f', 'release/1', 'main')
  expect(cross(r, 'main').snapshot).not.toBe(before.snapshot)
})
