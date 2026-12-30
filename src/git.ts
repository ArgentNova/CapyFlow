import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { digest, ensure, within } from './files.js'

export function run(cwd: string, cmd: string, args: string[], input?: string, env = process.env) {
  const result = spawnSync(cmd, args, {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 90000,
    env,
  })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(
      `${cmd} ${args[0]}: ${result.stderr.trim() || result.stdout.trim() || 'failed'}`.replace(
        /(https?:\/\/)[^\s/]+@/g,
        '$1[redacted]@',
      ),
    )
  return result.stdout
}
export const split0 = (s: string) => s.split('\0').filter(Boolean)
export class Repo {
  root: string
  common: string
  branch: string | null
  head: string | null
  private readonly offline: boolean
  constructor(cwd = process.cwd(), offline = false) {
    this.offline = offline
    this.root = fs.realpathSync(run(cwd, 'git', ['rev-parse', '--show-toplevel']).trimEnd())
    this.common = fs.realpathSync(
      this.git('rev-parse', '--path-format=absolute', '--git-common-dir').trimEnd(),
    )
    this.branch = this.tryGit('symbolic-ref', '--short', '-q', 'HEAD') || null
    this.head = this.tryGit('rev-parse', '--verify', 'HEAD') || null
  }
  git(...args: string[]) {
    // Older Git ignores GIT_NO_LAZY_FETCH. Deny all Git transports as a fallback.
    const env = this.offline
      ? { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0', GIT_ALLOW_PROTOCOL: '' }
      : process.env
    return run(this.root, 'git', args, undefined, env)
  }
  tryGit(...args: string[]) {
    try {
      return this.git(...args).trimEnd()
    } catch {
      return undefined
    }
  }
  file(rel: string) {
    return within(this.root, rel)
  }
  local(rel: string) {
    return this.file('.capyflow/local/' + rel)
  }
  shared(rel: string) {
    return within(this.common, 'capyflow/' + rel)
  }
  rev(ref: string) {
    return this.git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).trim()
  }
  tree(ref: string) {
    return this.git('rev-parse', '--verify', '--end-of-options', `${ref}^{tree}`).trim()
  }
  changes() {
    return split0(this.git('status', '--porcelain=v1', '--no-renames', '--untracked-files=all', '-z')).map(
      (s) => ({ index: s[0], work: s[1], path: s.slice(3) }),
    )
  }
  worktrees() {
    return split0(this.git('worktree', 'list', '--porcelain', '-z'))
      .filter((s) => s.startsWith('worktree '))
      .map((s) => path.resolve(s.slice(9)))
  }
  // Represent content, not commit identity. Never stage files or write temporary blobs just to inspect a workspace.
  snapshot(ref = 'WORK') {
    const files = new Map<string, string>()
    const index = ref === 'INDEX'
    if (index || ref !== 'WORK' || this.head) {
      const rows = index
        ? this.git('ls-files', '--stage', '-z')
        : this.git('ls-tree', '-rz', ref === 'WORK' ? 'HEAD' : this.tree(ref))
      for (const row of split0(rows)) {
        const tab = row.indexOf('\t'),
          head = row.slice(0, tab).split(' ')
        if (index) ensure(head[2] === '0', 'Unmerged index')
        files.set(row.slice(tab + 1), head[0] + ':' + head[index ? 1 : 2])
      }
    }
    if (ref === 'WORK') {
      const changes = this.changes()
      const indexedModes = new Map<string, string>()
      if (process.platform === 'win32' && changes.some((c) => c.index !== ' ' && c.index !== '?')) {
        for (const row of split0(this.git('ls-files', '--stage', '-z')))
          indexedModes.set(row.slice(row.indexOf('\t') + 1), row.split(' ')[0])
      }
      const changedFiles: { name: string; mode: string }[] = []
      for (const change of changes) {
        const name = change.path
        ensure(
          ![change.index, change.work].includes('U') && !['AA', 'DD'].includes(change.index + change.work),
          'Unmerged index',
        )
        const file = this.file(name),
          stat = fs.lstatSync(file, { throwIfNoEntry: false })
        if (!stat) {
          files.delete(name)
          continue
        }
        ensure(stat.isFile(), `Review submodule separately: ${name}`)
        const mode =
          process.platform === 'win32'
            ? (indexedModes.get(name) ?? files.get(name)?.split(':')[0] ?? '100644')
            : stat.mode & 0o111
              ? '100755'
              : '100644'
        changedFiles.push({ name, mode })
      }
      // Bound argv length on Windows, keeping path-specific Git clean filters and line endings.
      for (let start = 0; start < changedFiles.length;) {
        let end = start,
          size = 0
        while (end < changedFiles.length && size + changedFiles[end].name.length < 16000) {
          size += changedFiles[end++].name.length + 4
        }
        ensure(end > start, 'Path exceeds command line limit')
        const batch = changedFiles.slice(start, end)
        const ids = this.git('hash-object', '--', ...batch.map((f) => f.name))
          .trim()
          .split(/\r?\n/)
        ensure(ids.length === batch.length, 'Changed files could not be hashed')
        batch.forEach(({ name, mode }, i) => files.set(name, mode + ':' + ids[i]))
        start = end
      }
    }
    return digest([...files.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  }
}
