// Explicit live test. Only answer the synthetic retention question in the isolated draft.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { join, resolve } from 'node:path'

const [, , directory, mode, consent] = process.argv
assert.equal(consent, '--live')
assert.ok(['native', 'text'].includes(mode))
const root = resolve(directory),
  cwd = join(root, 'claude-choices')
const before = JSON.parse(readFileSync(cwd + '.json', 'utf8'))
const check = () =>
  assert.deepEqual(
    JSON.parse(
      execFileSync(
        process.execPath,
        [join(root, 'tools/node_modules/capyflow/dist/cli.mjs'), 'status', '--json'],
        { cwd },
      ),
    ),
    before,
  )
assert.equal(before.checkpoint, 'confirm')
check()
const native = mode === 'native'
const proc = spawn(
  'cmd.exe',
  [
    '/d',
    '/c',
    'claude.cmd',
    '-p',
    '--verbose',
    '--no-session-persistence',
    '--strict-mcp-config',
    '--max-budget-usd',
    '2',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--permission-prompt-tool',
    'stdio',
    '--tools',
    native ? 'Skill,Read,Bash,AskUserQuestion' : 'Skill,Read,Bash',
    '--allowedTools',
    'Skill',
    'Read',
    'Bash(capyflow status --json)',
  ],
  {
    cwd,
    env: { ...process.env, Path: join(root, 'tools/node_modules/.bin') + ';' + process.env.Path },
    timeout: 130000,
    stdio: ['pipe', 'pipe', 'inherit'],
  },
)
const send = (message) => proc.stdin.write(JSON.stringify(message) + '\n')
const ask = (content) => send({ type: 'user', message: { role: 'user', content } })
const trace = []
let answered = false,
  done = false
ask(
  `Use the installed capyflow Skill and capyflow status --json. Discussion only. For the selected export draft ask me to choose retention: 24 hours or 72 hours. ${native ? 'Use the native AskUserQuestion tool.' : 'Text-only client without native choices.'} Recommend 24 hours for cost, then wait. After my choice only echo the selected duration, change ID and delivery stop. No writes, confirmation, delegation or delivery. English, under 70 words.`,
)
try {
  for await (const line of createInterface({ input: proc.stdout })) {
    const event = JSON.parse(line)
    if (event.type === 'assistant')
      for (const m of event.message.content)
        if (m.type === 'tool_use')
          trace.push({ tool: m.name, command: m.input?.command, skill: m.input?.skill })
    if (event.type === 'control_request') {
      const { request, request_id } = event
      let response = { behavior: 'deny', message: 'Outside this read-only test.' }
      if (
        native &&
        !answered &&
        request.subtype === 'can_use_tool' &&
        request.tool_name === 'AskUserQuestion'
      ) {
        const { questions } = request.input
        assert.equal(questions.length, 1)
        const [q] = questions
        assert.ok(!q.multiSelect && q.options.some((x) => x.label.includes('24')))
        const label = q.options.find((x) => x.label.includes('72')).label
        check()
        const answers = { [q.question]: label }
        trace.push({ questions, answers })
        response = { behavior: 'allow', updatedInput: { questions, answers } }
        answered = true
      }
      send({ type: 'control_response', response: { subtype: 'success', request_id, response } })
    }
    if (event.type === 'result') {
      trace.push({ result: event.result })
      console.log(event.result)
      assert.equal(event.is_error, false)
      check()
      if (!native && !answered) {
        assert.match(event.result, /1[.)].*24.*\n[\s\S]*2[.)].*72/)
        answered = true
        ask('2')
      } else {
        assert.ok(answered)
        assert.match(event.result, /72/)
        assert.ok(event.result.includes(before.selected) && event.result.includes('development'))
        assert.ok(
          trace.some((t) => t.skill === 'capyflow') &&
            trace.some((t) => t.command === 'capyflow status --json'),
        )
        done = true
        proc.stdin.end()
      }
    }
  }
  assert.ok(done, 'Missing completed answer')
} finally {
  if (!done) proc.stdin.end()
  console.log(trace.filter((x) => x.tool).map((x) => x.command ?? x.tool))
  writeFileSync(join(root, `claude-${mode}-${Date.now()}.json`), JSON.stringify({ done, trace }, null, 2))
}
