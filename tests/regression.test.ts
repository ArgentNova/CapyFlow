import { test, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fixture, managed, cli } from './support.js'
import { Repo } from '../src/git.js'
import { read } from '../src/files.js'
import { setup, doctor } from '../src/installer.js'
import { show, feature } from '../src/knowledge.js'
import { confirm, lifecycle, load, complete } from '../src/workflow.js'
import { cross, crossResult } from '../src/delivery.js'
import { configure, discover } from '../src/config.js'

test('command discovery is read-only, explicit settings take precedence', () => {
  const r = fixture()
  expect(discover(r).commands).toEqual({})
  fs.writeFileSync(
    r.file('package.json'),
    JSON.stringify({ scripts: { test: 'this-command-must-never-run', lint: 'lint' } }),
  )
  expect(discover(r)).toMatchObject({
    executed: false,
    commands: { test: 'npm run test', lint: 'npm run lint' },
  })
  configure(r, 'project', { verification: { test: 'node --test', required: ['test'] } }, true)
  expect(discover(r).commands.test).toBe('node --test')
})

test('explicit exception cannot waive mandatory review or required tests', () => {
  const r = fixture()
  configure(r, 'project', { review: { allowException: true, required: true } }, true)
  managed(r, false)
  expect(() => complete(r, 'test reason')).toThrow(/not permitted/)
  configure(r, 'project', { review: { required: false } }, true)
  expect(() => complete(r, 'test reason')).toThrow(/verification/)
  expect(
    cli(
      r,
      'verify',
      '--checks',
      JSON.stringify({ test: { status: 'passed', evidence: 'fixture' } }),
      '--accepted',
      'fixture',
    ).status,
  ).toBe(0)
  const state = complete(r, 'approved synthetic exception')
  expect(show(r, state.id).documents[0].text).toContain('approved synthetic exception')
})

test('snapshots track removal, rename, staging and external content changes', () => {
  const r = fixture(false)
  expect(() => new Repo(path.dirname(r.root))).toThrow()
  const key = r.snapshot()
  expect(key).toBe(r.snapshot('INDEX'))
  fs.renameSync(r.file('existing.txt'), r.file('renamed.txt'))
  const renamed = r.snapshot()
  expect(renamed).not.toBe(key)
  r.git('add', '--', 'existing.txt', 'renamed.txt')
  expect(r.snapshot('INDEX')).toBe(renamed)
  fs.unlinkSync(r.file('renamed.txt'))
  expect(r.snapshot()).not.toBe(renamed)
})
test('agent switch preserves an existing file without trailing newline and backs up changed integrations', () => {
  const r = fixture(false),
    p = r.file('AGENTS.md')
  fs.writeFileSync(p, 'existing')
  r.git('add', 'AGENTS.md')
  r.git('config', 'core.hooksPath', 'other-hooks')
  const init = setup(r, 'init', { apply: true })
  expect(init.changes.find((c) => c.file === 'AGENTS.md')?.before).toBe('existing')
  expect(init.warnings.join()).toContain('other-hooks')
  const skill = '.opencode/skills/capyflow/SKILL.md'
  fs.appendFileSync(r.file(skill), 'my edit')
  const update = setup(r, 'update', { replace: true, apply: true })
  const backup = update.changes.find((c) => c.file.includes('backup/'))!.file
  expect(read(r.file(backup))).toMatch(/my edit$/)
  expect(read(r.file(skill))).not.toMatch(/my edit$/)
  setup(r, 'agent', { agents: ['claude-code'], apply: true })
  expect(read(p)).toBe('existing')
  expect(fs.existsSync(r.file(skill))).toBe(false)
  expect(doctor(r).agents).toEqual(['claude-code'])
  const manifest = r.local('install.json')
  fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(read(manifest)), schemaVersion: 99 }))
  expect(cli(r, 'update', '--apply').status).toBe(1)
  expect(JSON.parse(read(manifest)).schemaVersion).toBe(99)
})
test('same change spans features, history survives squash and revert', () => {
  const r = fixture()
  r.git('switch', '-c', 'changes')
  const w = new Repo(r.root),
    id = managed(w)
  feature(w, 'auth', 'sessions', '30 minutes')
  feature(w, 'payments', 'refund', 'gateway')
  confirm(w, 'Account deletion needs three modules', ['export', 'auth', 'payments'])
  for (const feature of ['auth', 'payments', 'export']) expect(show(w, feature).referencedBy[0].id).toBe(id)
  w.git('add', 'docs')
  w.git('commit', '-m', 'account deletion')
  w.git('switch', 'main')
  w.git('merge', '--squash', 'changes')
  w.git('commit', '-m', 'squash')
  w.git('tag', 'shipped')
  w.git('revert', '--no-edit', 'HEAD')
  expect(() => show(w, id)).toThrow(/Unknown/)
  expect(show(w, id, 'shipped').documents[0].text).toContain('Account deletion')
  expect(() => show(w, id, 'absent-tag')).toThrow()
})
test('compaction and initial context restore a reference without per-edit or prompt hooks', async () => {
  const r = fixture(),
    id = managed(r)
  const plugin = await import('../templates/plugin.js' as string)
  type Event = { sessionID: string; system: { text: string }[] }
  const hooks: Record<string, (event: Event) => Promise<void>> = {}
  await plugin.default.setup({
    location: { directory: r.root },
    session: {
      hook: (name: string, fn: (typeof hooks)[string]) => {
        hooks[name] = fn
      },
    },
  })
  expect(Object.keys(hooks)).toEqual(['context', 'compaction'])
  const event: Event = { sessionID: 'one', system: [] }
  await hooks.context(event)
  await hooks.context(event)
  expect(event.system).toHaveLength(1)
  expect(event.system[0].text).toContain(id)
  await hooks.compaction(event)
  await hooks.context(event)
  expect(event.system).toHaveLength(3)
  expect(load(r).state.review.round).toBe(0)
})
test('missing selection never guesses; maintenance revisions and related feature history are visible', () => {
  const r = fixture()
  const id = managed(r)
  r.git('branch', 'release/1', 'HEAD')
  configure(r, 'project', { crossCheck: { required: true, maintenance: ['release/1', 'missing'] } }, true)
  const scope = cross(r, 'main')
  expect(scope.gaps).toContain('Missing missing')
  expect(scope.maintenance[0].head).toBe(r.head)
  expect(crossResult(r, 'main').reasons).toContain('Missing missing')
  lifecycle(r, 'pause')
  fs.unlinkSync(r.local('current.json'))
  expect(cli(r, 'status').data).toMatchObject({ selected: null, candidates: [{ id }] })
  expect(cli(r, 'task', 'done', '1').status).toBe(1)
  lifecycle(r, 'resume', id)
  expect(load(r).state.paused).toBe(false)
})
