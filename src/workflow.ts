import fs from 'node:fs'
import { z } from 'zod'
import {
  atomic,
  changeId,
  digest,
  ensure,
  front,
  line,
  locked,
  markdown,
  newId,
  optional,
  read,
  resolveId,
  slug,
} from './files.js'
import { Repo } from './git.js'
import { settings } from './config.js'
import { checked, docs, intent } from './knowledge.js'

const evidence = z.object({ snapshot: line, checks: z.record(z.string(), line), accepted: line })
export const report = z.strictObject({
  reviewer: z.enum(['spec', 'code', 'cross']),
  snapshot: line,
  summary: line,
  findings: z.array(
    z.strictObject({
      severity: z.enum(['blocker', 'warning', 'suggestion']),
      location: line,
      trigger: line,
      evidence: line,
      impact: line,
      remedy: line,
    }),
  ),
})
export const stop = z.enum(['unset', 'development', 'commit', 'push', 'pr'])
const schema = z.strictObject({
  version: z.literal(1),
  id: changeId,
  title: line,
  slug,
  features: z.array(slug).min(1),
  reason: line,
  related: z.array(changeId),
  reverts: z.array(changeId).default([]),
  status: z.enum(['draft', 'developing', 'verifying', 'completed', 'cancelled']),
  paused: z.boolean(),
  root: line,
  branch: line.nullable(),
  base: line.nullable(),
  confirmed: z.object({ requirements: line, design: line, paths: z.array(line) }).optional(),
  review: z.object({
    enabled: z.boolean(),
    round: z.number().int().min(0),
    manual: z
      .array(z.object({ round: z.number().int().positive(), snapshot: line, reason: line }))
      .optional(),
    snapshot: line.optional(),
    reports: z.array(report),
    prior: z.array(report).default([]),
    unavailable: z.partialRecord(z.enum(['spec', 'code']), line).default({}),
  }),
  verification: evidence.optional(),
  failed: z.record(z.string(), line).optional(),
  exception: z.object({ snapshot: line, reason: line }).optional(),
  completed: line.optional(),
  delivery: z.object({ stop, commit: line.optional(), push: line.optional(), pr: line.optional() }),
  cross: report.optional(),
})
export type State = z.infer<typeof schema>
type Task = { done: boolean; title: string }
const selection = (r: Repo) => r.local('current.json')
const file = (r: Repo, id: string) => r.shared(`active/${changeId.parse(id)}.md`)
function savedId(r: Repo) {
  const text = optional(selection(r))
  return text === undefined ? undefined : changeId.parse(JSON.parse(text).change)
}
function ids(r: Repo) {
  const dir = r.shared('active')
  return fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.md'))
        .map((f) => changeId.parse(f.slice(0, -3)))
    : []
}
function readChange(r: Repo, id: string) {
  const raw = read(file(r, id)),
    { data, body } = front(raw),
    state = schema.parse(data)
  ensure(state.id === id, 'State ID mismatch')
  const tasks: Task[] = []
  for (const row of body.split(/\r?\n/)) {
    if (!row.trim() || row === '## Tasks') continue
    const m = /^- \[([ x])\] (.+)$/.exec(row)
    ensure(m, 'Invalid task list')
    tasks.push({ done: m[1] === 'x', title: m[2] })
  }
  return { raw, state, tasks }
}
function matchesCheckout(r: Repo, s: Pick<State, 'root' | 'branch'>) {
  return r.root === s.root && r.branch === s.branch
}
function currentChange(r: Repo) {
  const id = savedId(r)
  if (!id || !fs.existsSync(file(r, id))) return
  const change = readChange(r, id)
  return matchesCheckout(r, change.state) ? change : undefined
}
export function selected(r: Repo) {
  return currentChange(r)?.state.id
}
export function load(r: Repo, query?: string) {
  if (query) return readChange(r, resolveId(query, ids(r)))
  const change = currentChange(r)
  ensure(change, 'No selection in this checkout. Use list, then resume <id>.')
  return change
}
export function list(r: Repo) {
  return ids(r).map((id) => {
    const { state: s, tasks } = readChange(r, id)
    return {
      id,
      title: s.title,
      status: s.status,
      paused: s.paused,
      root: s.root,
      branch: s.branch,
      features: s.features,
      next: tasks.find((t) => !t.done)?.title,
    }
  })
}
export function candidates(r: Repo, all = list(r)) {
  return all.filter((c) => matchesCheckout(r, c) && c.status !== 'cancelled')
}
function save(r: Repo, s: State, tasks: Task[], raw?: string) {
  const rows = tasks.map((t) => `- [${t.done ? 'x' : ' '}] ${line.parse(t.title)}`)
  const text = markdown(schema.parse(s), '\n## Tasks\n\n' + rows.join('\n') + '\n')
  checkWrite(r, s)
  atomic(file(r, s.id), text, raw)
  return text
}
function removeCreated(p: string, expected: string) {
  locked(p, () => {
    ensure(optional(p) === expected, `Concurrent update: ${p}`)
    fs.unlinkSync(p)
  })
}
// Called under the workspace lock. Undo only our own writes in the shared Git
// directory if checkout or selection changed before current.json was replaced.
function saveAndSelect(r: Repo, s: State, tasks: Task[], raw?: string, plan?: z.infer<typeof setupRecord>) {
  const p = selection(r)
  const previous = optional(p)
  const setup = plan && JSON.stringify(plan, null, 2) + '\n'
  if (setup) {
    checkWrite(r, s)
    atomic(setupFile(r, s.id), setup, undefined)
  }
  let written: string | undefined
  try {
    written = save(r, s, tasks, raw)
    checkWrite(r, s)
    atomic(selection(r), JSON.stringify({ change: s.id }) + '\n', previous)
  } catch (error) {
    if (written !== undefined) {
      if (raw === undefined) removeCreated(file(r, s.id), written)
      else atomic(file(r, s.id), raw, written)
    }
    if (setup) removeCreated(setupFile(r, s.id), setup)
    throw error
  }
}
export function available(r: Repo, id?: string) {
  // Interrupted writers can leave a stale or missing selection. The claim
  // belongs to the directory, including work on its other branches.
  const active = list(r).find(
    (c) => c.root === r.root && c.id !== id && !c.paused && !['completed', 'cancelled'].includes(c.status),
  )
  ensure(!active, `Pause current work or use a worktree: ${active?.id} (${active?.branch})`)
}
// Keep the v1 progress file readable by older CLIs sharing this Git directory.
// The original setup is historical: later commits and `limit` do not rewrite it.
export const setupRecord = z.strictObject({
  mode: z.enum(['initial', 'current', 'branch', 'worktree', 'reuse']),
  baseBranch: line.nullable(),
  baseCommit: line.nullable(),
  branch: line,
  root: line,
  head: line.nullable(),
  review: z.enum(['on', 'off']),
  stop: stop.exclude(['unset']),
  targetBranch: line.optional(),
})
function setupFile(r: Repo, id: string) {
  return r.shared(`workspaces/${changeId.parse(id)}.json`)
}
export function originalSetup(r: Repo, id: string) {
  const text = optional(setupFile(r, id))
  return text === undefined ? null : setupRecord.parse(JSON.parse(text))
}
export function draft(
  r: Repo,
  name: string,
  title: string,
  options: {
    feature: string[]
    reason: string
    related?: string[]
    reverts?: string[]
    review?: string
    stop?: string
    task?: string[]
  },
  plan?: z.infer<typeof setupRecord>,
) {
  return locked(r.local('workspace'), () => {
    available(r)
    const cfg = settings(r),
      known = checked(r),
      id = newId('CF', [...known.ids, ...ids(r)])
    const review = z.enum(['on', 'off']).optional().parse(options.review)
    ensure(review || cfg.review.enabled !== undefined || cfg.review.required, 'Choose --review on|off')
    if (plan) {
      const now = new Repo(r.root)
      ensure(
        now.root === plan.root && now.branch === plan.branch && now.head === plan.head,
        'Workspace changed; preview again',
      )
      ensure(!cfg.git.protectedBranches.includes(plan.branch), 'Protected development branch')
      ensure(
        plan.review === review &&
          plan.stop === options.stop &&
          (review === 'on' || !(cfg.review.required || cfg.git.requireReview.includes(plan.branch))),
        'Review or delivery settings changed; preview again',
      )
      if (plan.baseBranch)
        ensure(now.rev(plan.baseBranch) === plan.baseCommit, 'Baseline changed; preview again')
    }
    const s = schema.parse({
      version: 1,
      id,
      title,
      slug: name,
      features: options.feature,
      reason: options.reason,
      related: options.related ?? [],
      reverts: options.reverts ?? [],
      status: 'draft',
      paused: false,
      root: r.root,
      branch: r.branch,
      base: r.head,
      review: {
        enabled: cfg.review.required || (review ? review === 'on' : cfg.review.enabled),
        round: 0,
        reports: [],
      },
      delivery: { stop: options.stop ?? 'unset' },
    })
    const tasks = (options.task ?? []).map((title) => ({ title, done: false }))
    saveAndSelect(r, s, tasks, undefined, plan)
    return s
  })
}
export function workspace(r: Repo, s: State) {
  ensure(matchesCheckout(r, s), `Workspace mismatch: ${s.root} (${s.branch})`)
  if (s.base)
    ensure(
      r.head && r.tryGit('merge-base', '--is-ancestor', s.base, 'HEAD') !== undefined,
      'Baseline changed. Review history before continuing.',
    )
}
// The workspace lock serializes CapyFlow writers, but Git can switch branches
// during a prompt, an external check, or snapshot calculation.
function checkWrite(r: Repo, s: State) {
  const now = new Repo(r.root)
  workspace(now, s)
  ensure(
    now.root === r.root && now.common === r.common && now.branch === r.branch && now.head === r.head,
    'Checkout changed; retry',
  )
}
export function lifecycle(r: Repo, action: string, id?: string) {
  return locked(r.local('workspace'), () => {
    const { raw, state: s, tasks } = load(r, id)
    checkWrite(r, s)
    if (action === 'cancel') {
      ensure(s.status !== 'completed', 'Reopen completed work first')
      s.status = 'cancelled'
      s.paused = false
    } else if (action === 'pause') {
      ensure(!['completed', 'cancelled'].includes(s.status), 'Inactive change')
      s.paused = true
    } else {
      available(r, s.id)
      if (action === 'reopen') {
        ensure(['completed', 'cancelled', 'verifying'].includes(s.status), 'Cannot reopen this phase')
        s.status = s.confirmed ? 'developing' : 'draft'
        s.completed = undefined
        s.verification = undefined
        s.exception = undefined
      } else ensure(s.status !== 'cancelled', 'Use reopen')
      s.paused = false
    }
    if (!s.paused && s.status !== 'cancelled') saveAndSelect(r, s, tasks, raw)
    else save(r, s, tasks, raw)
    return s
  })
}
export function edit(r: Repo, fn: (s: State, tasks: Task[]) => void, allowComplete = false) {
  return locked(r.local('workspace'), () => {
    const { raw, state: s, tasks } = load(r)
    checkWrite(r, s)
    ensure(
      !s.paused && s.status !== 'cancelled' && (allowComplete || s.status !== 'completed'),
      'Resume or reopen first',
    )
    fn(s, tasks)
    save(r, s, tasks, raw)
    return s
  })
}
function record(r: Repo, s: State, note: string) {
  const p = r.file(s.confirmed!.paths[0]),
    prev = read(p)
  ensure(front(prev).data.id === s.id, 'Change record mismatch')
  checkWrite(r, s)
  atomic(p, prev.trimEnd() + '\n\n' + note + '\n', prev)
}
export function confirm(r: Repo, revision?: string, features?: string[]) {
  return edit(r, (s) => {
    const { entries, ids } = checked(r)
    if (features) s.features = z.array(slug).min(1).parse(features)
    for (const ref of [...s.features, ...s.related, ...s.reverts])
      ensure(ids.includes(ref), `Missing ${ref}`)
    if (s.status === 'draft') {
      const path = `${docs}/changes/${s.id.slice(3, 7)}/${s.id.slice(7, 9)}/${s.id}-${s.slug}.md`
      const text = markdown(
        { id: s.id, title: s.title, features: s.features, related_changes: s.related, reverts: s.reverts },
        `# ${s.title}\n\n${s.reason}\n`,
      )
      // A previous confirm may have created the document but failed to save
      // progress. Only reuse the exact generated record, never replace edits.
      const existing = entries.find((e) => e.id === s.id)
      if (existing) {
        ensure(existing.path === path && existing.text.replaceAll('\r\n', '\n') === text, 'Duplicate change')
      } else {
        checkWrite(r, s)
        atomic(r.file(path), text, undefined)
      }
    } else {
      ensure(revision, 'Provide --revision with confirmed rationale')
      line.parse(revision)
      if (features) {
        const change = entries.find((e) => e.id === s.id && e.kind === 'change')
        ensure(change, 'Missing change')
        const { data, body } = front(change.text)
        checkWrite(r, s)
        atomic(r.file(change.path), markdown({ ...data, features }, body), change.text)
      }
      const current = intent(checked(r).entries, s.id, s.features)
      s.confirmed = current
      record(r, s, `## Revision\n\n${line.parse(revision)}`)
    }
    s.confirmed = intent(checked(r).entries, s.id, s.features)
    s.status = 'developing'
    s.verification = undefined
    s.failed = undefined
  })
}
export function snapshot(r: Repo, s: State, ref = 'WORK') {
  const cfg = settings(r)
  return digest({
    tree: r.snapshot(ref),
    base: s.base,
    id: s.id,
    scope: s.confirmed,
    review: cfg.review,
    checks: cfg.verification,
  })
}
function current(r: Repo, s: State) {
  ensure(s.confirmed && s.status !== 'draft', 'Confirm requirements and design first')
  ensure(
    digest(intent(checked(r).entries, s.id, s.features, s.confirmed)) === digest(s.confirmed),
    'Requirements or design changed; confirm --revision',
  )
  return snapshot(r, s)
}
export function verify(r: Repo, checks: Record<string, string>, accepted: string) {
  return edit(r, (s, tasks) => {
    const key = current(r, s)
    ensure(tasks.length && tasks.every((t) => t.done), 'Pending or missing tasks')
    ensure(Object.keys(checks).length, 'Verification evidence required')
    for (const name of settings(r).verification.required ?? [])
      ensure(Object.hasOwn(checks, name), `Missing verification: ${name}`)
    s.verification = evidence.parse({ snapshot: key, checks, accepted })
    s.failed = undefined
    s.status = 'verifying'
  })
}
export function verificationResult(r: Repo, results: unknown, accepted?: string) {
  const checks = z
    .record(line, z.strictObject({ status: z.enum(['passed', 'failed', 'missing']), evidence: line }))
    .parse(results)
  const pending = Object.entries(checks)
    .filter(([, v]) => v.status !== 'passed')
    .map(([name, v]) => [name, v.evidence])
  for (const key of settings(r).verification.required ?? [])
    if (!Object.hasOwn(checks, key)) pending.push([key, 'missing'])
  if (!Object.keys(checks).length) pending.push(['verification', 'missing'])
  if (pending.length) {
    edit(r, (s) => {
      ensure(s.confirmed, 'Confirm first')
      s.verification = undefined
      s.failed = Object.fromEntries(pending)
      s.status = 'verifying'
    })
    throw new Error(`Pending verification: ${pending.map(([key]) => key).join(', ')}`)
  }
  return verify(
    r,
    Object.fromEntries(Object.entries(checks).map(([name, v]) => [name, v.evidence])),
    line.parse(accepted),
  )
}
export function beginReview(r: Repo, decision?: { snapshot: string; reason: string }) {
  return edit(r, (s, tasks) => {
    const key = current(r, s),
      cfg = settings(r)
    ensure(
      s.status === 'verifying' &&
        s.verification?.snapshot === key &&
        tasks.length &&
        tasks.every((t) => t.done),
      'Verify the current snapshot first',
    )
    const round = s.review.round + 1
    let manual = s.review.manual
    if (decision) {
      ensure(s.review.round >= cfg.review.maxRounds, 'Automatic review rounds remain')
      ensure(decision.snapshot === key, 'Review authorization is stale')
      const reason = line.parse(decision.reason)
      ensure(
        s.review.snapshot !== key,
        'Already reviewed or in progress; no additional round for unchanged content',
      )
      ensure(!manual?.some((d) => d.snapshot === key), 'Review authorization already used')
      manual = [...(manual ?? []), { round, snapshot: key, reason }]
    } else {
      if (s.review.snapshot === key) return
      ensure(s.review.round < cfg.review.maxRounds, 'Round limit: human decision required')
    }
    s.review = {
      enabled: true,
      round,
      ...(manual ? { manual } : {}),
      snapshot: key,
      prior: [...s.review.prior, ...s.review.reports],
      unavailable: {},
      reports: [],
    }
  })
}
function reviewTarget(r: Repo, s: State, key: string) {
  ensure(
    s.status === 'verifying' &&
      s.verification?.snapshot === key &&
      s.review.snapshot === key &&
      current(r, s) === key,
    'Missing verification or stale review',
  )
}
export function reviewContext(r: Repo, includeDiff = false) {
  const { state: s, tasks, raw } = load(r)
  workspace(r, s)
  const key = s.review.snapshot
  ensure(key && !s.paused, 'Start or resume review first')
  reviewTarget(r, s, key)
  const changes = r.changes()
  const diff = (format: string) =>
    r.git('diff', '--no-ext-diff', '--no-textconv', '--no-color', format, s.base!, '--')
  // A change begun before the first commit has no baseline. List every tracked path in that case.
  const tracked = s.base ? diff('--name-status') : r.git('ls-files')
  const patch = includeDiff && s.base ? diff('--patch') : undefined
  const now = new Repo(r.root)
  workspace(now, s)
  ensure(load(now).raw === raw && now.head === r.head, 'Review state changed; retry')
  reviewTarget(now, s, key)
  return {
    id: s.id,
    title: s.title,
    reason: s.reason,
    branch: s.branch,
    base: s.base,
    head: r.head,
    snapshot: key,
    round: s.review.round,
    status: s.status,
    tasks,
    approved: s.confirmed,
    verification: s.verification,
    prior: s.review.prior,
    changes,
    tracked,
    patch,
    untracked: changes.filter((c) => c.index === '?').map((c) => c.path),
  }
}
export function reviewUnavailable(r: Repo, role: string, key: string, reason: string) {
  return edit(r, (s) => {
    const reviewer = z.enum(['spec', 'code']).parse(role)
    reviewTarget(r, s, key)
    ensure(!s.review.reports.some((x) => x.reviewer === reviewer), 'Reviewer already reported')
    s.review.unavailable[reviewer] = line.parse(reason)
  })
}
export function submitReview(r: Repo, input: unknown) {
  return edit(r, (s) => {
    const result = report.parse(input)
    ensure(result.reviewer !== 'cross', 'Wrong reviewer')
    reviewTarget(r, s, result.snapshot)
    delete s.review.unavailable[result.reviewer]
    const existing = s.review.reports.find((x) => x.reviewer === result.reviewer)
    if (existing) ensure(digest(existing) === digest(result), 'Conflicting reviewer result')
    else s.review.reports.push(result)
  })
}
export function passed(s: State, key: string) {
  return (
    s.review.snapshot === key &&
    ['spec', 'code'].every((role) =>
      s.review.reports.some(
        (x) =>
          x.reviewer === role && x.snapshot === key && !x.findings.some((f) => f.severity === 'blocker'),
      ),
    )
  )
}
export function complete(r: Repo, exception?: string) {
  return edit(r, (s, tasks) => {
    const key = current(r, s),
      v = s.verification
    ensure(
      tasks.length && tasks.every((t) => t.done) && s.status === 'verifying' && v?.snapshot === key,
      'Incomplete tasks or missing current verification',
    )
    const cfg = settings(r).review
    if (exception) {
      ensure(
        cfg.allowException && !cfg.required && s.review.enabled && !passed(s, key),
        'Review exception not permitted',
      )
      s.exception = { snapshot: key, reason: line.parse(exception) }
    } else if (s.review.enabled || cfg.required)
      ensure(passed(s, key), 'Missing, blocked or stale independent reviews')
    const notes = [
      `## Verification`,
      v.accepted,
      ...Object.entries(v.checks).map(([name, value]) => `- ${name}: ${value}`),
    ]
    if (exception) notes.push(`- Human exception (review incomplete): ${s.exception!.reason}`)
    for (const d of s.review.manual ?? [])
      notes.push(`- Human-authorized review round ${d.round} (${d.snapshot}): ${d.reason}`)
    if (s.review.enabled && s.review.snapshot === key)
      for (const res of s.review.reports)
        notes.push(
          `- ${res.reviewer} (${s.review.round}): ${res.summary}`,
          ...res.findings.map((f) => `  - ${f.severity}: ${f.location}: ${f.impact}`),
        )
    ensure(current(r, s) === key, 'Workspace changed during completion')
    record(r, s, notes.join('\n'))
    s.status = 'completed'
    s.completed = snapshot(r, s)
  })
}
// A commit in local history proves ancestry only. A PR URL or delivery stop proves no merge.
function deliveryObservation(r: Repo, delivery: State['delivery']) {
  const commit = delivery.push?.split('@').at(-1) ?? delivery.commit
  const includedCommit =
    r.head &&
    commit &&
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit) &&
    // Unsupported Git versions reject the option before resolving the object.
    r.tryGit('--no-lazy-fetch', 'merge-base', '--is-ancestor', commit, r.head) !== undefined
      ? commit
      : null
  return { includedCommit, mergeStatus: 'unknown' as const }
}
export function status(repo: Repo) {
  // A partial clone can otherwise fetch missing objects even for read-only commands.
  const r = new Repo(repo.root, true)
  const id = savedId(r),
    all = list(r),
    info = { root: r.root, branch: r.branch, head: r.head, changes: r.changes(), worktrees: r.worktrees() }
  const saved = all.find((c) => c.id === id)
  const change = saved && readChange(r, saved.id)
  if (!change || !matchesCheckout(r, change.state)) {
    const previous = saved &&
      change && {
        ...saved,
        verificationStatus: change.state.verification ? ('unchecked' as const) : ('missing' as const),
        delivery: change.state.delivery,
        observed: deliveryObservation(r, change.state.delivery),
      }
    return {
      ...info,
      selected: null,
      candidates: candidates(r, all),
      missing: saved ? undefined : id,
      previous,
    }
  }
  const { state: s, tasks } = change
  let warning: string | undefined
  let key: string | null = null
  try {
    workspace(r, s)
    key = snapshot(r, s)
  } catch (e) {
    warning = String(e)
  }
  const expected = s.completed ?? s.verification?.snapshot
  let approvalIssue: string | undefined
  if (s.confirmed && !warning) {
    try {
      const actual = intent(checked(r).entries, s.id, s.features, s.confirmed)
      if (digest(actual) !== digest(s.confirmed))
        approvalIssue = key && key === expected
          ? 'Approval could not be matched. Check document line endings and the original approval.'
          : 'Requirements or design changed; confirm --revision'
    } catch (err) {
      approvalIssue = err instanceof Error ? err.message : String(err)
    }
  }
  // A failed read or an unverifiable legacy approval cannot contradict an identical snapshot.
  if (approvalIssue && key && key === expected) warning = 'Unable to confirm approval for this snapshot.'
  const valid =
    !!key &&
    !approvalIssue &&
    key === expected &&
    !!s.verification &&
    !s.failed &&
    tasks.length > 0 &&
    tasks.every((t) => t.done)
  const verificationStatus = !s.verification ? 'missing' : warning ? 'unchecked' : valid ? 'current' : 'stale'
  const policy = settings(r).review
  const reviewRequired = s.review.enabled || policy.required
  const reviewCurrent =
    !!key &&
    !warning &&
    (key === s.review.snapshot ||
      (key === s.completed && s.verification?.snapshot === s.review.snapshot && !!s.review.snapshot))
  const pendingReview = reviewRequired
    ? ['spec', 'code'].filter(
        (role) =>
          !reviewCurrent ||
          !s.review.reports.some((x) => x.reviewer === role && x.snapshot === s.review.snapshot),
      )
    : []
  const overlaps = all.filter(
    (c) =>
      c.id !== id &&
      !['completed', 'cancelled'].includes(c.status) &&
      c.features.some((f) => s.features.includes(f)),
  )
  const severity = { blocker: 3, warning: 2, suggestion: 1 }
  const grouped = new Map<string, z.infer<typeof report>['findings'][number]>()
  for (const f of s.review.reports.flatMap((x) => x.findings)) {
    const k = digest([f.location, f.trigger, f.impact]),
      prev = grouped.get(k)
    if (!prev || severity[f.severity] > severity[prev.severity]) grouped.set(k, f)
  }
  const findings = [...grouped.values()]
  const blocked = findings.some((f) => f.severity === 'blocker')
  const needsDecision =
    reviewRequired &&
    s.review.round >= policy.maxRounds &&
    (!reviewCurrent || (blocked && !pendingReview.length))
  const ready =
    s.status === 'completed' &&
    valid &&
    !s.paused &&
    (!reviewRequired ||
      passed(s, s.verification!.snapshot) ||
      s.exception?.snapshot === s.verification!.snapshot)
  function checkpoint() {
    if (warning) return 'workspace'
    if (s.paused) return 'paused'
    if (s.status === 'cancelled') return 'cancelled'
    if (s.status === 'draft') return 'confirm'
    if (s.status === 'completed') return ready ? 'completed' : 'reopen'
    if (approvalIssue) return 'reconfirm'
    if (needsDecision) return 'human'
    if (!tasks.length || tasks.some((t) => !t.done)) return 'tasks'
    if (!valid) return 'verify'
    if (pendingReview.length) return 'review'
    if (reviewCurrent && blocked) return 'blocked'
    return 'complete'
  }
  const latest = r.head
    ? r.tryGit('log', '-1', '--format=%H', '--fixed-strings', `--grep=CapyFlow-Change: ${id}`)
    : undefined
  const upstream = r.tryGit('rev-parse', '--verify', '@{upstream}') ?? null
  const observed = {
    ...deliveryObservation(r, s.delivery),
    lastTrailerCommit: latest || null,
    upstream,
    matchesUpstream: upstream ? upstream === r.head : null,
    remote: 'unchecked',
  }
  const step = checkpoint()
  return {
    ...info,
    selected: s.id,
    workspaceSetup: originalSetup(r, s.id),
    warning,
    overlaps,
    state: s,
    tasks,
    next: tasks.find((t) => !t.done)?.title,
    snapshot: key,
    approvalCurrent: !!s.confirmed && !warning && !approvalIssue,
    approvalIssue,
    evidenceCurrent: valid,
    verificationStatus,
    ready,
    checkpoint: step as ReturnType<typeof checkpoint>,
    reviewLimit: policy.maxRounds,
    ...(step === 'human'
      ? {
          requiredAction:
            'Stop and ask the developer for a decision before further fixes or review. No automatic retry or delivery.',
        }
      : {}),
    pendingReview,
    reviewCurrent,
    upstream,
    observed,
    findings,
  }
}
