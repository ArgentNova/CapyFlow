// Shared Windows host runner. The calling fixture gates model access with --live.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function launchHost({ root, cwd, name, oc, env, run, save }, trace, prompt, allowed, phase) {
  const metadata = { phase, prompt, allowed, directory: cwd }
  assert.ok(!existsSync(trace))
  if (oc) {
    const api = (op, ...args) => run('opencode', 'api', op, ...args)
    const permissions = [
      ...['shell', 'edit', 'subagent', 'question'].map((action) => ({
        action,
        resource: '*',
        effect: 'deny',
      })),
      ...allowed.map((resource) => ({ action: 'shell', resource, effect: 'allow' })),
    ]
    const session = JSON.parse(
      api(
        'session.create',
        '--data',
        JSON.stringify({
          title: `CapyFlow ${phase} ${name}`,
          location: { directory: cwd },
          permissions,
        }),
      ),
    ).data
    const params = ['--param', 'sessionID=' + session.id]
    console.log(session.id)
    api('session.prompt', ...params, '--data', JSON.stringify({ text: prompt }))
    api('experimental.session.wait', ...params)
    const events = JSON.parse(api('session.context', ...params)).data
    const replies = events.filter((m) => m.type === 'assistant')
    const calls = replies
      .flatMap((m) => m.content)
      .filter((t) => t.name)
      .map((t) => ({
        tool: t.name,
        command: t.state.input.command,
        status: t.state.status,
        error: t.state.error,
      }))
    save(trace, {
      ...metadata,
      session: session.id,
      model: replies[0].model.id,
      outcome: events.at(-1).outcome,
      files: replies.flatMap((m) => m.snapshot.files),
      calls,
      result: replies.at(-1).content.at(-1).text,
    })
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
      '2',
      '--permission-mode',
      'dontAsk',
      '--tools',
      'Read,Skill,Bash',
      '--allowedTools',
      'Read',
      'Skill',
      ...allowed.map((cmd) => `Bash(${cmd})`),
      '--output-format',
      'stream-json',
    ]
    const output = execFileSync('cmd.exe', args, {
      cwd,
      input: prompt,
      encoding: 'utf8',
      env: { ...env, Path: join(root, 'tools/node_modules/.bin') + ';' + env.Path },
      timeout: 150000,
      maxBuffer: 10_000_000,
    })
    const events = output
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line))
    const end = events.at(-1)
    const calls = new Map()
    for (const e of events)
      for (const part of e.message?.content ?? []) {
        if (part.type === 'tool_use') calls.set(part.id, { tool: part.name, command: part.input.command })
        if (part.type === 'tool_result' && calls.has(part.tool_use_id))
          calls.get(part.tool_use_id).status = part.is_error ? 'error' : 'completed'
      }
    save(trace, {
      ...metadata,
      session: end.session_id,
      outcome: end.subtype,
      calls: [...calls.values()],
      denied: end.permission_denials.map((x) => x.tool_input.command),
      result: end.result,
    })
  }
}
