import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { digest, ensure, line } from './files.js'
import { Repo, run, split0 } from './git.js'
import { settings } from './config.js'
import { installed, setup } from './installer.js'
import { catalog, checked } from './knowledge.js'
import {
  available,
  edit,
  list,
  load,
  originalSetup,
  passed,
  report,
  selected,
  snapshot,
  workspace,
  type State,
} from './workflow.js'

function preview<T extends object>(value: T, approval?: string) {
  const token = digest(value).slice(0, 20)
  if (approval !== undefined)
    ensure(token === approval, 'Preview changed: review the new content and destination')
  return { ...value, token }
}
export function branchName(r: Repo, name: string) {
  ensure(!name.startsWith('-') && name !== 'HEAD', 'Invalid branch')
  r.git('check-ref-format', 'refs/heads/' + name)
  return name
}
export function branch(r: Repo, name: string, base: string, dir?: string, apply = false, reuse = false) {
  const revision = r.rev(base),
    target = dir ? path.resolve(dir) : r.root
  branchName(r, name)
  const existing = r.tryGit('rev-parse', '--verify', `refs/heads/${name}`)
  ensure(!existing || reuse, 'Branch exists; inspect its history before using --reuse')
  if (reuse) {
    ensure(
      existing && r.tryGit('merge-base', '--is-ancestor', revision, existing) !== undefined,
      'Existing branch does not contain the selected baseline',
    )
    if (r.worktrees().includes(target) && (dir || name === r.branch)) {
      const wt = new Repo(target)
      ensure(wt.branch === name, 'Existing workspace is on a different branch')
      if (apply && !installed(wt)) {
        const prev = installed(r)
        if (prev) setup(wt, 'init', { ...prev, apply: true })
      }
      return {
        branch: name,
        revision,
        target,
        head: existing,
        selection: selected(wt),
        reused: true,
        applied: apply,
      }
    }
  }
  if (!dir) {
    available(r)
    ensure(!r.changes().length, 'Use an isolated worktree for active or dirty work')
  }
  if (dir)
    ensure(
      !target.startsWith(r.root + path.sep) && target !== r.root,
      'Choose a worktree outside the current checkout',
    )
  if (apply) {
    if (dir) {
      if (reuse) r.git('worktree', 'add', target, name)
      else r.git('worktree', 'add', '-b', name, target, revision)
      const prev = installed(r)
      if (prev) setup(new Repo(target), 'init', { ...prev, apply: true })
    } else if (reuse) r.git('switch', '--no-overwrite-ignore', '--no-guess', '--', name)
    else r.git('switch', '--no-overwrite-ignore', '-c', name, revision)
  }
  return { branch: name, revision, target, head: existing ?? revision, reused: reuse, applied: apply }
}
function reviewed(r: Repo, s: State, ref: string) {
  if (s.paused || !['verifying', 'completed'].includes(s.status) || !s.verification || s.failed)
    return false
  const key = snapshot(r, s, ref)
  return (
    (s.verification.snapshot === key && passed(s, key)) ||
    (s.status === 'completed' &&
      s.completed === key &&
      s.exception?.snapshot !== s.verification?.snapshot &&
      !!s.review.snapshot &&
      s.review.snapshot === s.verification?.snapshot &&
      passed(s, s.review.snapshot))
  )
}
export function hook(r: Repo, event: string, input = '') {
  if (!installed(r)?.hooks) return
  const cfg = settings(r).git
  if (event === 'pre-commit') {
    checked(r, 'INDEX')
    ensure(
      !cfg.protectedBranches.includes(r.branch ?? ''),
      'Protected branch: commit on a development branch',
    )
    if (cfg.requireReview.includes(r.branch ?? ''))
      ensure(reviewed(r, load(r).state, 'INDEX'), 'Staged snapshot needs review')
    return
  }
  ensure(event === 'pre-push', 'Unknown hook')
  for (const row of input.trim().split(/\r?\n/).filter(Boolean)) {
    const [, sha, ref, old] = row.split(' ')
    ensure(old && ref && sha, 'Malformed push input')
    const target = ref.replace(/^refs\/heads\//, '')
    ensure(!cfg.protectedBranches.includes(target), `Protected destination: ${target}`)
    if (cfg.requireReview.includes(target))
      ensure(
        !/^0+$/.test(sha) && reviewed(r, load(r).state, sha),
        `Outgoing snapshot needs review: ${target}`,
      )
  }
}
function delivery(r: Repo, action: 'commit' | 'push' | 'pr') {
  const { state: s } = load(r)
  workspace(r, s)
  ensure(!s.paused && !['draft', 'cancelled'].includes(s.status), 'Change not active')
  const order = ['development', 'commit', 'push', 'pr']
  ensure(
    s.delivery.stop === 'unset' || order.indexOf(s.delivery.stop) >= order.indexOf(action),
    `Delivery stop: ${s.delivery.stop}`,
  )
  if (s.status === 'completed')
    ensure(snapshot(r, s) === s.completed, 'Stale completion; reopen and verify')
  return s
}
export function commit(r: Repo, paths: string[], message?: string, approve?: string) {
  const s = delivery(r, 'commit'),
    cfg = settings(r).git,
    changes = r.changes()
  const include = [...new Set(paths)].sort()
  ensure(include.length, 'Select explicit files')
  for (const name of include) {
    const row = changes.find((c) => c.path === name)
    ensure(row, `Not a changed file: ${name}`)
    ensure(changes.filter((c) => c.path === name).length === 1, `Mixed deletion and recreation: ${name}`)
    ensure(
      row.index === ' ' || row.index === '?' || row.work === ' ',
      `Mixed staged and unstaged changes: ${name}. Resolve ownership first.`,
    )
    r.file(name)
  }
  const msg =
    line.parse(message ?? `feat(${s.features[0]}): ${s.title}`) +
    (cfg.commitTrailer ? `\n\nCapyFlow-Change: ${s.id}` : '')
  const plan = preview(
    {
      action: 'commit',
      id: s.id,
      branch: r.branch,
      head: r.head,
      message: msg,
      include,
      excluded: changes.filter((c) => !include.includes(c.path)),
      tree: r.snapshot(),
      index: r.snapshot('INDEX'),
    },
    approve,
  )
  if (!approve) return plan
  ensure(!cfg.protectedBranches.includes(r.branch ?? ''), 'Protected branch')
  const tmp = r.shared(`index-${randomUUID()}`)
  fs.mkdirSync(path.dirname(tmp), { recursive: true })
  const isolated = (...args: string[]) =>
    run(r.root, 'git', ['--literal-pathspecs', ...args], undefined, { ...process.env, GIT_INDEX_FILE: tmp })
  try {
    isolated('read-tree', r.head ?? '--empty')
    isolated('add', '-A', '--', ...include)
    const tree = isolated('write-tree').trim()
    if (cfg.requireReview.includes(r.branch ?? ''))
      ensure(reviewed(r, s, tree), 'Selected snapshot needs review')
    const now = new Repo(r.root)
    ensure(
      now.head === plan.head && now.branch === plan.branch && selected(now) === s.id,
      'Branch or change switched; preview again',
    )
    ensure(plan.index === r.snapshot('INDEX') && plan.tree === r.snapshot(), 'Workspace changed')
    isolated('commit', '-m', msg)
    const id = r.rev('HEAD')
    ensure(
      r.git('rev-parse', 'HEAD^{tree}').trim() === tree && plan.index === r.snapshot('INDEX'),
      'Commit created; inspect unexpected hook or index changes',
    )
    const staged = new Set(split0(r.git('--literal-pathspecs', 'ls-files', '-z', '--', ...include)))
    const restore = include.filter((p) => staged.has(p) || fs.existsSync(r.file(p)))
    if (restore.length)
      r.git('--literal-pathspecs', 'restore', '--staged', '--source=' + id, '--', ...restore)
    edit(
      new Repo(r.root),
      (state) => {
        state.delivery.commit = id
      },
      true,
    )
    return { ...plan, commit: id }
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}
function remoteUrl(r: Repo, remote: string) {
  ensure(
    !remote.startsWith('-') && r.git('remote').trim().split('\n').includes(remote),
    'Choose an existing remote',
  )
  const urls = r.git('remote', 'get-url', '--push', '--all', remote).trim().split('\n')
  ensure(urls.length === 1, 'Multiple push destinations')
  return urls[0].replace(/(https?:\/\/)[^\s/]+@/g, '$1[redacted]@')
}
function remoteHead(r: Repo, remote: string, target: string) {
  return (
    r
      .git('ls-remote', '--heads', remote, `refs/heads/${branchName(r, target)}`)
      .trim()
      .split(/\s/)[0] || null
  )
}
function github(r: Repo, repo: string, args: string[]) {
  ensure(/^[\w.-]+\/[\w.-]+$/.test(repo), 'Use owner/repo')
  return run(r.root, 'gh', [...args, '--repo', repo], undefined, {
    ...process.env,
    GH_PROMPT_DISABLED: '1',
  })
}
const pull = z.object({
  number: z.number(),
  title: line,
  baseRefName: line,
  headRefName: line,
  headRefOid: line,
  isCrossRepository: z.boolean(),
  isDraft: z.boolean(),
  url: line,
  headRepositoryOwner: z.object({ login: line }).nullable(),
  files: z.array(z.object({ path: line })),
})
function pulls(r: Repo, repo: string) {
  return z
    .array(pull)
    .parse(
      JSON.parse(
        github(r, repo, [
          'pr',
          'list',
          '--state',
          'open',
          '--limit',
          '100',
          '--json',
          Object.keys(pull.shape).join(','),
        ]),
      ),
    )
}
function sameSource(pr: z.infer<typeof pull>, repo: string, branch: string) {
  return (
    !pr.isCrossRepository &&
    pr.headRepositoryOwner?.login.toLowerCase() === repo.split('/')[0].toLowerCase() &&
    pr.headRefName === branch
  )
}
function githubName(url: string) {
  return /^(?:https:\/\/|ssh:\/\/git@|git@)github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?$/i.exec(url)?.[1]
}
export function push(r: Repo, remote: string, target: string, approve?: string) {
  const s = delivery(r, 'push'),
    url = remoteUrl(r, remote),
    head = r.head
  ensure(head, 'No commits')
  ensure(
    r.git('remote', 'get-url', remote).trim() === r.git('remote', 'get-url', '--push', remote).trim(),
    'Different fetch/push URLs require manual verification',
  )
  const old = remoteHead(r, remote, target),
    repo = githubName(url)
  ensure(
    r.tryGit('config', '--bool', `remote.${remote}.mirror`) !== 'true',
    'Mirror remotes require manual delivery',
  )
  if (old && old !== head)
    ensure(
      r.tryGit('merge-base', '--is-ancestor', old, head) !== undefined,
      'Fetch and reconcile the destination before pushing',
    )
  if (old === head) {
    edit(
      r,
      (x) => {
        x.delivery.push = `${remote}/${target}@${head}`
      },
      true,
    )
    return { alreadyPushed: true, head }
  }
  let updates: string[] | null = null
  if (repo)
    try {
      const open = pulls(r, repo)
      if (open.length < 100) updates = open.filter((p) => sameSource(p, repo, target)).map((p) => p.url)
    } catch {
      /* reported as unknown */
    }
  const commits = r
    .git('log', '--oneline', old ? `${old}..${head}` : head)
    .trim()
    .split('\n')
  const plan = preview(
    {
      action: 'push',
      id: s.id,
      branch: r.branch,
      remote,
      url,
      target,
      old,
      head,
      commits,
      updates,
      warning:
        updates === null
          ? 'PR coverage unknown'
          : updates.length
            ? 'Updates existing PRs and may restart checks'
            : null,
    },
    approve,
  )
  if (!approve) return plan
  const cfg = settings(r).git
  ensure(!cfg.protectedBranches.includes(target), 'Protected destination')
  if (cfg.requireReview.includes(target)) ensure(reviewed(r, s, head), 'Outgoing snapshot needs review')
  ensure(
    remoteUrl(r, remote) === url && remoteHead(r, remote, target) === old,
    'Destination changed; preview again',
  )
  r.git('push', '--no-follow-tags', '--recurse-submodules=no', remote, `${head}:refs/heads/${target}`)
  ensure(
    remoteHead(r, remote, target) === head,
    'Push outcome uncertain; inspect the remote before retrying',
  )
  edit(
    r,
    (x) => {
      x.delivery.push = `${remote}/${target}@${head}`
    },
    true,
  )
  return { ...plan, pushed: true }
}
export function pr(
  r: Repo,
  remote: string,
  target: string,
  body: string,
  approve?: string,
  retarget = false,
) {
  const s = delivery(r, 'pr')
  const planned = originalSetup(r, s.id)?.targetBranch
  const changed = !!planned && planned !== target
  ensure(
    !changed || retarget,
    `Confirmed PR target: ${planned}; confirm the change before using --retarget`,
  )
  const repo = githubName(remoteUrl(r, remote))
  ensure(
    r.git('remote', 'get-url', remote).trim() === r.git('remote', 'get-url', '--push', remote).trim(),
    'Different fetch/push URLs require manual verification',
  )
  ensure(repo && r.branch && r.head && r.branch !== target, 'Use a GitHub branch and a different target')
  ensure(
    s.status === 'completed' && snapshot(r, s, 'HEAD') === s.completed,
    'PR requires the complete verified snapshot',
  )
  ensure(remoteHead(r, remote, r.branch) === r.head, 'Push this exact source first')
  const base = remoteHead(r, remote, target)
  ensure(base, 'Missing remote target')
  const candidates = pulls(r, repo)
  const matching = candidates.filter((p) => p.baseRefName === target && sameSource(p, repo, r.branch!))
  ensure(candidates.length < 100, 'PR list truncated; verify existing PRs manually')
  ensure(matching.length <= 1, 'Ambiguous existing PRs; verify manually')
  const existing = matching[0]
  ensure(!existing || existing.headRefOid === r.head, 'Existing PR source changed; preview again')
  const merged = r.tryGit('merge-tree', '--write-tree', base, r.head)
  ensure(merged, 'Resolve merge conflicts before creating a PR')
  checked(r, merged)
  const diff = r.git('diff', '--stat', `${base}...HEAD`),
    commits = r.git('log', '--oneline', `${base}..HEAD`)
  ensure(diff, 'Empty PR')
  const inherited = s.base ? r.git('log', '--oneline', `${base}..${s.base}`).trimEnd() : ''
  const otherTargets = candidates
    .filter((p) => p.baseRefName !== target && sameSource(p, repo, r.branch!))
    .map((p) => ({ target: p.baseRefName, url: p.url }))
  const plan = preview(
    {
      action: 'pr',
      repo,
      branch: r.branch,
      head: r.head,
      base,
      target,
      title: s.title,
      body: body + '\n\n' + s.id,
      diff,
      commits,
      inherited,
      otherTargets,
      warnings: [
        ...(changed ? [`PR target changed from ${planned} to ${target}`] : []),
        ...(inherited ? ['Target excludes baseline commits; check for unrelated work'] : []),
        ...(otherTargets.length
          ? ['Source has open PRs to other targets; confirm the intended destination']
          : []),
      ],
      existing: existing?.url,
    },
    approve,
  )
  if (!approve) return plan
  ensure(
    remoteHead(r, remote, r.branch) === r.head && remoteHead(r, remote, target) === base,
    'PR refs changed; preview again',
  )
  const url =
    existing?.url ??
    github(r, repo, [
      'pr',
      'create',
      '--head',
      r.branch,
      '--base',
      target,
      '--title',
      s.title,
      '--body',
      plan.body,
    ]).trim()
  edit(
    r,
    (x) => {
      x.delivery.pr = url
    },
    true,
  )
  return { ...plan, url }
}
export function cross(r: Repo, target: string, repo?: string) {
  const { state: s } = load(r)
  workspace(r, s)
  const cfg = settings(r).crossCheck,
    base = r.rev(target),
    gaps: string[] = []
  ensure(r.head, 'Missing source commit')
  const ancestor = r.git('merge-base', base, 'HEAD').trim()
  const others = r
    .worktrees()
    .filter((w) => w !== r.root)
    .map((w) => {
      try {
        const wt = new Repo(w)
        return { root: w, branch: wt.branch, head: wt.head, changes: wt.changes(), tree: wt.snapshot() }
      } catch {
        gaps.push(`Unavailable worktree: ${w}`)
        return { root: w }
      }
    })
  const maintenance = cfg.maintenance.map((ref) => {
    const head = r.tryGit('rev-parse', '--verify', '--end-of-options', ref + '^{commit}')
    if (!head) gaps.push(`Missing ${ref}`)
    return { ref, head }
  })
  let prs: z.infer<typeof pull>[] = []
  if (repo)
    try {
      prs = pulls(r, repo)
      if (prs.length === 100) gaps.push('PR list truncated')
    } catch {
      gaps.push('GitHub PRs unavailable')
    }
  else gaps.push('Remote PRs not checked')
  const changes = r.changes(),
    merged = changes.length ? undefined : r.tryGit('merge-tree', '--write-tree', base, r.head)
  if (!merged) gaps.push('Candidate merge unavailable or dirty; inspect changes')
  const mergeIssues = merged ? catalog(r, merged).issues : []
  const entries = checked(r).entries.map(({ id, path, links }) => ({ id, path, links }))
  const targetDocs = catalog(r, base)
  const targetRecords = targetDocs.entries.map(({ id, path, links }) => ({ id, path, links }))
  if (targetDocs.issues.length) gaps.push(...targetDocs.issues)
  const input = {
    tree: snapshot(r, s),
    head: r.head,
    target,
    base,
    ancestor,
    changes,
    merged,
    mergeIssues,
    others,
    maintenance,
    active: list(r),
    repo,
    prs,
    gaps,
    entries,
    targetRecords,
    history: r.git('log', '-40', '--oneline', base, '--', 'docs/capyflow'),
    recentHistory: r.git('log', '-40', '--oneline', base),
    sourceDiff: r.git('diff', '--name-status', ancestor, 'HEAD'),
    targetDiff: r.git('diff', '--name-status', ancestor, base),
  }
  return { ...input, snapshot: digest(input) }
}
export function crossResult(r: Repo, target: string, repo?: string, input?: unknown) {
  const scope = cross(r, target, repo),
    s = load(r).state,
    cfg = settings(r).crossCheck
  const result = input ? report.parse(input) : s.cross
  if (input) {
    ensure(
      result?.reviewer === 'cross' && result.snapshot === scope.snapshot,
      'Stale or invalid Cross Check',
    )
    edit(
      r,
      (x) => {
        x.cross = result
      },
      true,
    )
  }
  const reasons: string[] = []
  if (cfg.required)
    for (const item of scope.maintenance) if (!item.head) reasons.push(`Missing ${item.ref}`)
  if (scope.gaps.includes('PR list truncated')) reasons.push('Incomplete PR coverage')
  if (!scope.merged) reasons.push('Check the merge result first')
  reasons.push(...scope.mergeIssues)
  if (cfg.requireRemote) reasons.push(...scope.gaps.filter((gap) => !reasons.includes(gap)))
  if (cfg.required || cfg.enabled) {
    if (result?.snapshot !== scope.snapshot) reasons.push('Missing or stale Cross Check')
    else if (result.findings.some((f) => f.severity === 'blocker')) reasons.push('Cross Check blocked')
  }
  if (s.status !== 'completed' || scope.tree !== s.completed)
    reasons.push('Development incomplete or changed')
  let ci: unknown
  if (repo) {
    try {
      const name = target.replace(/^refs\/heads\//, '').replace(/^refs\/remotes\/[^/]+\//, '')
      const matching = scope.prs.filter(
        (p) => p.baseRefName === name && p.headRefOid === r.head && sameSource(p, repo, r.branch ?? ''),
      )
      ensure(matching.length === 1, 'Cannot identify a unique source and target PR')
      const p = JSON.parse(
        github(r, repo, [
          'pr',
          'view',
          String(matching[0].number),
          '--json',
          'state,baseRefName,headRefName,baseRefOid,headRefOid,statusCheckRollup,reviewDecision,mergeable,isDraft,mergeStateStatus',
        ]),
      )
      ci = p.statusCheckRollup
      if (
        p.isDraft !== false ||
        p.state !== 'OPEN' ||
        p.baseRefName !== name ||
        p.headRefName !== r.branch ||
        p.mergeStateStatus !== 'CLEAN' ||
        p.baseRefOid !== scope.base ||
        p.headRefOid !== r.head ||
        p.mergeable !== 'MERGEABLE' ||
        ['CHANGES_REQUESTED', 'REVIEW_REQUIRED'].includes(p.reviewDecision) ||
        !Array.isArray(ci) ||
        !ci.length ||
        ci.some((c) => !['SUCCESS', 'SKIPPED', 'NEUTRAL'].includes(c.conclusion || c.state))
      )
        reasons.push('Check PR, reviews and CI')
    } catch {
      reasons.push('CI unavailable')
    }
  }
  return { scope: scope.snapshot, localOnly: !repo, reasons, gaps: scope.gaps, ci, ready: !reasons.length }
}
