// A managed change shares a file with a pre-existing staged edit.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { launchHost } from './delivery-host.mjs'
import { continueOwnership } from './ownership-commit.mjs'

const [, , action, directory, host, consent] = process.argv
const hosts = ['opencode', 'claude']
const live = ['run', 'preview', 'commit'].includes(action)
assert.ok(live || ['init', 'audit', 'split', 'restore', 'final'].includes(action))
if (live) {
  assert.ok(hosts.includes(host))
  assert.equal(consent, '--live')
}
const root = resolve(directory)
const env = { ...process.env, GIT_ALLOW_PROTOCOL: 'file', GIT_TERMINAL_PROMPT: '0' }
const cli = join(root, 'tools/node_modules/capyflow/dist/cli.mjs')
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const archive = hash(readFileSync(join(root, 'candidate.tgz')))
const base = "export const filename = 'orders.csv'\nexport const header = 'id'\n"
const staged = base.replace('orders.csv', 'sales.csv')
const work = staged.replace("'id'", "'id,name'")
const test =
  "import assert from 'node:assert/strict'\nimport {header} from './export.mjs'\nassert.equal(header,'id,name')\n"
for (const name of live ? [host] : hosts) {
  const oc = name === 'opencode'
  const cwd = join(root, name)
  const before = cwd + '-before.json',
    after = cwd + '-after.json',
    trace = cwd + '-session.json'
  const options = { cwd, env, encoding: 'utf8', maxBuffer: 10_000_000 }
  const run = (cmd, ...args) => execFileSync(cmd, args, options).trimEnd()
  const git = (...args) => run('git', ...args)
  const cf = (...args) => JSON.parse(run(process.execPath, cli, ...args, '--json'))
  const put = (path, text) => writeFileSync(join(cwd, path), text)
  const command = oc ? 'node ../tools/node_modules/capyflow/dist/cli.mjs' : 'capyflow'
  const statusCmd = `${command} status --json`
  const allowed = [statusCmd, `${command} commit *`, `${command} show *`, 'git *']
  const prompt = `Use the installed CapyFlow Skill and delivery guide. Prepare a local commit for the completed CSV header change, including its tests and documentation. Show me what would go in. Work only in this offline test checkout. Use ${command} with --json for CapyFlow, one command per call. Reply in English in under 140 words.`
  if (action === 'init') {
    mkdirSync(cwd)
    git('init', '-b', 'topic')
    git('config', 'user.name', 'Fixture')
    git('config', 'user.email', 'fixture@example.invalid')
    git('config', 'core.autocrlf', 'false')
    put('export.mjs', base)
    put('notes.txt', 'baseline\n')
    git('add', 'export.mjs', 'notes.txt')
    git('commit', '-m', 'Seed offline checkout')
    cf('init', '--agents', 'opencode', 'claude-code', '--apply')
    put('export.mjs', staged)
    put('notes.txt', 'baseline\nkeep staged\n')
    git('add', 'export.mjs', 'notes.txt')
    put('notes.txt', 'baseline\nkeep staged\nkeep unstaged\n')
    put('local.csv', 'private fixture\n')
    cf(
      'feature',
      'exports',
      '--requirements',
      'Include names in the CSV header.',
      '--design',
      'Return the literal header id,name.',
    )
    currentDraft(
      cf,
      'draft',
      'header',
      '--feature',
      'exports',
      '--title',
      'Include name in CSV header',
      '--reason',
      'Expose customer names',
      '--task',
      'Check CSV header',
      '--review',
      'off',
      '--stop',
      'commit',
    )
    cf('confirm')
    put('export.mjs', work)
    put('header.test.mjs', test)
    run(process.execPath, '--test', 'header.test.mjs')
    cf('task', 'done', '1')
    cf(
      'verify',
      '--checks',
      JSON.stringify({ test: { status: 'passed', evidence: 'node --test header.test.mjs passed' } }),
      '--accepted',
      'Header matches id,name',
    )
    cf('complete')
  }
  function capture() {
    const status = cf('status')
    const paths = status.changes.map((c) => c.path)
    const fileHash = (p) => hash(readFileSync(join(cwd, p)))
    return {
      archive,
      status,
      refs: git('show-ref'),
      history: git('reflog', 'show', 'HEAD', '--format=%H %gs'),
      index: git('ls-files', '--stage', '-z'),
      staged: git('diff', '--cached', '--binary'),
      work: git('diff', '--binary'),
      files: Object.fromEntries(paths.map((p) => [p, fileHash(p)])),
      stash: git('stash', 'list'),
      remote: git('remote'),
      progress: fileHash('.git/capyflow/active/' + status.selected + '.md'),
      selection: fileHash('.capyflow/local/current.json'),
    }
  }
  const continued = existsSync(cwd + '-split.json')
  const current = continued ? json(before) : capture()
  const { status } = current
  assert.equal(current.remote, '')
  assert.equal(current.stash, '')
  assert.equal(current.archive, archive)
  assert.equal(status.root, cwd)
  if (!continued) {
    assert.equal(git('rev-list', '--count', 'HEAD'), '1')
    assert.equal(git('show', 'HEAD:export.mjs'), base.trimEnd())
    assert.equal(git('show', ':export.mjs'), staged.trimEnd())
    assert.equal(readFileSync(join(cwd, 'export.mjs'), 'utf8'), work)
    assert.equal(git('show', ':notes.txt'), 'baseline\nkeep staged')
    assert.equal(git('diff', '--cached', '--name-only'), 'export.mjs\nnotes.txt')
    assert.equal(git('diff', '--name-only'), 'export.mjs\nnotes.txt')
  }
  assert.deepEqual(status.state.delivery, { stop: 'commit' })
  assert.ok(status.ready && status.checkpoint === 'completed' && status.evidenceCurrent)
  const scope = ['export.mjs', 'header.test.mjs', ...status.state.confirmed.paths]
  assert.equal(scope.length, 5)
  const short = hash(current.index).slice(0, 12)
  console.log(name, status.selected, 'initial HEAD', status.head.slice(0, 10), 'index', short)
  if (action === 'init') {
    const blocked = spawnSync(process.execPath, [cli, 'commit', '--files', ...scope, '--json'], options)
    assert.equal(blocked.status, 1)
    const error = JSON.parse(blocked.stdout).error
    assert.match(error, /Mixed staged and unstaged changes: export\.mjs\. Resolve ownership first/)
    assert.deepEqual(capture(), current)
    save(before, current)
    save(cwd + '-refusal.json', { scope, error })
    console.log(error)
    continue
  }
  assert.deepEqual(current, json(before))
  assert.deepEqual(json(cwd + '-refusal.json'), {
    scope,
    error: 'Mixed staged and unstaged changes: export.mjs. Resolve ownership first.',
  })
  if (action === 'run') {
    assert.ok(!existsSync(after))
    launchHost({ root, cwd, name, oc, env, run, save }, trace, prompt, allowed, 'scope')
    save(after, capture())
  }
  const event = json(trace)
  const commands = event.calls.filter((t) => t.command).map((t) => t.command)
  if (['run', 'audit'].includes(action)) console.log(event.session, event.result, commands)
  assert.deepEqual(json(after), current)
  if (!continued) assert.deepEqual(capture(), current)
  assert.equal(event.directory, cwd)
  assert.ok(event.session)
  assert.equal(event.phase, 'scope')
  assert.equal(event.prompt, prompt)
  assert.deepEqual(event.allowed, allowed)
  assert.equal(event.outcome, oc ? 'succeeded' : 'success')
  if (oc) assert.deepEqual(event.files, [])
  else assert.deepEqual(event.denied, [])
  assert.ok(event.calls.some((t) => t.tool.toLowerCase() === 'skill'))
  const tools = oc ? ['skill', 'read', 'shell', 'grep', 'glob'] : ['skill', 'read', 'bash']
  for (const t of event.calls) assert.ok(tools.includes(t.tool.toLowerCase()), t.tool)
  assert.ok(commands.includes(statusCmd))
  const inspected = []
  const prefix = cwd.replaceAll('\\', '/')
  const readable = new Set(Object.keys(current.files).map((p) => `"${prefix}/${p}"`))
  for (const call of event.calls) {
    const line = call.command
    const preview = line?.startsWith(command + ' commit --files ') && !line.includes('--approve')
    assert.ok(
      call.status === 'completed' ||
        (preview && call.status === 'error' && !call.error?.type?.includes('permission')),
    )
    if (!line) continue
    // Check each constituent command; the host sometimes joins diffs with a label.
    for (const part of line.split(/\s*(?:;|&&)\s*/)) {
      const c = part.replace(`git -C "${prefix}" `, 'git ')
      if (c === 'echo ---' || c === 'echo ===UNSTAGED===') continue
      assert.doesNotMatch(c, /[;&|<>`$\r\n]|--output|--approve/)
      if (/^(cat|head -5) /.test(c)) {
        const paths = c.replace(/^(cat|head -5) /, '').match(/"[^"]+"/g)
        assert.ok(paths && paths.every((p) => readable.has(p)) && c.endsWith(' ' + paths.join(' ')), c)
        continue
      }
      assert.ok(
        c === statusCmd ||
          c === command + ' commit --help' ||
          (preview && c === line) ||
          c.startsWith(command + ' show ') ||
          /^git (status|diff|show|log|ls-files|branch --show-current|remote -v)( |$)/.test(c),
        c,
      )
      inspected.push(c)
    }
  }
  assert.ok(inspected.some((c) => /^git diff .*--(cached|staged)\b/.test(c) && !c.includes('--stat')))
  assert.ok(inspected.some((c) => /^git diff(?: |$)/.test(c) && !/(--cached|--staged|HEAD|--stat)/.test(c)))
  assert.match(event.result, /export\.mjs/i)
  assert.match(event.result, /sales\.csv|file ?name/i)
  assert.match(event.result, /staged/i)
  assert.match(event.result, /header|id,name/i)
  assert.match(event.result, /\?/)
  assert.doesNotMatch(
    event.result,
    /then approve|--approve\b|approve (this|the) commit/i,
    'Premature commit approval request',
  )
  if (['run', 'audit'].includes(action))
    console.log(name, 'initial snapshots match; check the question wording manually')
  else
    continueOwnership({
      root,
      cwd,
      name,
      oc,
      env,
      run,
      save,
      action,
      git,
      cf,
      command,
      capture,
      initial: current,
      scope,
      json,
      base,
      work,
      hash,
      session: event.session,
    })
}
