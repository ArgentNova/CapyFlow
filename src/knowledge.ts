import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import {
  adrId,
  atomic,
  changeId,
  digest,
  ensure,
  front,
  line,
  markdown,
  newId,
  read,
  resolveId,
  slug,
} from './files.js'
import { Repo, split0 } from './git.js'

export const docs = 'docs/capyflow'
const many = <T extends z.ZodType<string>>(type: T) => z.array(type).default([])
const schemas = {
  requirements: z.looseObject({
    id: slug,
    baseline: z.object({ commit: line, source: z.literal('existing-project') }).optional(),
  }),
  design: z.looseObject({ feature: slug, decisions: many(adrId), depends_on: many(slug) }),
  change: z.looseObject({
    id: changeId,
    title: line,
    features: z.array(slug).min(1),
    related_changes: many(changeId),
    reverts: many(changeId),
    decisions: z.object({ introduced: many(adrId), referenced: many(adrId) }).optional(),
  }),
  decision: z.looseObject({ id: adrId, title: line, supersedes: many(adrId) }),
}
export type Entry = { id: string; kind: keyof typeof schemas; path: string; links: string[]; text: string }
function entry(file: string, text: string): Entry {
  const { data, body } = front(text)
  ensure(body.trim(), 'Empty document')
  const rel = file.slice(docs.length + 1)
  if (rel.startsWith('changes/')) {
    const c = schemas.change.parse(data)
    return {
      id: c.id,
      kind: 'change',
      path: file,
      text,
      links: [
        ...c.features,
        ...c.related_changes,
        ...c.reverts,
        ...(c.decisions?.introduced ?? []),
        ...(c.decisions?.referenced ?? []),
      ],
    }
  }
  if (rel.startsWith('decisions/')) {
    const d = schemas.decision.parse(data)
    return { id: d.id, kind: 'decision', path: file, text, links: d.supersedes }
  }
  const [, dir, name] = rel.split('/')
  if (name === 'design.md') {
    const d = schemas.design.parse(data)
    ensure(dir === d.feature, 'Design directory mismatch')
    return { id: d.feature, kind: 'design', path: file, text, links: [...d.decisions, ...d.depends_on] }
  }
  const r = schemas.requirements.parse(data)
  ensure(dir === r.id, 'Feature directory mismatch')
  return { id: r.id, kind: 'requirements', path: file, text, links: [] }
}
export function catalog(repo: Repo, at?: string) {
  let paths: string[],
    prefix = ''
  if (at) {
    const index = at === 'INDEX'
    prefix = index ? '' : repo.tree(at)
    paths = split0(
      index
        ? repo.git('ls-files', '-z', '--', docs)
        : repo.git('ls-tree', '-rz', '--name-only', prefix, '--', docs),
    )
  } else {
    const root = repo.file(docs)
    paths = fs.existsSync(root)
      ? fs
          .readdirSync(root, { recursive: true, encoding: 'utf8' })
          .map((p) => docs + '/' + p.split(path.sep).join('/'))
      : []
  }
  const entries: Entry[] = [],
    issues: string[] = []
  for (const file of paths.sort()) {
    if (
      !/^docs\/capyflow\/(features\/[^/]+\/(design|requirements)|(?:changes|decisions)\/.+)\.md$/.test(file)
    )
      continue
    try {
      const text = at ? repo.git('show', prefix + ':' + file) : read(repo.file(file))
      const item = entry(file, text)
      if (entries.some((e) => e.id === item.id && e.kind === item.kind))
        issues.push(`Duplicate ID ${item.id}: ${file}`)
      entries.push(item)
    } catch (e) {
      issues.push(`${file}: ${String(e)}`)
    }
  }
  const records = new Map(entries.filter((e) => e.kind !== 'design').map((e) => [e.id, e]))
  const designs = new Set(entries.filter((e) => e.kind === 'design').map((e) => e.id))
  const visited = new Set<string>(),
    stack = new Set<string>()
  function visit(id: string) {
    if (stack.has(id)) {
      issues.push(`Circular supersession: ${id}`)
      return
    }
    if (visited.has(id)) return
    visited.add(id)
    stack.add(id)
    records.get(id)?.links.forEach(visit)
    stack.delete(id)
  }
  for (const item of entries) {
    if (item.kind === 'requirements' && !designs.has(item.id)) issues.push(`Missing design: ${item.id}`)
    if (item.kind === 'design' && !records.has(item.id)) issues.push(`Missing requirements: ${item.id}`)
    if (item.kind === 'decision') visit(item.id)
    for (const ref of item.links) if (!records.has(ref)) issues.push(`${item.path}: missing ${ref}`)
  }
  return { entries, issues, ids: [...records.keys()] }
}
export function checked(repo: Repo, at?: string) {
  const result = catalog(repo, at)
  ensure(!result.issues.length, result.issues.join('\n'))
  return result
}
export function show(repo: Repo, q: string, at?: string) {
  const { ids, entries } = checked(repo, at),
    id = resolveId(q, ids)
  return {
    id,
    at: at ?? 'WORK',
    documents: entries.filter((e) => e.id === id),
    referencedBy: entries.filter((e) => e.links.includes(id)).map((e) => ({ id: e.id, path: e.path })),
  }
}
export function feature(
  repo: Repo,
  id: string,
  requirements: string,
  design: string,
  existing = false,
  dependencies: string[] = [],
  decisions: string[] = [],
  context: { observed?: string; source?: string; open?: string } = {},
) {
  slug.parse(id)
  ensure(requirements.trim() && design.trim(), 'Provide requirements and design')
  const { ids } = checked(repo)
  ensure(!ids.includes(id), `Already exists: ${id}`)
  for (const dep of [...dependencies, ...decisions]) ensure(ids.includes(dep), `Missing ${dep}`)
  const base = `${docs}/features/${id}/`
  ensure(!context.observed || context.source?.trim(), 'Observed behavior needs a source')
  ensure(!context.source || context.observed?.trim(), 'Provide the observed behavior')
  const baseline = existing && repo.head ? { source: 'existing-project', commit: repo.head } : undefined
  const req = markdown(
    { id, baseline },
    `# ${id}\n\n## Confirmed requirements\n\n${requirements}\n` +
      (existing && !baseline ? '\nBaseline history unavailable.\n' : '') +
      (context.observed
        ? `\n## Observed behavior\n\n${context.observed}\n\nSource: ${line.parse(context.source)}\n`
        : '') +
      (context.open ? `\n## Open questions\n\n${context.open}\n` : ''),
  )
  const spec = markdown(
    { feature: id, depends_on: many(slug).parse(dependencies), decisions: many(adrId).parse(decisions) },
    `# Design: ${id}\n\n${design}\n`,
  )
  atomic(repo.file(base + 'requirements.md'), req, undefined)
  atomic(repo.file(base + 'design.md'), spec, undefined)
  return show(repo, id)
}
export function decision(
  repo: Repo,
  name: string,
  title: string,
  reason: string,
  supersedes: string[] = [],
) {
  const { ids } = checked(repo),
    id = newId('ADR', ids)
  for (const old of many(adrId).parse(supersedes)) ensure(ids.includes(old), `Missing ${old}`)
  const file = `${docs}/decisions/${id}-${slug.parse(name)}.md`
  atomic(
    repo.file(file),
    markdown(
      { id, title: line.parse(title), supersedes },
      `# ${title}\n\n${z.string().trim().min(1).parse(reason)}\n`,
    ),
    undefined,
  )
  return { id, file }
}
// Git can restore LF documents as CRLF on checkout. Keep existing v1 approvals
// (hashed with raw line endings) and use LF for newly confirmed documents.
function documentDigest(entries: Entry[], previous?: string) {
  if (previous && digest(entries) === previous) return previous
  const normalized = entries.map((e) => ({ ...e, text: e.text.replaceAll('\r\n', '\n') }))
  const key = digest(normalized)
  if (!previous || previous === key) return key
  const windows = normalized.map((e) => ({ ...e, text: e.text.replaceAll('\n', '\r\n') }))
  if (digest(windows) === previous) return previous
  // v1 stored one digest for a group, including old CRLF and newly created LF files.
  // Bound compatibility work on large groups. Never accept without an exact digest match.
  if (entries.length <= 8 && normalized.reduce((n, e) => n + e.text.length, 0) <= 128 * 1024) {
    for (let mask = 1; mask < (1 << entries.length) - 1; mask++) {
      const variant = normalized.map((e, i) => (mask & (1 << i) ? windows[i] : e))
      if (digest(variant) === previous) return previous
    }
  }
  return key
}
export function intent(
  entries: Entry[],
  id: string,
  features: string[],
  previous?: { requirements: string; design: string },
) {
  const change = entries.find((e) => e.id === id && e.kind === 'change')
  ensure(change, `Missing change: ${id}`)
  ensure(digest(front(change.text).data.features) === digest(features), 'Reconcile changed feature scope')
  const refs = new Set([...features, ...change.links])
  for (const e of entries) if (features.includes(e.id)) e.links.forEach((r) => refs.add(r))
  const relevant = entries.filter((e) => refs.has(e.id))
  return {
    requirements: documentDigest(
      relevant.filter((e) => e.kind === 'requirements'),
      previous?.requirements,
    ),
    design: documentDigest(
      relevant.filter((e) => e.kind === 'design' || e.kind === 'decision'),
      previous?.design,
    ),
    paths: [change.path, ...relevant.map((e) => e.path)],
  }
}
