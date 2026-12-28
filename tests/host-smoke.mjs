// Verify host discovery using a local fixture response. No external inference or tool calls.
import { createServer } from 'node:http'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
assert.ok(process.argv[2], 'Supply an installed test repository')
const cwd = resolve(process.argv[2])
for (const domain of ['skill', 'plugin', 'agent']) {
  const discover = () =>
    JSON.parse(
      execFileSync('opencode', ['api', domain + '.list', '--param', 'location[directory]=' + cwd], {
        cwd,
        encoding: 'utf8',
        maxBuffer: 10_000_000,
      }),
    )
  // A cold host can return built-ins before it registers project integrations.
  const expected = domain === 'agent' ? 3 : 1
  const probe = () => discover().data.filter((x) => x.id.startsWith('capyflow'))
  let matched = probe()
  for (const ms of [250, 750, 1500]) {
    if (matched.length >= expected) break
    console.log(`OpenCode ${domain}: found ${matched.length}/${expected}; retrying in ${ms} ms`)
    await delay(ms)
    matched = probe()
  }
  console.log(
    'OpenCode',
    domain,
    matched.map((x) => [x.id, x.state?.status ?? x.mode ?? 'found']),
  )
  assert.equal(matched.length, expected)
  if (domain === 'plugin') assert.equal(matched[0].state.status, 'active')
  if (domain === 'agent')
    for (const agent of matched) {
      assert.equal(agent.mode, 'subagent')
      for (const action of ['edit', 'shell', 'subagent'])
        assert.equal(
          agent.permissions.filter((rule) => rule.action === action && rule.resource === '*').at(-1)
            ?.effect,
          'deny',
        )
    }
}
let loaded = false
const server = createServer(async (req, res) => {
  let text = ''
  for await (const c of req) text += c
  if (!req.url.startsWith('/v1/messages')) {
    res.writeHead(404).end()
    return
  }
  const body = JSON.parse(text)
  loaded ||= JSON.stringify(body.messages).includes('Select by impact')
  const message = {
    id: 'msg_fixture',
    type: 'message',
    model: body.model,
    role: 'assistant',
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  }
  if (!body.stream) {
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ ...message, content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }))
    return
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  for (const event of [
    { type: 'message_start', message },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'ok' } },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 1 },
    },
    { type: 'message_stop' },
  ])
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
  res.end()
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const dir = mkdtempSync(join(tmpdir(), 'cf-host-'))
try {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/ANTHROPIC|CLAUDE|TOKEN|SECRET|API_KEY/i.test(k)),
  )
  const proc = spawn(
    'cmd.exe',
    [
      '/d',
      '/c',
      'claude.cmd',
      '-p',
      '--no-session-persistence',
      '--setting-sources',
      'project',
      '--tools',
      '',
      '--strict-mcp-config',
    ],
    {
      cwd,
      env: {
        ...env,
        CLAUDE_CONFIG_DIR: dir,
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`,
        ANTHROPIC_API_KEY: 'local-test-only',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
        DISABLE_AUTOUPDATER: '1',
      },
      timeout: 30000,
      stdio: ['pipe', 'ignore', 'pipe'],
    },
  )
  proc.stdin.end('/capyflow status')
  proc.stderr.on('data', () => {})
  const [code] = await once(proc, 'close')
  console.log('Claude Code local fixture: exit', code, 'Skill expanded:', loaded)
  assert.equal(code, 0)
  assert.equal(loaded, true)
} finally {
  server.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
