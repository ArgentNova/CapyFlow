import os from 'node:os'
import { z } from 'zod'
import { stringify } from 'yaml'
import { atomic, optional, yaml, within } from './files.js'
import fs from 'node:fs'
import type { Repo } from './git.js'

export const languages = z.enum(['en', 'zh-CN'])
export const host = z.enum(['opencode', 'claude-code', 'codex'])
const version = z.literal(1)
const personal = z.strictObject({
  version,
  language: languages.optional(),
  agent: z.strictObject({ preferred: host }).optional(),
  review: z.strictObject({ enabled: z.boolean() }).optional(),
  git: z.strictObject({ commitLanguage: languages }).optional(),
})
const branches = z.array(z.string().min(1))
const project = z.strictObject({
  version,
  review: z
    .strictObject({
      enabled: z.boolean().optional(),
      maxRounds: z.number().int().min(1).max(3).optional(),
      required: z.boolean().optional(),
      allowException: z.boolean().optional(),
    })
    .optional(),
  git: z
    .strictObject({
      commitTrailer: z.boolean().optional(),
      protectedBranches: branches.optional(),
      requireReview: branches.optional(),
    })
    .optional(),
  crossCheck: z
    .strictObject({
      enabled: z.boolean().optional(),
      required: z.boolean().optional(),
      requireRemote: z.boolean().optional(),
      maintenance: branches.optional(),
    })
    .optional(),
  verification: z
    .strictObject({
      test: z.string().optional(),
      lint: z.string().optional(),
      build: z.string().optional(),
      required: z.array(z.string().min(1)).optional(),
    })
    .optional(),
})
const personalPath = () => within(process.env.CAPYFLOW_HOME || os.homedir(), '.capyflow/config.yaml')
export function preferences() {
  return personal.parse(yaml(optional(personalPath()) ?? 'version: 1'))
}
export function configure(
  repo: Repo,
  scope: 'personal' | 'project',
  values: Record<string, unknown>,
  apply: boolean,
) {
  const file = scope === 'personal' ? personalPath() : repo.file('.capyflow/config.yaml')
  const before = optional(file),
    schema = scope === 'personal' ? personal : project
  const prev = schema.parse(yaml(before ?? 'version: 1'))
  const next: Record<string, unknown> = { ...prev }
  for (const [k, v] of Object.entries(values)) {
    next[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(next[k] as object), ...v } : v
  }
  const parsed = schema.parse(next)
  if (apply) atomic(file, stringify(parsed), before)
  return { scope, file, before: prev, after: parsed, applied: apply }
}
export function settings(repo: Repo, commit?: string) {
  const file = '.capyflow/config.yaml'
  const text = commit
    ? repo.git('ls-tree', '--name-only', commit, '--', file)
      ? repo.git('show', `${commit}:${file}`)
      : undefined
    : optional(repo.file(file))
  const user = preferences(),
    p = project.parse(yaml(text ?? 'version: 1'))
  return {
    language: user.language ?? 'en',
    preferred: user.agent?.preferred,
    commitLanguage: user.git?.commitLanguage,
    review: {
      enabled: p.review?.enabled ?? user.review?.enabled,
      required: p.review?.required ?? false,
      maxRounds: p.review?.maxRounds ?? 3,
      ...(p.review?.allowException ? { allowException: true } : {}),
    },
    git: {
      commitTrailer: true,
      protectedBranches: [] as string[],
      requireReview: [] as string[],
      ...p.git,
    },
    crossCheck: {
      enabled: true,
      required: false,
      requireRemote: false,
      maintenance: [] as string[],
      ...p.crossCheck,
    },
    verification: p.verification ?? {},
  }
}
export function discover(repo: Repo) {
  const cfg = settings(repo).verification
  const candidates: Record<string, string> = {}
  const packageText = optional(repo.file('package.json'))
  const has = (name: string) => fs.existsSync(repo.file(name))
  if (packageText) {
    const manifest = JSON.parse(packageText)
    const manager = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : 'npm'
    for (const task of ['test', 'lint', 'build', 'typecheck'])
      if (typeof manifest.scripts?.[task] === 'string') candidates[task] = `${manager} run ${task}`
  }
  if (has('pom.xml')) candidates.test ??= 'mvn test'
  if (has('go.mod')) candidates.test ??= 'go test ./...'
  if (has('Cargo.toml')) candidates.test ??= 'cargo test'
  if (has('pytest.ini') || (has('pyproject.toml') && has('tests'))) candidates.test ??= 'python -m pytest'
  const { required, ...overrides } = cfg
  return { commands: { ...candidates, ...overrides }, required: required ?? [], executed: false }
}
