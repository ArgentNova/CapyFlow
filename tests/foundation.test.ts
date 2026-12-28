import { test, expect } from 'vitest'
import fs from 'node:fs'
import { atomic, locked, front, markdown, newId, resolveId, read, within } from '../src/files.js'
import { Repo, run } from '../src/git.js'
import { cli, fixture } from './support.js'
import { setup, doctor } from '../src/installer.js'

test('files: body preservation, invalid YAML, paths, collisions and ambiguous short codes', () => {
  const body = '\r\n# 标题\r\n\r\n---\r\n'
  expect(front(markdown({ id: 'x' }, body)).body).toBe(body)
  expect(() => front('---\n: [\n---\n')).toThrow()
  expect(() => front('missing')).toThrow()
  expect(() => within('.', '../unexpected')).toThrow()
  const first = newId('CF', [], () => 0)
  expect(() => newId('CF', [first], () => 0)).toThrow(/collision/)
  let n = 0
  expect(newId('CF', [first], () => (n++ < 6 ? 0 : 1))).toMatch(/-BBBBBB$/)
  expect(() => resolveId('AAAAAA', [first, first.replace('CF', 'ADR')])).toThrow(/Ambiguous/)
})
test('CLI contract, unborn repository, no project changes on preview', () => {
  const r = fixture(false, false)
  expect(r.head).toBeNull()
  expect(r.branch).toBe('main')
  expect(cli(r, '--version').data.text).toMatch(/^1\./)
  expect(cli(r, '--help').data.text).toContain('status')
  expect(cli(r, 'unknown').status).toBe(1)
  expect(cli(r, 'init', '--lang', 'zh-CN').data.language).toBe('zh-CN')
  expect(r.changes()).toEqual([])
  expect(cli(r, 'init', '--apply').status).toBe(0)
  expect(cli(r, 'status').data.selected).toBeNull()
  expect(cli(r, 'init').data.changes).toEqual([])
  expect(() => run(r.root, 'missing-capyflow-binary', [])).toThrow()
})
test('local locks, stale writers, interrupted writes and detached checkout', () => {
  const r = fixture(false),
    p = r.file('existing.txt'),
    old = read(p)
  expect(() => locked(p, () => atomic(p, 'x', old))).toThrow()
  expect(() => atomic(p, 'x', 'stale')).toThrow(/Concurrent/)
  expect(read(p)).toBe(old)
  r.git('switch', '--detach')
  expect(new Repo(r.root).branch).toBeNull()
})
test('configuration validates scope and never runs project test commands', () => {
  const r = fixture()
  const set = (data: object, ...args: string[]) =>
    cli(r, 'config', '--set', JSON.stringify(data), '--apply', ...args)
  expect(set({ review: { enabled: true }, language: 'zh-CN' }, '--personal').status).toBe(0)
  expect(
    set({ review: { enabled: false, maxRounds: 2 }, verification: { test: 'touch unsafe' } }).status,
  ).toBe(0)
  expect(cli(r, 'config').data).toMatchObject({
    review: { enabled: false, maxRounds: 2 },
    language: 'zh-CN',
  })
  expect(set({ version: 2 }).status).toBe(1)
  expect(set({ permissions: { all: true } }).status).toBe(1)
  expect(fs.existsSync(r.file('unsafe'))).toBe(false)
})
test('setup preserves existing hooks, edited skills and original instructions', () => {
  const r = fixture(false),
    p = r.file('AGENTS.md'),
    hook = r.common + '/hooks/pre-commit'
  fs.writeFileSync(p, 'user\n')
  fs.writeFileSync(hook, '#!/bin/sh\nexit 0\n')
  const plan = setup(r, 'init', { apply: true })
  expect(plan.warnings.join()).toContain('pre-commit')
  const skill = r.file('.opencode/skills/capyflow/SKILL.md')
  fs.appendFileSync(skill, 'local')
  expect(doctor(r).healthy).toBe(false)
  expect(setup(r, 'update', { apply: true }).warnings.join()).toContain('SKILL')
  setup(r, 'uninstall', { apply: true })
  expect(read(skill)).toMatch(/local$/)
  expect(read(p)).toBe('user\n')
  expect(read(hook)).toContain('exit 0')
  expect(read(r.file('.capyflow/config.yaml'))).toContain('version: 1')
})
