// Run against the actual tarball; the temporary npm prefix never modifies the user's global install.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, existsSync, appendFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const parent = mkdtempSync(join(tmpdir(), 'CapyFlow 安装 '))
const tarball = resolve(
  process.argv[2] ?? `capyflow-${JSON.parse(readFileSync('package.json', 'utf8')).version}.tgz`,
)
const prefix = join(parent, 'tools'),
  cwd = join(parent, 'test repo')
const windows = process.platform === 'win32'
const env = {
  ...process.env,
  CAPYFLOW_HOME: parent,
  GIT_CONFIG_GLOBAL: join(parent, 'test.gitconfig'),
  GIT_CONFIG_NOSYSTEM: '1',
  PATH: [join(prefix, windows ? '' : 'bin'), process.env.PATH].join(windows ? ';' : ':'),
}
const options = { cwd, env, encoding: 'utf8', windowsHide: true }
function call(tool, args, code = 0) {
  const result = windows
    ? spawnSync('cmd.exe', ['/d', '/c', tool + '.cmd', ...args], options)
    : spawnSync(tool, args, options)
  assert.equal(result.status, code, result.error?.message ?? result.stderr + result.stdout)
  return result.stdout.trim()
}
const cli = (...args) => JSON.parse(call('capyflow', [...args, '--json']))
const git = (...args) => execFileSync('git', args, options).trim()
const install = (archive) =>
  call('npm', [
    'install',
    '--global',
    '--prefix',
    prefix,
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    archive,
  ])
try {
  execFileSync('git', ['init', '-b', 'main', cwd], { env })
  // Derive an older template and manifest from the packed CLI, never from a published package.
  // GNU tar under Git Bash treats a Windows drive letter in -f as a remote host.
  execFileSync('tar', ['-xzf', '-'], { cwd: parent, input: readFileSync(tarball) })
  const previous = join(parent, 'package'),
    manifest = join(previous, 'package.json')
  assert.ok(existsSync(join(previous, 'docs/commands.en.md')))
  assert.equal(existsSync(join(previous, 'docs/capyflow')), false)
  const oldVersion = '1.0.0-alpha.0'
  writeFileSync(
    manifest,
    JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')), version: oldVersion }),
  )
  appendFileSync(join(previous, 'templates/skill/SKILL.md'), '\nPrevious template.\n')
  options.cwd = previous
  const oldArchive = call('npm', ['pack', '--ignore-scripts', '--silent'])
  install(join(previous, oldArchive))
  assert.equal(call('capyflow', ['--version']), oldVersion)
  const projects = ['first', 'second'].map((name) => join(parent, name))
  const skill = '.opencode/skills/capyflow/SKILL.md'
  const fingerprint = (project) =>
    [skill, '.capyflow/local/install.json', '.git/hooks/pre-commit'].map((file) =>
      readFileSync(join(project, file), 'utf8'),
    )
  for (const root of projects) {
    execFileSync('git', ['init', '-b', 'main', root], { env })
    options.cwd = root
    cli('init', '--apply')
  }
  appendFileSync(join(projects[1], skill), 'local customization\n')
  const before = projects.map(fingerprint)
  options.cwd = cwd
  install(tarball)
  assert.deepEqual(projects.map(fingerprint), before)
  options.cwd = projects[0]
  assert.equal(cli('doctor').healthy, false)
  assert.ok(cli('update').changes.some((item) => item.file === skill))
  assert.deepEqual(projects.map(fingerprint), before)
  cli('update', '--apply')
  assert.equal(cli('doctor').healthy, true)
  assert.ok(!fingerprint(projects[0])[0].includes('Previous template.'))
  cli('uninstall', '--apply')
  assert.equal(existsSync(join(projects[0], skill)), false)
  assert.deepEqual(fingerprint(projects[1]), before[1])
  options.cwd = cwd
  const version = call('capyflow', ['--version'])
  assert.equal(version, JSON.parse(readFileSync('package.json', 'utf8')).version)
  assert.ok(cli('--help').text.includes('status'))
  assert.ok(JSON.parse(call('capyflow', ['unknown', '--json'], 1)).error)
  for (const lang of ['en', 'zh-CN']) {
    assert.equal(cli('config', '--lang', lang).review.maxRounds, 3)
    assert.equal(cli('init', '--lang', lang).applied, false)
    assert.equal(git('status', '--porcelain'), '')
  }
  cli('init', '--agents', 'opencode', 'claude-code', '--lang', 'zh-CN', '--apply')
  assert.deepEqual(cli('init').changes, [])
  assert.equal(cli('doctor').healthy, true)
  let references = 0
  for (const host of ['.claude', '.opencode']) {
    const base = join(cwd, host, 'skills', 'capyflow')
    const main = readFileSync(join(base, 'SKILL.md'), 'utf8')
    assert.match(main, /`checkpoint: complete` means finalization is still pending/)
    assert.match(main, /`capyflow complete --json`.*`capyflow status --json`/)
    assert.match(main, /`checkpoint: completed` and `ready: true`/)
    const links = new Set([...main.matchAll(/\]\((references\/[^)]+\.md)\)/g)].map((m) => m[1]))
    assert.equal(links.size, 7)
    assert.ok(links.has('references/workspace.md'))
    for (const ref of links) assert.ok(readFileSync(join(base, ref), 'utf8').trim().length > 100)
    references += links.size
    const delivery = readFileSync(join(base, 'references/delivery.md'), 'utf8')
    assert.match(delivery, /ask which belong to this change\. Stop there\. Preserve the index and worktree/)
    assert.match(delivery, /fresh CLI preview before requesting approval/)
    assert.match(delivery, /host denies execution/)
    assert.match(delivery, /stop: push`, end with the pending push/)
  }
  assert.equal(cli('status').head, null)
  git('add', '.capyflow/config.yaml')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'config')
  assert.equal(git('status', '--porcelain'), '')
  cli('uninstall', '--apply')
  assert.equal(existsSync(join(cwd, '.git', 'hooks', 'pre-commit')), false)
  assert.equal(git('status', '--porcelain'), '')
  console.log({
    node: process.version,
    version,
    sha256: createHash('sha256').update(readFileSync(tarball)).digest('hex'),
    globalPrefix: 'isolated',
    upgradedFromFixture: oldVersion,
    preservedSecondProject: true,
    references,
    offlineHook: true,
    clean: true,
  })
} finally {
  rmSync(parent, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
