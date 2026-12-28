import { test, expect } from 'vitest'
import { checklist, localGroups } from './candidate-checklist.mjs'

test('candidate checklist: missing, ambiguous, skipped and failed evidence cannot pass', () => {
  const review = (results) => localGroups(results, true).find((g) => g.id === 'E2E-08')
  const tests = [
    'independent reports',
    'manual review requires',
    'review survives identical',
    'E2E-08:',
  ].map((title) => ({ title, status: 'passed' }))
  expect(review(tests).passed).toBe(true)
  expect(review(tests.slice(1)).passed).toBe(false)
  expect(review([...tests, tests[0]]).passed).toBe(false)
  for (const status of ['skipped', 'failed']) {
    const results = [{ ...tests[0], status }, ...tests.slice(1)]
    expect(review(results).passed).toBe(false)
  }
  const local = localGroups(tests, false)
  expect(local).toHaveLength(12)
  const report = checklist({ local })
  expect(report).toContain('E2E-08: passed')
  expect(report).toContain('E2E-01: failed')
  expect(report).toContain('failed: archive install/upgrade/removal')
})
