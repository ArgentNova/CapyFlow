import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { onTestFinished, vi } from 'vitest'
import { Repo, run } from '../src/git.js'
import { setup } from '../src/installer.js'
import { feature } from '../src/knowledge.js'
import { draft, confirm, edit, verify } from '../src/workflow.js'

export function fixture(init = true, baseline = true) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'capy 中文 '))
  vi.stubEnv('CAPYFLOW_HOME', parent)
  vi.stubEnv('GIT_CONFIG_GLOBAL', path.join(parent, 'empty.gitconfig'))
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  onTestFinished(() => fs.rmSync(parent, { force: true, recursive: true, maxRetries: 5, retryDelay: 100 }))
  const root = path.join(parent, 'repo')
  run(parent, 'git', ['init', '-b', 'main', root])
  const r = new Repo(root)
  r.git('config', 'user.name', 'Fixture')
  r.git('config', 'user.email', 'test@example.invalid')
  r.git('config', 'core.autocrlf', 'true')
  if (baseline) {
    fs.writeFileSync(r.file('existing.txt'), 'base\n')
    r.git('add', 'existing.txt')
    r.git('commit', '-m', 'initial')
  }
  if (init) setup(r, 'init', { apply: true, agents: ['opencode', 'claude-code'] })
  return new Repo(root)
}
export const testCli = path.resolve(process.env.CAPYFLOW_TEST_CLI ?? 'dist/cli.mjs')
export function cli(r: Repo, ...args: string[]) {
  const result = spawnSync(process.execPath, [testCli, ...args, '--json'], {
    cwd: r.root,
    encoding: 'utf8',
    env: { ...process.env, CAPYFLOW_HOME: r.common },
  })
  if (result.stderr) throw Error(result.stderr)
  return { status: result.status, data: JSON.parse(result.stdout) }
}
export function managed(r: Repo, review = false) {
  feature(r, 'export', 'Export CSV', 'Background job', true)
  const { id } = draft(r, 'export', 'Support CSV', {
    feature: ['export'],
    task: ['test'],
    reason: 'reports',
    review: review ? 'on' : 'off',
  })
  confirm(r)
  edit(r, (_, tasks) => {
    tasks[0].done = true
  })
  verify(r, { test: 'fixture evidence' }, 'CSV checked')
  return id
}
