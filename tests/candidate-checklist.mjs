// Each prefix must identify exactly one assertion. A skipped or missing test fails its group.
const cases = [
  ['interactive setup:', 'English and Chinese', 'CLI contract'],
  ['E2E-02/05/11:', 'setup preserves existing'],
  ['E2E-03:', 'CLI saves a draft', 'explicit exception', 'missing design blocks', 'per-change opt-out'],
  ['compaction and initial', 'command discovery', 'E2E-04:'],
  ['verification invalidates', 'E2E-05:', 'snapshots track'],
  ['E2E-06:', 'three checkouts', 'local locks', 'workspace lock rejects'],
  [
    'round two survives',
    'missing selection',
    'review context covers',
    'paused handoff rejects',
    'unavailable mandatory reviewers',
    'two paused candidates',
    'interactive resume:',
    'completed offline change',
  ],
  ['independent reports', 'manual review requires', 'review survives identical', 'E2E-08:'],
  ['E2E-09:', 'clean candidate', 'manual push is recognized', 'GitHub fixture:'],
  [
    'scoped commit preserves',
    'interim scoped commit',
    'GitHub fixture:',
    'pre-commit validates',
    'rejected push preserves',
    'E2E-05:',
  ],
  [
    'same change spans',
    'links survive',
    'rollback links',
    'files: body preservation',
    'E2E-02/05/11:',
    'CSV and Excel',
    'rollback restores synchronous',
  ],
  [
    'agent switch preserves',
    'configuration validates',
    'three checkouts',
    'E2E-12:',
    'repeat setup and linked',
  ],
]

export function localGroups(assertions, pack) {
  return cases.map((prefixes, i) => {
    const id = `E2E-${String(i + 1).padStart(2, '0')}`
    const checks = prefixes.map((prefix) => {
      const matches = assertions.filter((t) => t.title.startsWith(prefix))
      return matches.length === 1
        ? { name: matches[0].title, status: matches[0].status }
        : { name: prefix, status: 'missing or ambiguous' }
    })
    if (id === 'E2E-01' || id === 'E2E-12')
      checks.push({ name: 'archive install/upgrade/removal', status: pack ? 'passed' : 'failed' })
    return { id, passed: checks.every((t) => t.status === 'passed'), checks }
  })
}

export function checklist(summary) {
  const lines = [
    `# CapyFlow ${summary.version} local checks`,
    '',
    `Archive SHA-256: \`${summary.sha256}\`  `,
    `CLI SHA-256: \`${summary.cli}\`  `,
    `Environment: ${summary.platform}, Node ${summary.node}, ${summary.git}  `,
    `Local tests: ${summary.passed}/${summary.total}; types: ${summary.types}; package: ${summary.pack}.`,
    '',
    'GitHub responses and reviewer reports are fixtures.',
  ]
  for (const group of summary.local) {
    lines.push('', `## ${group.id}: ${group.passed ? 'passed' : 'failed'}`, '')
    for (const check of group.checks) lines.push(`- ${check.status}: ${check.name}`)
  }
  return lines.join('\n') + '\n'
}
