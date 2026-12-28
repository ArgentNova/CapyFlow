import assert from 'node:assert/strict'

// Create independent host sessions and collect all replies before any report is submitted.
export function reviewSessions({
  cwd,
  api,
  agent,
  roles,
  run,
  save,
  hash,
  prompt,
  progress,
  title,
  liveFile,
}) {
  assert.equal(process.argv[2], 'run')
  assert.equal(process.argv[5], '--live')
  const discover = () => api('agent.list', '--param', 'location[directory]=' + cwd)
  let agents = discover()
  if (!roles.every((role) => agents.some((a) => a.id === agent(role)))) {
    api('plugin.list', '--param', 'location[directory]=' + cwd)
    agents = discover()
  }
  assert.ok(
    roles.every((role) => agents.some((a) => a.id === agent(role))),
    'Reviewers unavailable; no prompt sent',
  )
  const permissions = ['edit', 'shell', 'subagent', 'read', 'glob', 'grep', 'question'].map((action) => ({
    action,
    resource: '*',
    effect: 'deny',
  }))
  const jobs = roles.map((role) => {
    const id = agent(role),
      definition = agents.find((a) => a.id === id)
    assert.equal(definition.mode, 'subagent')
    for (const action of ['edit', 'shell', 'subagent'])
      assert.equal(
        definition.permissions.filter((p) => p.resource === '*' && p.action === action).at(-1)?.effect,
        'deny',
      )
    const s = api(
      'session.create',
      '--data',
      JSON.stringify({
        location: { directory: cwd },
        title: title + role,
        agent: id,
        permissions,
      }),
    )
    assert.equal(s.agent, id)
    return { role, agent: s.agent, session: s.id }
  })
  save(liveFile, { jobs, permissions, prompt, progress: progress() })
  const param = (j) => ['--param', 'sessionID=' + j.session]
  for (const j of jobs) api('session.prompt', ...param(j), '--data', JSON.stringify({ text: prompt }))
  for (const j of jobs) run('opencode', 'api', 'experimental.session.wait', ...param(j))
  for (const j of jobs) {
    const events = api('session.context', ...param(j))
    const answers = events.filter((e) => e.type === 'assistant')
    const trace = {
      ...j,
      types: events.map((e) => e.type),
      models: answers.map((a) => a.model.id),
      tools: answers.flatMap((a) => a.content.filter((c) => c.name).map((c) => c.name)),
      writes: answers.flatMap((a) => a.snapshot.files),
      outcome: events.at(-1).outcome,
      result: answers.at(-1)?.content.at(-1)?.text,
    }
    trace.prompts = events.filter((e) => e.type === 'user').map((e) => hash(e.text))
    trace.agents = answers.map((a) => a.agent)
    save(j.role + '.json', trace)
    console.log(trace)
  }
}
