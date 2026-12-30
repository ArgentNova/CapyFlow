import { test, expect } from 'vitest'
import { spawn } from 'node:child_process'
import { stripVTControlCharacters } from 'node:util'
import fs from 'node:fs'
import { fixture, cli, testCli, managed } from './support.js'
import { draft, lifecycle, load } from '../src/workflow.js'

async function setupPrompt(root: string, chinese: boolean, approve: boolean) {
  const prompts = [
    'Language / 语言',
    chinese ? '选择接入的 Agent' : 'Connect agents',
    chinese ? '应用以上变更？' : 'Apply these changes?',
  ]
  const input = [chinese ? '\x1b[A\r' : '\r', '\r', approve ? 'y' : 'n']
  await interact(root, [], prompts, input)
}

async function interact(
  root: string,
  args: string[],
  prompts: string[],
  input: string[],
  beforeInput?: () => void,
  expected = 0,
) {
  const proc = spawn(
    process.execPath,
    ['--import', new URL('../tests/terminal.mjs', import.meta.url).href, testCli, ...args],
    { cwd: root, env: { ...process.env, LANG: 'en_US.UTF-8', CI: 'false' }, timeout: 15000 },
  )
  let transcript = '',
    i = 0
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (chunk) => {
    transcript += chunk
    if (i < prompts.length && stripVTControlCharacters(transcript).includes(prompts[i])) {
      beforeInput?.()
      proc.stdin.write(input[i++])
      if (i === prompts.length) proc.stdin.end()
    }
  })
  proc.stderr.on('data', (s) => {
    transcript += s
  })
  const code = await new Promise<number | null>((resolve, reject) => {
    proc.on('close', resolve)
    proc.on('error', reject)
  })
  expect(code, stripVTControlCharacters(transcript).slice(-700)).toBe(expected)
  expect(i).toBe(prompts.length)
  return stripVTControlCharacters(transcript)
}
test('interactive setup: decline English preview, accept Chinese preview, repeat for status', async () => {
  const r = fixture(false, false)
  await setupPrompt(r.root, false, false)
  expect(r.changes()).toHaveLength(0)
  expect(cli(r, 'doctor').data.healthy).toBe(false)
  await setupPrompt(r.root, true, true)
  expect(cli(r, 'doctor').data).toMatchObject({ healthy: true, problems: [] })
  expect(cli(r).data).toMatchObject({ head: null, selected: null })
  expect(cli(r, 'init').data.changes).toEqual([])
  expect(r.changes().map((c) => c.path)).toEqual(['.capyflow/config.yaml'])
})

test('interactive resume: missing selection offers both changes and honors a non-default choice', async () => {
  const r = fixture()
  const first = managed(r)
  lifecycle(r, 'pause')
  const second = draft(r, 'invoice', 'Invoice', {
    reason: 'Receipts',
    feature: ['invoice'],
    task: ['Check tax'],
    review: 'off',
  }).id
  lifecycle(r, 'pause')
  fs.unlinkSync(r.local('current.json'))
  const { candidates } = cli(r, 'status').data
  expect(candidates.map((c: { id: string }) => c.id).sort()).toEqual([first, second].sort())
  const saved = load(r, candidates[0].id).raw
  const output = await interact(r.root, ['resume'], ['Choose a change to resume'], ['\x1b[B\r'])
  for (const id of [first, second]) expect(output).toContain(id)
  expect(cli(r, 'status').data).toMatchObject({ selected: candidates[1].id, state: { paused: false } })
  expect(load(r, candidates[0].id).raw).toBe(saved)
})

test('interactive resume rejects a same-commit branch switch while the picker is open', async () => {
  const r = fixture()
  const id = managed(r)
  lifecycle(r, 'pause')
  const before = load(r).raw
  fs.unlinkSync(r.local('current.json'))
  const output = await interact(
    r.root,
    ['resume'],
    ['Choose a change to resume'],
    ['\r'],
    () => r.git('switch', '-c', 'other'),
    1,
  )
  expect(output).toContain('Workspace mismatch')
  expect(load(r, id).raw).toBe(before)
  expect(fs.existsSync(r.local('current.json'))).toBe(false)
})
