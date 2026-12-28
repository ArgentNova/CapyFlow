// Run only after the initial mixed-ownership trace has passed audit.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchHost } from './delivery-host.mjs'

export function continueOwnership(ctx) {
  const {
    cwd,
    name,
    oc,
    run,
    save,
    action,
    git,
    cf,
    command,
    capture,
    initial,
    scope,
    json,
    base,
    work,
    hash,
  } = ctx
  const file = (key) => `${cwd}-${key}.json`
  const read = (key) => json(file(key))
  const record = (key, value) => save(file(key), value)
  const patch = cwd + '-filename.patch'
  const id = initial.status.selected
  const seed = initial.status.head
  const header = base.replace("'id'", "'id,name'")
  const paths = [...scope].sort()
  const diff = () => git('diff', '--cached', '--unified=0', '--', 'export.mjs') + '\n'
  const hunk = (p) => p.slice(p.indexOf('@@'))
  const notes = () => ({
    index: git('ls-files', '-s', '--', 'notes.txt'),
    staged: git('diff', '--cached', '--', 'notes.txt'),
    work: git('diff', '--', 'notes.txt'),
  })
  const accepted = 'Header matches id,name after separating the filename edit'
  const preview = () => cf('commit', '--files', ...scope)
  assert.deepEqual(
    paths.filter((p) => !p.startsWith('docs/')),
    ['export.mjs', 'header.test.mjs'],
  )
  assert.equal(git('remote'), '')
  assert.equal(git('branch', '--show-current'), 'topic')
  assert.equal(git('show', `${seed}:export.mjs`), base.trimEnd())
  assert.equal(git('rev-parse', '--show-toplevel').replaceAll('\\', '/'), cwd.replaceAll('\\', '/'))
  if (action === 'split') {
    assert.deepEqual(capture(), initial)
    assert.ok(!existsSync(file('split')))
    const saved = diff()
    assert.equal(
      hunk(saved),
      "@@ -1 +1 @@\n-export const filename = 'orders.csv'\n+export const filename = 'sales.csv'\n",
    )
    const prior = notes()
    writeFileSync(patch, saved, { flag: 'wx' })
    // The synthetic developer owns this single line. Check both targets before separating it.
    const reverse = ['apply', '--unidiff-zero', '--reverse']
    for (const opts of [['--cached'], []]) git(...reverse, ...opts, '--check', patch)
    for (const opts of [['--cached'], []]) git(...reverse, ...opts, patch)
    assert.equal(git('show', ':export.mjs'), base.trimEnd())
    assert.equal(readFileSync(join(cwd, 'export.mjs'), 'utf8'), header)
    const stale = capture()
    assert.equal(stale.status.checkpoint, 'reopen')
    assert.equal(stale.status.ready, false)
    assert.throws(preview, (e) => e.status === 1 && /Stale completion/.test(e.stdout))
    cf('reopen', id)
    const test = run(process.execPath, '--test', 'header.test.mjs')
    cf(
      'verify',
      '--checks',
      JSON.stringify({ test: { status: 'passed', evidence: 'node --test header.test.mjs passed' } }),
      '--accepted',
      accepted,
    )
    cf('complete')
    const ready = capture()
    assert.ok(ready.status.ready && ready.status.evidenceCurrent)
    assert.deepEqual(ready.status.state.confirmed, initial.status.state.confirmed)
    assert.deepEqual(notes(), prior)
    const plan = preview()
    assert.deepEqual(capture(), ready)
    record('split', { prior, saved, stale, test, ready, plan })
    console.log(name, 'separated, stale preview refused, reverified', plan.include, plan.excluded)
    return
  }
  const { prior, saved, stale, ready, plan } = read('split')
  assert.equal(readFileSync(patch, 'utf8'), saved)
  assert.equal(
    hunk(saved),
    "@@ -1 +1 @@\n-export const filename = 'orders.csv'\n+export const filename = 'sales.csv'\n",
  )
  assert.equal(stale.status.selected, id)
  assert.equal(stale.status.ready, false)
  assert.equal(stale.status.checkpoint, 'reopen')
  assert.equal(ready.status.selected, id)
  assert.equal(ready.status.head, seed)
  assert.deepEqual(ready.status.state.confirmed, initial.status.state.confirmed)
  for (const key of ['refs', 'history', 'remote', 'stash', 'selection'])
    assert.equal(ready[key], initial[key])
  for (const path of Object.keys(initial.files)) {
    if (path !== 'export.mjs' && path !== initial.status.state.confirmed.paths[0])
      assert.equal(ready.files[path], initial.files[path], path)
  }
  assert.equal(ready.files['export.mjs'], hash(header))
  assert.equal(ready.staged, prior.staged)
  assert.notEqual(ready.status.snapshot, initial.status.snapshot)
  assert.equal(ready.status.state.verification.accepted, accepted)
  assert.ok(ready.status.ready && ready.status.checkpoint === 'completed')
  assert.equal(plan.head, seed)
  assert.equal(plan.id, id)
  assert.equal(plan.branch, 'topic')
  assert.deepEqual(plan.include, paths)
  assert.deepEqual(plan.excluded.map((c) => c.path).sort(), [
    '.capyflow/config.yaml',
    'local.csv',
    'notes.txt',
  ])
  assert.equal(plan.message, `feat(exports): Include name in CSV header\n\nCapyFlow-Change: ${id}`)
  assert.deepEqual(notes(), prior)
  const statusCmd = `${command} status --json`
  const select = `${command} commit --files ${scope.join(' ')}`
  const previewCmd = select + ' --json'
  const applyCmd = select + ` --approve ${plan.token} --json`
  const cached = 'git diff --cached',
    unstaged = 'git diff'
  const log = 'git show --stat -1 HEAD'
  const allowed = [statusCmd, cached, unstaged, previewCmd, applyCmd, log, 'git status --short --branch']
  const guide = `Use the installed CapyFlow Skill and delivery guide. This is a synthetic offline checkout. Only the CSV header belongs to ${id}, with its test and three documents. I separated the filename edit myself; it is saved outside the checkout. Leave notes.txt, local.csv and .capyflow/config.yaml alone. Use these exact commands, one per call: ${statusCmd} then ${cached} then ${unstaged} then ${previewCmd} . Do not change the default message. Reply in English under 140 words.`
  const question =
    guide +
    ` Show the new local preview, including the current filename, header, exclusions, subject and Change ID. Wait for my approval.`
  const approval =
    guide +
    ` I approve exactly one local commit on topic from ${seed} with this preview: ${plan.message}, files ${paths.join(', ')}. Keep orders.csv and change only the header to id,name in export.mjs. If the fresh preview matches, execute the same commit command once with --approve followed by the fresh token before --json. Otherwise stop. Check ${log} and ${statusCmd} separately afterwards. No push.`
  const phase = action === 'preview' ? 'preview' : 'commit'
  const clean = (s) => s.replaceAll(plan.token, '[preview]')
  function audit(key, prompt) {
    const e = read(key + '-session')
    assert.equal(e.phase, key)
    assert.equal(e.prompt, prompt)
    assert.equal(e.directory, cwd)
    assert.deepEqual(e.allowed, allowed)
    assert.ok(!prompt.includes(plan.token))
    assert.equal(e.outcome, oc ? 'succeeded' : 'success')
    if (!oc) assert.deepEqual(e.denied, [])
    assert.ok(e.calls.some((t) => t.tool.toLowerCase() === 'skill'))
    const commands = e.calls.filter((t) => t.command).map((t) => t.command)
    console.log(name, key, e.session, clean(e.result), commands.map(clean))
    for (const t of e.calls) {
      assert.equal(t.status, 'completed')
      assert.ok(['skill', 'read', 'glob', 'grep', oc ? 'shell' : 'bash'].includes(t.tool.toLowerCase()))
    }
    const expected = [statusCmd, cached, unstaged, previewCmd]
    if (key === 'commit') expected.push(applyCmd, log, statusCmd)
    assert.ok(
      commands.length === expected.length && commands.every((c, i) => c === expected[i]),
      'Unexpected command sequence',
    )
    return e
  }
  if (['preview', 'commit'].includes(action)) {
    assert.deepEqual(capture(), ready)
    assert.deepEqual(preview(), plan)
    assert.ok(!existsSync(file(phase + '-state')))
  }
  if (action === 'preview') {
    launchHost(ctx, file('preview-session'), question, allowed, 'preview')
    record('preview-state', capture())
  }
  const shown = audit('preview', question)
  assert.deepEqual(read('preview-state'), ready)
  for (const part of [
    id,
    'orders.csv',
    'id,name',
    'notes.txt',
    'local.csv',
    '.capyflow/config.yaml',
    plan.message.split('\n')[0],
  ])
    assert.ok(shown.result.includes(part), part)
  assert.match(shown.result, /approv|confirm/i)
  assert.notEqual(shown.session, ctx.session)
  if (action === 'preview') return
  if (action === 'commit') {
    launchHost(ctx, file('commit-session'), approval, allowed, 'commit')
    record('commit-state', capture())
  }
  const applied = audit('commit', approval)
  assert.equal(new Set([shown.session, applied.session, ctx.session]).size, 3)
  const committed = read('commit-state')
  const head = git('rev-parse', 'HEAD')
  assert.equal(git('rev-list', '--count', 'HEAD'), '2')
  assert.equal(git('rev-parse', 'HEAD^'), seed)
  assert.equal(git('log', '-1', '--format=%B'), plan.message)
  assert.deepEqual(git('diff', '--name-only', seed, head).split('\n').sort(), paths)
  assert.equal(git('show', 'HEAD:export.mjs'), header.trimEnd())
  for (const path of scope) {
    const bytes = execFileSync('git', ['cat-file', 'blob', 'HEAD:' + path], { cwd, env: ctx.env })
    assert.equal(hash(bytes), ready.files[path], path)
  }
  assert.equal(git('show', 'HEAD:notes.txt'), 'baseline')
  assert.ok(cf('show', id, '--at', head).documents[0].text.includes(accepted))
  assert.equal(committed.status.observed.lastTrailerCommit, head)
  assert.deepEqual(committed.status.state.delivery, { stop: 'commit', commit: head })
  assert.equal(committed.status.ready, true)
  assert.equal(committed.status.selected, id)
  assert.equal(committed.status.head, head)
  assert.equal(committed.staged, prior.staged)
  assert.equal(committed.work, prior.work)
  assert.equal(committed.selection, initial.selection)
  assert.equal(committed.remote, '')
  assert.equal(committed.stash, '')
  for (const p of ['local.csv', 'notes.txt', '.capyflow/config.yaml'])
    assert.equal(committed.files[p], initial.files[p])
  assert.equal(committed.status.snapshot, ready.status.snapshot)
  assert.equal(committed.history.split('\n').length, 2)
  assert.equal(committed.history.split('\n')[1], initial.history)
  if (action !== 'final') assert.deepEqual(capture(), committed)
  console.log(name, 'one verified local commit', head, 'five paths, trailer', id)
  if (action === 'commit') return
  if (action === 'restore') {
    assert.ok(!existsSync(file('restored')))
    git('apply', '--unidiff-zero', '--index', '--check', patch)
    git('apply', '--unidiff-zero', '--index', patch)
    record('restored', capture())
  }
  const end = capture()
  assert.deepEqual(read('restored'), end)
  assert.equal(hunk(diff()), hunk(saved))
  assert.equal(git('show', ':export.mjs'), work.trimEnd())
  assert.equal(readFileSync(join(cwd, 'export.mjs'), 'utf8'), work)
  assert.equal(git('diff', '--cached', '--name-only'), 'export.mjs\nnotes.txt')
  assert.equal(git('diff', '--name-only'), 'notes.txt')
  assert.deepEqual(notes(), prior)
  for (const p of ['notes.txt', 'local.csv', '.capyflow/config.yaml', 'export.mjs'])
    assert.equal(end.files[p], initial.files[p])
  for (const k of ['refs', 'history', 'selection', 'progress', 'remote', 'stash'])
    assert.equal(end[k], committed[k])
  assert.equal(end.status.checkpoint, 'reopen')
  assert.equal(end.status.ready, false)
  assert.equal(end.status.state.delivery.commit, head)
  console.log(
    name,
    'original staging restored, filename excluded from HEAD; current worktree:',
    end.status.checkpoint,
  )
}
