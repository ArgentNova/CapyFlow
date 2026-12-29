import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { settings } from './config.js'
import { branch, branchName } from './delivery.js'
import { changeId, digest, ensure, line, slug } from './files.js'
import { Repo, split0 } from './git.js'
import { checked } from './knowledge.js'
import { available, draft, selected, setupRecord } from './workflow.js'

// Use full ref names internally: a local branch can have the same short name
// as a remote-tracking branch. Never resolve a tag or revision expression here.
function refs(r: Repo) {
  return r
    .git('for-each-ref', '--format=%(refname)%09%(objectname)%09%(symref)', 'refs/heads', 'refs/remotes')
    .split(/\r?\n/)
    .filter(Boolean)
    .flatMap((row) => {
      const [ref, commit, symbolic] = row.split('\t')
      if (symbolic) return []
      const remote = ref.startsWith('refs/remotes/')
      const name = ref.replace(/^refs\/(heads|remotes)\//, '')
      return [{ ref, name, commit, remote }]
    })
}

function worktrees(r: Repo) {
  return r
    .git('worktree', 'list', '--porcelain', '-z')
    .split('\0\0')
    .filter(Boolean)
    .flatMap((row) => {
      const fields = split0(row)
      if (fields.includes('bare')) return []
      const get = (key: string) => fields.find((f) => f.startsWith(key + ' '))?.slice(key.length + 1)
      return [
        {
          root: path.resolve(get('worktree')!),
          branch: get('branch')?.replace(/^refs\/heads\//, '') ?? null,
          head: get('HEAD'),
          locked: fields.some((f) => /^locked( |$)/.test(f)),
          prunable: !!get('prunable'),
        },
      ]
    })
}

export function workspaceOptions(r: Repo) {
  const cfg = settings(r),
    trees = worktrees(r),
    branches = refs(r)
  return {
    root: r.root,
    currentBranch: r.branch,
    head: r.head,
    selected: selected(r) ?? null,
    dirty: !!r.changes().length,
    initial: !branches.length && !r.head && !!r.branch,
    review: cfg.review,
    requireReview: cfg.git.requireReview,
    protectedBranches: cfg.git.protectedBranches,
    branches: branches.map((b) => ({
      ...b,
      protected: !b.remote && cfg.git.protectedBranches.includes(b.name),
      worktree: b.remote ? undefined : trees.find((w) => w.branch === b.name)?.root,
    })),
    worktrees: trees,
  }
}

const input = z.object({
  title: line,
  reason: line,
  feature: z.array(slug).min(1),
  task: z.array(line).optional(),
  related: z.array(changeId).optional(),
  reverts: z.array(changeId).optional(),
  mode: setupRecord.shape.mode,
  branch: line,
  base: line.optional(),
  worktree: line.optional(),
  review: setupRecord.shape.review,
  stop: setupRecord.shape.stop,
  target: line.optional(),
})

export function start(r: Repo, name: string, options: Record<string, unknown>) {
  ensure(
    options.preview === true ? options.approve === undefined : typeof options.approve === 'string',
    'Choose a workspace first: capyflow workspace options --json; draft requires --preview or --approve <token>',
  )
  slug.parse(name)
  const o = input.parse(options)
  const cfg = settings(r)
  const initial = o.mode === 'initial',
    reuse = o.mode === 'reuse'
  const same = initial || o.mode === 'current'
  const dest = branchName(r, o.branch)
  ensure(!cfg.git.protectedBranches.includes(dest), 'Protected development branch; choose another branch')
  const required = (policy: typeof cfg) => policy.review.required || policy.git.requireReview.includes(dest)
  ensure(!required(cfg) || o.review === 'on', 'Independent review is required')
  ensure((o.stop === 'pr') === !!o.target, 'Specify --target <PR base branch> only for --stop pr')
  if (o.target) ensure(branchName(r, o.target) !== dest, 'Choose a different PR target')
  ensure(
    reuse || !!o.worktree === (o.mode === 'worktree'),
    'Specify --worktree for worktree mode or reuse only',
  )
  const choices = refs(r)
  const matches = choices.filter((b) =>
    o.base?.startsWith('refs/') ? b.ref === o.base : b.name === o.base,
  )
  if (initial)
    ensure(
      !o.base && !r.head && !choices.length,
      'Initial mode requires an empty repository without --base',
    )
  else
    ensure(matches.length === 1, 'Choose one existing --base branch; use its full ref for ambiguous names')
  const base = matches[0]
  let root = r.root,
    head = r.head
  let existing: Repo | undefined
  if (same) {
    ensure(dest === r.branch, 'Current branch changed; preview again')
    if (!initial)
      ensure(
        r.head && r.tryGit('merge-base', '--is-ancestor', base.commit, r.head) !== undefined,
        'Current branch does not contain the selected baseline',
      )
    existing = r
  } else {
    let location = o.worktree ? path.resolve(r.root, o.worktree) : undefined
    const trees = worktrees(r)
    const occupied = trees.find((w) => w.branch === dest)
    if (occupied) {
      ensure(
        reuse && occupied.root === (location ?? r.root),
        `Branch already checked out at ${occupied.root}`,
      )
      ensure(!occupied.prunable && !occupied.locked, 'Worktree is locked or unavailable')
      existing = new Repo(occupied.root)
      ensure(
        existing.common === r.common && existing.root === occupied.root,
        'Different repository or root',
      )
    } else if (location) {
      ensure(!fs.lstatSync(location, { throwIfNoEntry: false }), 'Choose a new worktree directory')
      // Resolve existing parent junctions before comparing paths, including on Windows.
      let parent = path.dirname(location)
      while (!fs.existsSync(parent)) {
        ensure(parent !== path.dirname(parent), 'Unavailable worktree parent')
        parent = path.dirname(parent)
      }
      location = path.resolve(fs.realpathSync(parent), path.relative(parent, location))
      for (const root of [r.common, ...trees.map((tree) => tree.root)]) {
        const relative = path.relative(root, location)
        ensure(
          path.isAbsolute(relative) || relative.startsWith('..' + path.sep),
          'Choose a directory outside existing worktrees',
        )
      }
    }
    const plan = branch(r, dest, base.commit, location, false, reuse)
    root = plan.target
    head = plan.head
  }
  if (existing) {
    available(existing)
    checked(existing)
  } else {
    checked(r, head!)
  }
  // A different branch may carry stricter project rules than the source checkout.
  const policy = existing ? settings(existing) : settings(r, head!)
  ensure(!policy.git.protectedBranches.includes(dest), 'Protected development branch in target worktree')
  ensure(!required(policy) || o.review === 'on', 'Independent review is required in target worktree')
  const setup = setupRecord.parse({
    mode: o.mode,
    baseBranch: base?.ref ?? null,
    baseCommit: base?.commit ?? null,
    branch: dest,
    root,
    head,
    review: o.review,
    stop: o.stop,
    targetBranch: o.target,
  })
  const preview = {
    slug: name,
    ...o,
    workspace: setup,
    source: { root: r.root, head: r.head, branch: r.branch, selected: selected(r) ?? null },
    targetSelection: existing ? (selected(existing) ?? null) : null,
    changes: existing?.changes() ?? [],
    inherited:
      base && base.commit !== head
        ? r.git('log', '-10', '--oneline', `${base.commit}..${head}`).trim()
        : '',
  }
  const token = digest({
    preview,
    snapshot: existing?.snapshot(),
    index: existing?.snapshot('INDEX'),
  }).slice(0, 20)
  if (options.preview) return { ...preview, token, applied: false }
  ensure(options.approve === token, 'Workspace preview changed; preview and confirm again')
  if (!same) branch(r, dest, base.commit, o.worktree ? root : undefined, true, reuse)
  const target = new Repo(root)
  ensure(target.common === r.common, 'Different repository')
  return { ...draft(target, name, o.title, o, setup), workspaceSetup: setup }
}
