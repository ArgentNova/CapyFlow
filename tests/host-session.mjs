// Windows live trials: isolated installation, CLI start log and consecutive turns.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'

export function sessionFixture(actions) {
  const [, , action, directory, arg, consent] = process.argv
  const hosts = ['opencode', 'claude']
  assert.ok(actions.includes(action))
  if (action === 'run') {
    assert.ok(hosts.includes(arg))
    assert.equal(consent, '--live')
  }
  const root = resolve(directory)
  const file = (p) => join(root, p)
  const read = (p) => readFileSync(p, 'utf8')
  const load = (p) => JSON.parse(read(file(p)))
  const save = (p, data) => writeFileSync(file(p), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  const hash = (b) => createHash('sha256').update(b).digest('hex')
  const archive = file('candidate.tgz')
  const sha = hash(readFileSync(archive))
  const modules = file('tools/node_modules')
  const pkg = join(modules, 'capyflow')
  const cli = join(pkg, 'dist/cli.mjs')
  const dep = join(modules, 'commander/index.js')
  const backup = file('original-commander.js')
  const env = {
    ...process.env,
    Path: join(modules, '.bin') + ';' + process.env.Path,
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_TERMINAL_PROMPT: '0',
  }
  const files = () => {
    const tar = (...args) => execFileSync('tar', args)
    const entries = tar('-tf', archive).toString().trim().split(/\r?\n/)
    for (const path of entries) {
      assert.match(path, /^package\//)
      assert.deepEqual(readFileSync(join(pkg, path.slice(8))), tar('-xOf', archive, path))
    }
    return entries.length
  }
  // All installed entry routes (including absolute paths in Git hooks) import Commander.
  // Record no environment, prompts, command arguments beyond the verb, or unrelated processes.
  const probe = `\nimport { appendFileSync as recordStart } from 'node:fs';
if (process.argv[1]?.toLowerCase() === ${JSON.stringify(cli.toLowerCase())}) {
  const {pid,ppid}=process, cwd=process.cwd(), verb=process.argv[2];
  recordStart(${JSON.stringify(file('starts.jsonl'))}, JSON.stringify({at:Date.now(),pid,ppid,cwd,verb})+'\\n');
}\n`
  assert.equal(realpathSync(dep).toLowerCase(), dep.toLowerCase())
  assert.equal(statSync(dep).nlink, 1)
  if (action === 'init') {
    assert.equal(sha, arg)
    for (const name of hosts) assert.ok(!existsSync(file(name)))
    assert.match(read(cli), /from "commander"/)
    assert.ok(!existsSync(join(pkg, 'node_modules/commander')))
    const count = files()
    const before = read(dep)
    writeFileSync(backup, before, { flag: 'wx' })
    save('install.json', {
      root,
      sha,
      count,
      cli: hash(read(cli)),
      dependency: hash(before),
      instrumented: hash(before + probe),
      node: process.version,
    })
    writeFileSync(file('starts.jsonl'), '', { flag: 'wx' })
    writeFileSync(dep, before + probe)
    console.log(count, 'installed package files matched', sha)
  }
  const install = load('install.json')
  assert.equal(sha, install.sha)
  assert.equal(install.root, root)
  assert.equal(hash(read(cli)), install.cli)
  assert.equal(hash(read(backup)), install.dependency)
  const instrumented = hash(read(dep)) === install.instrumented
  if (!instrumented) {
    assert.equal(action, 'audit')
    assert.equal(hash(read(dep)), install.dependency)
    assert.ok(existsSync(file('restored.json')))
  } else assert.equal(read(dep), read(backup) + probe)
  if (action === 'restore') {
    writeFileSync(dep, read(backup))
    assert.equal(hash(read(dep)), install.dependency)
    save('restored.json', {
      sha,
      dependency: hash(read(dep)),
      count: files(),
      log: hash(read(file('starts.jsonl'))),
    })
    console.log('Original Commander restored; frozen package verified')
    process.exit(0)
  }
  if (action === 'audit') {
    assert.equal(files(), install.count)
    if (!instrumented) assert.equal(load('restored.json').log, hash(read(file('starts.jsonl'))))
  }

  return { action, arg, hosts, root, file, read, load, save, hash, sha, env, cli }
}
export async function runTurns({ title, oc, cwd, env, run, allowed, record, prompts, capture, edits }) {
  assert.equal(process.argv[2], 'run')
  assert.equal(process.argv[5], '--live')
  if (oc) {
    const api = (op, ...args) => run('opencode', 'api', op, ...args)
    const permissions = [
      ...['shell', 'question', 'subagent'].map((action) => ({ action, effect: 'deny', resource: '*' })),
      ...allowed.map((resource) => ({ action: 'shell', effect: 'allow', resource })),
      { action: 'edit', resource: '*', effect: edits ? 'allow' : 'deny' },
    ]
    const session = JSON.parse(
      api('session.create', '--data', JSON.stringify({ title, location: { directory: cwd }, permissions })),
    ).data.id
    record('session', { session, permissions })
    const param = ['--param', 'sessionID=' + session]
    let previous = 0
    for (const [i, text] of prompts.entries()) {
      api('session.prompt', ...param, '--data', JSON.stringify({ text }))
      api('experimental.session.wait', ...param)
      const events = JSON.parse(api('session.context', ...param)).data
      const replies = events.filter((e) => e.type === 'assistant')
      const fresh = replies.slice(previous)
      previous = replies.length
      const calls = fresh
        .flatMap((e) => e.content)
        .filter((t) => t.name)
        .map((t) => ({
          tool: t.name,
          status: t.state.status,
          errorType: t.state.error?.type,
          command: t.state.input.command,
          path: t.state.input.path,
        }))
      capture(i, {
        session,
        model: fresh[0].model.id,
        success: events.at(-1).outcome === 'succeeded',
        calls,
        files: fresh.flatMap((e) => e.snapshot.files),
        result: fresh.at(-1).content.at(-1).text,
      })
    }
  } else {
    const args = [
      '/d',
      '/c',
      'claude.cmd',
      '-p',
      '--verbose',
      '--strict-mcp-config',
      '--no-session-persistence',
      '--max-budget-usd',
      '3',
      '--permission-mode',
      'dontAsk',
      '--tools',
      edits ? 'Read,Edit,Skill,Bash' : 'Read,Skill,Bash',
      '--allowedTools',
      'Read',
      ...(edits ? ['Edit'] : []),
      'Skill',
      ...allowed.map((s) => `Bash(${s})`),
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
    ]
    const child = spawn('cmd.exe', args, {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'inherit'],
      timeout: 420000,
    })
    const exited = once(child, 'close')
    const input = (i) =>
      child.stdin.write(
        JSON.stringify({ type: 'user', message: { role: 'user', content: prompts[i] } }) + '\n',
      )
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
    let i = 0,
      model
    const calls = new Map()
    input(0)
    try {
      for await (const line of lines) {
        if (!line.trim()) continue
        const e = JSON.parse(line)
        if (e.type === 'system' && e.subtype === 'init') model = e.model
        for (const p of e.message?.content ?? []) {
          if (p.type === 'tool_use')
            calls.set(p.id, { tool: p.name, command: p.input.command, path: p.input.file_path })
          if (p.type === 'tool_result' && calls.has(p.tool_use_id))
            calls.get(p.tool_use_id).status = p.is_error ? 'error' : 'completed'
        }
        if (e.type !== 'result') continue
        capture(i, {
          session: e.session_id,
          model,
          success: e.subtype === 'success' && !e.is_error,
          denied: e.permission_denials?.length,
          calls: [...calls.values()],
          result: e.result,
        })
        calls.clear()
        if (++i === prompts.length) child.stdin.end()
        else input(i)
      }
    } finally {
      child.stdin.end()
    }
    assert.equal((await exited)[0], 0)
    assert.equal(i, prompts.length)
  }
}
