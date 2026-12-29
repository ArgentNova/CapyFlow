import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { atomic, ensure, hash, locked, optional, read, within } from './files.js'
import { Repo, split0 } from './git.js'
import { host, languages } from './config.js'

const base = fileURLToPath(new URL('../', import.meta.url))
export const version: string = JSON.parse(read(path.join(base, 'package.json'))).version
const cli = path.join(base, 'dist', 'cli.mjs')
const guides = [
  'requirements',
  'workspace',
  'development',
  'review',
  'cross-check',
  'delivery',
  'knowledge',
]
const template = (name: string) => read(path.join(base, 'templates', name)).replaceAll('\r\n', '\n')
const manifest = z.strictObject({
  version: z.string(),
  schemaVersion: z.literal(1),
  agents: z.array(host).min(1),
  language: languages,
  hooks: z.boolean(),
  files: z.record(z.string(), z.string()),
  insertedNewline: z.array(z.string()).default([]),
})
type Install = z.infer<typeof manifest>
export function installed(r: Repo) {
  const text = optional(r.local('install.json'))
  if (text === undefined) return
  const data = manifest.parse(JSON.parse(text))
  ensure(
    data.version.split('.')[0] === version.split('.')[0],
    'Incompatible integration; migrate before writing',
  )
  return data
}
const quote = (s: string) => "'" + s.replaceAll('\\', '/').replaceAll("'", "'\\''") + "'"
function generate(agents: Install['agents']) {
  const files = new Map<string, string>()
  for (const agent of agents) {
    const folder = agent === 'opencode' ? '.opencode' : agent === 'claude-code' ? '.claude' : '.agents'
    const dir = `${folder}/skills/capyflow/`
    for (const name of ['SKILL.md', ...guides.map((g) => `references/${g}.md`)])
      files.set(dir + name, template('skill/' + name))
    files.set(
      agent === 'claude-code' ? 'CLAUDE.local.md' : 'AGENTS.md',
      `<!-- CAPYFLOW:START -->\n${template('instructions.md').trim()}\n<!-- CAPYFLOW:END -->`,
    )
  }
  if (agents.includes('opencode')) {
    for (const name of ['spec-reviewer', 'code-reviewer', 'cross-checker'])
      files.set(`.opencode/agents/capyflow-${name}.md`, template(`reviewers/${name}.md`))
    files.set('.opencode/plugins/capyflow/index.js', template('plugin.js'))
  }
  return files
}
const hooks = ['pre-commit', 'pre-push']
const hookText = (name: string) =>
  `#!/bin/sh\n# CapyFlow managed hook\nexec ${quote(process.execPath)} ${quote(cli)} hook ${name} "$@"\n`
const hookPath = (r: Repo, name: string) => within(r.common, `hooks/${name}`)
const instruction = (name: string) => ['AGENTS.md', 'CLAUDE.local.md'].includes(name)
const marker = /<!-- CAPYFLOW:START -->[\s\S]*?<!-- CAPYFLOW:END -->/
// A linked checkout can inherit a tracked instruction block without owning it.
// Recognize the exact template (including Git's CRLF conversion), but never
// claim it in the local manifest or remove it on uninstall.
function inherited(name: string, text: string | undefined, expected: string | undefined) {
  return (
    instruction(name) &&
    !!expected &&
    text?.match(marker)?.[0].replaceAll('\r\n', '\n') === expected &&
    text.match(/<!-- CAPYFLOW:START -->/g)?.length === 1 &&
    text.match(/<!-- CAPYFLOW:END -->/g)?.length === 1
  )
}
const excludes = (r: Repo) => within(r.common, 'info/exclude')
export function doctor(r: Repo) {
  const m = installed(r),
    custom = r.tryGit('config', '--get', 'core.hooksPath')
  const problems: string[] = []
  if (!m) problems.push('Not installed')
  if (m) {
    const valid = generate(m.agents)
    if (m.version !== version)
      problems.push(`Integration ${m.version} differs from CLI ${version}; preview update`)
    for (const [name, expected] of Object.entries(m.files)) {
      ensure(valid.has(name), 'Unknown managed file')
      const text = optional(r.file(name)),
        part = instruction(name) ? text?.match(marker)?.[0] : text
      if (!part || hash(part) !== expected) problems.push(`${name}: missing or modified`)
      else if (hash(valid.get(name)!) !== expected) problems.push(`${name}: template update available`)
    }
    for (const [name, expected] of valid) {
      if (
        !m.files[name] &&
        !(
          inherited(name, optional(r.file(name)), expected) &&
          r.tryGit('ls-files', '--error-unmatch', '--', name)
        )
      )
        problems.push(`${name}: unmanaged`)
    }
    if (m.hooks)
      for (const name of hooks)
        if (custom || optional(hookPath(r, name)) !== hookText(name))
          problems.push(`Unavailable hook: ${name}`)
  }
  return {
    version,
    installed: m?.version,
    agents: m?.agents,
    customHooks: custom,
    problems,
    healthy: !problems.length,
  }
}
type Options = { agents?: string[]; language?: string; hooks?: boolean; apply?: boolean; replace?: boolean }
export function setup(r: Repo, action: 'init' | 'update' | 'agent' | 'uninstall', opts: Options) {
  const prev = installed(r),
    remove = action === 'uninstall'
  ensure(prev || action === 'init', 'Initialize this worktree first')
  const agents = z
    .array(host)
    .min(1)
    .parse(opts.agents ?? prev?.agents ?? ['opencode'])
  const language = languages.parse(opts.language ?? prev?.language ?? 'en')
  const wantHooks = opts.hooks ?? prev?.hooks ?? true
  const generated = generate(agents),
    owned = prev ? generate(prev.agents) : new Map<string, string>()
  const tracked = new Set(split0(r.git('ls-files', '-z')))
  ensure(![...tracked].some((p) => p.startsWith('.capyflow/local/')), 'Local state must be untracked')
  const changes: { file: string; action: string; before?: string; after?: string }[] = [],
    warnings: string[] = [],
    writes: (() => void)[] = []
  const files: Record<string, string> = {}
  function plan(file: string, before: string | undefined, after: string | undefined, hook = false) {
    if (before === after) return
    const display = path.relative(r.root, file).replaceAll('\\', '/')
    changes.push({
      file: display,
      action: before === undefined ? 'create' : after === undefined ? 'remove' : 'update',
      ...(before !== undefined && !hook && display !== '.capyflow/local/install.json'
        ? { before, after }
        : {}),
    })
    writes.push(() => {
      if (after !== undefined) atomic(file, after, before, hook ? 0o755 : undefined)
      else {
        ensure(optional(file) === before, `Modified: ${file}`)
        fs.unlinkSync(file)
      }
    })
  }
  const ignore = new Set(['/.capyflow/local/'])
  const insertedNewline = new Set(prev?.insertedNewline ?? [])
  for (const name of new Set([...Object.keys(prev?.files ?? {}), ...generated.keys()])) {
    ensure(owned.has(name) || generated.has(name), 'Unexpected manifest path')
    const p = r.file(name),
      original = optional(p),
      next = remove ? undefined : generated.get(name),
      prior = prev?.files[name]
    const block = instruction(name),
      old = block ? original?.match(marker)?.[0] : original
    if (
      block &&
      original &&
      ((original.match(/<!-- CAPYFLOW:START -->/g)?.length ?? 0) > 1 ||
        (original.match(/<!-- CAPYFLOW:END -->/g)?.length ?? 0) > 1)
    ) {
      warnings.push(`Duplicate markers preserved: ${name}`)
      continue
    }
    if (block && original?.includes('<!-- CAPYFLOW:') && !old) {
      warnings.push(`Broken markers preserved: ${name}`)
      continue
    }
    if (!prior && tracked.has(name) && inherited(name, original, next)) continue
    if (old !== undefined && (!prior || hash(old) !== prior)) {
      if (!prior || !opts.replace || next === undefined) {
        warnings.push(`Preserved user content: ${name}`)
        if (prior && next !== undefined) files[name] = prior
        continue
      }
      plan(r.local(`backup/${hash(original!).slice(0, 16)}/${name}`), undefined, original)
    }
    if (next !== undefined) files[name] = hash(next)
    let after = next
    if (block && original !== undefined) {
      if (old) {
        after = original.replace(marker, () => next ?? '')
        if (!next && insertedNewline.has(name) && original.endsWith('\n' + old)) after = after.slice(0, -1)
      } else {
        if (next && !original.endsWith('\n')) insertedNewline.add(name)
        after = next ? original + (original.endsWith('\n') ? '' : '\n') + next : original
      }
      if (!after && next === undefined && !tracked.has(name)) after = undefined
    }
    if (next !== undefined && !tracked.has(name) && (!block || original === undefined || old === original))
      ignore.add('/' + name)
    plan(p, original, after)
  }
  const config = r.file('.capyflow/config.yaml')
  if (!remove && optional(config) === undefined) plan(config, undefined, 'version: 1\n')
  const custom = r.tryGit('config', '--get', 'core.hooksPath')
  const others = r
    .worktrees()
    .filter((w) => w !== r.root && fs.existsSync(path.join(w, '.capyflow/local/install.json')))
  const other = others.length > 0
  const sharedHooks = others.some((w) => {
    try {
      return installed(new Repo(w))?.hooks ?? false
    } catch {
      return true
    }
  })
  const excludePath = excludes(r),
    oldExclude = optional(excludePath)
  const start = '# CapyFlow local files',
    end = '# End CapyFlow local files'
  const managedBlock = /# CapyFlow local files\r?\n([\s\S]*?)# End CapyFlow local files\r?\n?/
  const priorBlock = oldExclude?.match(managedBlock)
  const existing = new Set(oldExclude?.replace(managedBlock, '').split(/\r?\n/))
  const kept = new Set(priorBlock?.[1].trim().split(/\r?\n/).filter(Boolean))
  if (!other)
    for (const n of kept) if (n !== '/.capyflow/local/' && (remove || !ignore.has(n))) kept.delete(n)
  if (!remove) for (const n of ignore) if (!existing.has(n)) kept.add(n)
  const blockText = kept.size ? [start, ...kept, end, ''].join('\n') : ''
  if (priorBlock)
    plan(
      excludePath,
      oldExclude,
      oldExclude!.replace(managedBlock, () => blockText),
    )
  else if (blockText)
    plan(
      excludePath,
      oldExclude,
      (oldExclude ?? '') + (oldExclude && !oldExclude.endsWith('\n') ? '\n' : '') + blockText,
    )
  if (custom) warnings.push(`Existing core.hooksPath preserved: ${custom}`)
  else
    for (const name of hooks) {
      const p = hookPath(r, name),
        old = optional(p),
        text = hookText(name)
      if (old !== undefined && old !== text) {
        warnings.push(`Existing hook preserved: ${name}`)
        continue
      }
      if (wantHooks && !remove) plan(p, old, text, true)
      else if (!sharedHooks && prev?.hooks && old === text) plan(p, old, undefined, true)
    }
  const p = r.local('install.json')
  plan(
    p,
    optional(p),
    remove
      ? undefined
      : JSON.stringify(
          {
            version,
            schemaVersion: 1,
            agents,
            language,
            hooks: wantHooks,
            files,
            insertedNewline: [...insertedNewline],
          },
          null,
          2,
        ) + '\n',
  )
  if (opts.apply && writes.length)
    locked(r.shared('install'), () => {
      for (const write of writes) write()
    })
  return {
    action,
    agents,
    language,
    applied: !!opts.apply,
    changes,
    warnings,
    existing: [
      'README.md',
      'docs',
      'package.json',
      'pom.xml',
      'pyproject.toml',
      'AGENTS.md',
      'CLAUDE.md',
    ].filter((p) => fs.existsSync(r.file(p))),
  }
}
