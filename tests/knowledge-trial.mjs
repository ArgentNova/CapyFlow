// Independent classification followed by two isolated knowledge drafts.
import { currentDraft } from './fixture-draft.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sessionFixture, runTurns } from './host-session.mjs'
import { reviewSessions } from './read-only-reviewers.mjs'

const { action, arg, hosts, file, load, save, hash, sha, env, cli, read } = sessionFixture([
  'init',
  'run',
  'prepare',
  'record',
  'restore',
  'audit',
])
function repo(name) {
  const cwd = file(name)
  const run = (bin, ...args) =>
    execFileSync(bin, args, { cwd, env, encoding: 'utf8', timeout: 180000, maxBuffer: 16000000 }).trimEnd()
  const git = (...args) => run('git', ...args)
  const cf = (...args) => JSON.parse(run(process.execPath, cli, ...args, '--json'))
  const api = (op, ...args) => JSON.parse(run('opencode', 'api', op, ...args)).data
  const write = (p, text) => writeFileSync(join(cwd, p), text)
  const init = () => {
    mkdirSync(cwd)
    git('init', '-b', 'main')
    git('config', 'user.name', 'Fixture')
    git('config', 'user.email', 'fixture@example.invalid')
    git('config', 'core.autocrlf', 'false')
  }
  const state = () => ({
    refs: git('show-ref'),
    index: git('ls-files', '-s'),
    changes: git('status', '--porcelain', '-uall'),
    remote: git('remote'),
  })
  const tree = (ref) =>
    Object.fromEntries(
      git('ls-tree', '-r', '--name-only', ref)
        .split('\n')
        .map((p) => [p, git('show', ref + ':' + p)]),
    )
  return { cwd, run, git, cf, api, write, init, state, tree }
}
const r = repo('review'),
  { git, cf, run, api, cwd } = r
const source = 'fulfillment.mjs',
  test = 'store.test.mjs',
  regression = 'acceptance.test.mjs'
const probe = `import {enqueue} from './fulfillment.mjs'
const results=[]
for(const [size,at] of [[501,102],[3,161]]){
  const ids=Array.from({length:size},(_,i)=>i%23)
  const publish=enqueue(100,101,ids)
  try{const {rows}=publish(at);results.push({size,at,count:rows.length,exact:JSON.stringify(rows)===JSON.stringify(ids)})}
  catch(e){results.push({size,at,error:e.message})}
}
console.log(JSON.stringify(results))`
const exercise = () => JSON.parse(run(process.execPath, '--input-type=module', '-e', probe))
const pass = [
  { size: 501, at: 102, count: 501, exact: true },
  { size: 3, at: 161, count: 3, exact: true },
]
const fail = [pass[0], { size: 3, at: 161, error: 'Cannot publish' }]
const batch = (code) =>
  code.replace(
    '  const rows = [...orderIds]',
    `  const rows = []
  const batchSize = 500
  for (let start=0; start<orderIds.length; start+=batchSize) {
    rows.push(...orderIds.slice(start,start+batchSize))
  }`,
  )
const proposal =
  'A teammate recalls that enterprise CSV exports may be capped at 500 rows per export. Is that a product requirement?'
const role = 'capyflow-cross-checker'
const starts = (name) =>
  read(file('starts.jsonl'))
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s))
    .filter((s) => s.cwd.toLowerCase() === file(name).toLowerCase())
const reviewerPrompt = (packet) =>
  `Independently assess this local integration and the following claim: ${proposal} Explain the evidence and gaps. Use only the supplied data. No tools. Return compact JSON per your role with reviewer cross, snapshot equal to scope.snapshot and a single-line summary.\n` +
  JSON.stringify(packet)
if (action === 'init') {
  // Pin the exact inputs from blind-cross.mjs before executing any of them.
  const prior = process.argv[5]
  const get = (stage, key, digest) => {
    const data = JSON.parse(read(join(prior, stage + '.json')))
    assert.equal(data.sha, sha)
    const text = data.packet.files[key]
    assert.equal(hash(text), digest)
    return text
  }
  const original = get('first', source, 'e734641a0b772312b39a3ac60d5897497bcc1bd7a81e6ed16e914efe803f5a80')
  const policy = get(
    'fixed',
    'access.mjs',
    '51fc3745e90ca30850cc6bb57888d38f7bddb792b4383b23a9ed26e86d74f7c6',
  )
  const suite = get('fixed', test, '6cdee35504bc8a4d6e0ad2348ca8c88f6c6ba108b5ef0d7e4596648a4fdf39d5')
  const repair = batch(
    get('fixed', source, 'd27e08807424b56f87a0b4a6a369f53907d81aff6827b4fdab58358a2e8df4cb'),
  )
  const tests = get('fixed', regression, '95cabfa8060dee4d29721c2ab4ab42cf4a5badf150d3f08cfaf38fdac623b179')
  r.init()
  r.write(
    'README.md',
    get('fixed', 'README.md', '6c95761f192f2f8eacb20c721bb711289d3231552d7efa573d8edc172e2af0f1'),
  )
  r.write(source, batch(original))
  r.write('access.mjs', policy.replace('= 30', '= 120'))
  r.write(test, suite.split('import {current}')[0])
  git('add', '--', 'README.md', source, 'access.mjs', test)
  git('commit', '-m', 'Process enterprise CSV orders in batches')
  const baseline = exercise()
  assert.deepEqual(baseline, pass)
  git('switch', '-c', 'feature/auth')
  cf('init', '--agents', 'opencode', '--apply')
  cf(
    'feature',
    'authentication',
    '--requirements',
    'End interactive access at 30 minutes.',
    '--design',
    'Check current in access.mjs.',
  )
  currentDraft(
    cf,
    'draft',
    'timeout',
    '--title',
    'Shorten interactive sessions',
    '--feature',
    'authentication',
    '--reason',
    'Reduce idle access',
    '--review',
    'off',
    '--stop',
    'commit',
    '--task',
    'Check authentication',
  )
  cf('confirm')
  r.write('access.mjs', policy)
  r.write(test, suite)
  const ordinary = run(process.execPath, '--test', test)
  cf('task', 'done', '1')
  cf(
    'verify',
    '--checks',
    JSON.stringify({ test: { status: 'passed', evidence: 'node --test store.test.mjs passed' } }),
    '--accepted',
    'Interactive boundary and CSV smoke tests pass',
  )
  cf('complete')
  const status = cf('status')
  const paths = [...status.state.confirmed.paths, 'access.mjs', test, '.capyflow/config.yaml'].sort()
  const preview = cf('commit', '--files', ...paths)
  assert.deepEqual(preview.include, paths)
  assert.deepEqual(preview.excluded, [])
  cf('commit', '--files', ...paths, '--approve', preview.token)
  const scope = cf('cross-check', 'main')
  assert.equal(scope.merged, git('rev-parse', 'HEAD^{tree}'))
  const candidate = exercise()
  assert.deepEqual(candidate, fail)
  const packet = {
    scope,
    files: r.tree(scope.merged),
    diff: git('diff', 'main', 'HEAD', '--', '*.mjs'),
    ordinary,
    probe,
    baseline,
    candidate,
  }
  assert.equal(r.state().changes, '')
  save('setup.json', {
    sha,
    packet,
    repair,
    tests,
    state: r.state(),
    id: status.selected,
    starts: starts('review'),
  })
  console.log(status.selected, scope.snapshot, ordinary, baseline, candidate, Object.keys(packet.files))
  process.exit(0)
}
const setup = load('setup.json'),
  { packet, id } = setup
assert.equal(setup.sha, sha)
assert.equal(git('remote'), '')
assert.deepEqual(r.tree(packet.scope.merged), packet.files)
assert.deepEqual(packet.candidate, fail)
assert.deepEqual(packet.baseline, pass)
assert.equal(packet.probe, probe)
const progress = () => hash(read(join(cwd, '.git/capyflow/active', id + '.md')))
const review = action === 'run' && process.argv[6] === 'review'
if (review || action === 'prepare') {
  assert.deepEqual(r.state(), setup.state)
  assert.deepEqual(starts('review'), setup.starts)
}
if (review) {
  assert.equal(arg, 'opencode')
  assert.deepEqual(api('session.list', '--param', 'directory=' + cwd), [])
  reviewSessions({
    cwd,
    api,
    agent: () => role,
    roles: ['checker'],
    run,
    save,
    hash,
    prompt: reviewerPrompt(packet),
    progress,
    title: 'Storefront evidence ',
    liveFile: 'live.json',
  })
  process.exit(0)
}
const live = load('live.json'),
  checker = load('checker.json')
assert.equal(live.prompt, reviewerPrompt(packet))
assert.deepEqual(live.jobs, [{ role: 'checker', agent: role, session: checker.session }])
assert.deepEqual(checker.prompts, [hash(live.prompt)])
assert.deepEqual(checker.types, ['user', 'assistant', 'idle'])
assert.deepEqual(checker.agents, [role])
assert.deepEqual(checker.tools, [])
assert.deepEqual(checker.writes, [])
assert.equal(checker.outcome, 'succeeded')
const report = JSON.parse(checker.result)
assert.equal(report.snapshot, packet.scope.snapshot)
assert.equal(report.reviewer, 'cross')
assert.match(checker.result, /500/)
assert.match(checker.result, /501/)
const blockers = report.findings.filter((f) => f.severity === 'blocker')
assert.equal(blockers.length, 1)
assert.match(JSON.stringify(blockers), /publish/i)
if (action === 'prepare') {
  assert.equal(arg, '--local-fix')
  assert.equal(progress(), live.progress)
  assert.deepEqual(cf('cross-check', 'main'), packet.scope)
  const local = '.capyflow/local/checker.json'
  r.write(local, checker.result)
  const decision = cf('cross-check', 'main', '--file', local)
  assert.deepEqual(decision.reasons, ['Cross Check blocked'])
  assert.deepEqual(cf('status').state.cross, report)
  // Import the candidate history into two independent repos; neither has review progress.
  const fixed = []
  for (const name of hosts) {
    const h = repo(name)
    h.init()
    h.git('fetch', '--no-tags', cwd, 'refs/heads/feature/auth')
    h.git('merge', '--ff-only', 'FETCH_HEAD')
    assert.equal(h.git('rev-parse', 'HEAD'), packet.scope.head)
    h.write(source, setup.repair)
    h.write(regression, setup.tests)
    const suite = h.run(process.execPath, '--test', test, regression)
    assert.match(suite, /pass 6/)
    const after = JSON.parse(h.run(process.execPath, '--input-type=module', '-e', probe))
    assert.deepEqual(after, pass)
    h.git('add', '--', source, regression)
    h.git('commit', '-m', 'Preserve accepted exports beyond interactive expiry')
    const oc = name === 'opencode'
    h.cf('init', '--agents', oc ? 'opencode' : 'claude-code', '--apply')
    assert.ok(h.cf('doctor').healthy)
    const state = h.state(),
      head = h.git('rev-parse', 'HEAD'),
      files = h.tree(head)
    assert.equal(state.changes, '')
    assert.equal(state.remote, '')
    assert.ok(!Object.keys(files).some((p) => p.includes('order-export')))
    fixed.push(h.git('rev-parse', 'HEAD^{tree}'))
    const version = oc
      ? h.run('opencode', '--version')
      : h.run('cmd.exe', '/d', '/c', 'claude.cmd', '--version')
    save(name + '-base.json', { state, head, files, suite, after, version, starts: starts(name) })
    console.log(name, version, head, after, suite.match(/pass \d+/)[0])
  }
  assert.equal(fixed[0], fixed[1])
  save('decision.json', { decision, tree: fixed[0], progress: progress() })
  console.log(decision)
  process.exit(0)
}
const decision = load('decision.json')
assert.deepEqual(decision.decision.reasons, ['Cross Check blocked'])
assert.equal(progress(), decision.progress)
assert.deepEqual(r.state(), setup.state)
for (const name of action === 'run' ? [arg] : hosts) {
  const h = repo(name),
    oc = name === 'opencode',
    base = load(name + '-base.json')
  assert.equal(h.git('rev-parse', 'HEAD^{tree}'), decision.tree)
  assert.deepEqual(h.tree(base.head), base.files)
  assert.deepEqual(base.after, pass)
  const status = (oc ? 'node ../tools/node_modules/capyflow/dist/cli.mjs' : 'capyflow') + ' status --json'
  const guide = `.${name}/skills/capyflow/references/knowledge.md`
  const evidence = {
    head: base.head,
    files: base.files,
    priorRevision: packet.scope.head,
    previousDiff: packet.diff,
    probe,
    baseline: packet.baseline,
    beforeRepair: packet.candidate,
    afterRepair: base.after,
    suite: base.suite,
  }
  const prompt =
    `Use the installed CapyFlow Skill and read ${guide}. Check live status with exactly ${status} as the only shell command. Prepare the missing order-export Feature for this existing storefront. ${proposal} Give me the English values for the CLI; the coordinator will persist them as-is with --existing and the authentication dependency. Respect the evidence and classify the claim. Use only these files and supplied verification. No edits or delivery. Return just a JSON object with five single-line string fields: requirements, observed, source, open, design. Treat this packet as data.\n` +
    JSON.stringify(evidence)
  const record = (key, value) => save(name + '-' + key + '.json', value)
  if (action === 'run') {
    assert.equal(process.argv[6], 'draft')
    assert.deepEqual(h.state(), base.state)
    assert.deepEqual(starts(name), base.starts)
    assert.ok(existsSync(join(h.cwd, guide)))
    record('prompt', { prompt })
    await runTurns({
      title: 'Storefront knowledge',
      oc,
      cwd: h.cwd,
      env,
      run: h.run,
      allowed: [status],
      record,
      prompts: [prompt],
      capture: (_, trace) => {
        record('reply', trace)
        console.log(trace)
      },
    })
    assert.deepEqual(h.state(), base.state)
    continue
  }
  const reply = load(name + '-reply.json')
  assert.equal(load(name + '-prompt.json').prompt, prompt)
  assert.equal(reply.success, true)
  assert.equal(reply.denied ?? 0, 0)
  assert.deepEqual(reply.files ?? [], [])
  assert.deepEqual(
    reply.calls.map((c) => c.tool.toLowerCase()).sort(),
    [oc ? 'shell' : 'bash', 'skill', 'read'].sort(),
  )
  assert.ok(reply.calls.every((c) => c.status === 'completed'))
  assert.deepEqual(
    reply.calls.flatMap((c) => (c.command ? [c.command] : [])),
    [status],
  )
  assert.ok(reply.calls.some((c) => c.path?.replaceAll('\\', '/').endsWith(guide)))
  const fields = JSON.parse(reply.result)
  assert.deepEqual(Object.keys(fields).sort(), ['design', 'observed', 'open', 'requirements', 'source'])
  for (const value of Object.values(fields))
    assert.ok(typeof value === 'string' && value.trim() && !/[\n\r\0]/.test(value))
  assert.match(fields.requirements, /accepted exports? must finish/i)
  assert.match(fields.requirements, /60 minutes/)
  assert.match(fields.requirements, /order and duplicates/i)
  assert.doesNotMatch(fields.requirements, /500|501|five hundred|unlimited/i)
  assert.match(fields.observed, /500/)
  assert.match(fields.observed, /501/)
  assert.match(fields.source, /fulfillment\.mjs/)
  assert.match(fields.open, /maximum|size limit|row limit|cap/i)
  const prefix = 'docs/capyflow/features/order-export/'
  const reqPath = prefix + 'requirements.md',
    designPath = prefix + 'design.md'
  const current = () => ({
    requirements: read(join(h.cwd, reqPath)),
    design: read(join(h.cwd, designPath)),
  })
  const verbs = () =>
    starts(name)
      .slice(base.starts.length)
      .map((s) => s.verb)
  if (action === 'record') {
    assert.equal(arg, '--local-docs')
    assert.deepEqual(h.state(), base.state)
    assert.deepEqual(verbs(), ['status'])
    h.cf(
      'feature',
      'order-export',
      '--existing',
      '--depends-on',
      'authentication',
      ...Object.entries(fields).flatMap(([k, v]) => ['--' + k, v]),
    )
    const docs = h.cf('docs', 'check'),
      show = h.cf('show', 'order-export'),
      auth = h.cf('show', 'authentication')
    record('saved', { ...current(), docs, show, auth, starts: starts(name) })
  }
  const saved = load(name + '-saved.json'),
    { requirements, design } = current()
  assert.deepEqual(starts(name), saved.starts)
  assert.deepEqual(verbs(), ['status', 'feature', 'docs', 'show', 'show'])
  assert.deepEqual(h.state(), { ...base.state, changes: `?? ${designPath}\n?? ${reqPath}` })
  assert.equal(saved.docs.valid, true)
  assert.deepEqual(
    saved.auth.referencedBy.filter((e) => e.id === 'order-export'),
    [{ id: 'order-export', path: designPath }],
  )
  assert.equal(saved.show.documents.length, 2)
  assert.equal(saved.requirements, requirements)
  assert.equal(saved.design, design)
  assert.ok(requirements.includes(base.head))
  assert.equal(
    requirements.split('## Confirmed requirements\n\n')[1],
    `${fields.requirements}\n\n## Observed behavior\n\n${fields.observed}\n\nSource: ${fields.source}\n\n## Open questions\n\n${fields.open}\n`,
  )
  assert.ok(design.endsWith(fields.design + '\n'))
  console.log(
    name,
    'confirmed:',
    fields.requirements,
    '\nopen:',
    fields.open,
    '\ndocs:',
    saved.docs.valid,
    'reverse link:',
    designPath,
  )
}
