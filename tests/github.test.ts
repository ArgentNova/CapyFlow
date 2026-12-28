import { test, expect, vi } from 'vitest'
import fs from 'node:fs'
import * as git from '../src/git.js'
import { fixture, managed } from './support.js'
import { complete, load } from '../src/workflow.js'
import { cross, crossResult, pr } from '../src/delivery.js'

test('GitHub fixture: draft discovery, failed PR retry, existing PR, changed target and CI', () => {
  const r = fixture(),
    release = r.head!
  r.git('branch', 'release/2.0', release)
  r.git('commit', '--allow-empty', '-m', 'unrelated development history')
  const target = r.rev('HEAD')
  r.git('branch', 'develop', target)
  r.git('switch', '-c', 'feat/csv')
  const work = new git.Repo(r.root)
  managed(work)
  complete(work)
  work.git('add', 'docs', '.capyflow/config.yaml')
  work.git('commit', '-m', 'feature')
  const repo = new git.Repo(r.root),
    name = 'example/shop'
  repo.git('remote', 'add', 'origin', `https://github.com/${name}.git`)
  let attempts = 0,
    created = false,
    ci = 'FAILURE',
    currentTarget = target,
    actualTarget = 'main',
    draft = false
  const raw = repo.git.bind(repo)
  vi.spyOn(repo, 'git').mockImplementation((...args) => {
    if (args[0] === 'ls-remote' && args.at(-1) === 'refs/heads/release/2.0') return release + '\tref\n'
    if (args[0] === 'ls-remote')
      return (
        (['refs/heads/main', 'refs/heads/develop'].includes(args.at(-1)!) ? currentTarget : repo.head) +
        '\tref\n'
      )
    if (args[0] === 'push') throw Error('No push expected')
    return raw(...args)
  })
  const issue = {
    number: 7,
    title: 'export',
    headRefName: repo.branch,
    headRefOid: repo.head,
    isCrossRepository: false,
    baseRefName: 'main',
    url: 'https://github.com/example/shop/pull/7',
    headRepositoryOwner: { login: 'example' },
    files: [{ path: 'queue.js' }],
    isDraft: false,
  }
  let duplicate = false
  const actual = git.run
  const stub = vi.spyOn(git, 'run').mockImplementation((cwd, cmd, args, input, env) => {
    if (cmd !== 'gh') return actual(cwd, cmd, args, input, env)
    if (args[1] === 'list')
      return JSON.stringify(
        duplicate
          ? [issue, { ...issue, number: 8 }]
          : created
            ? [issue]
            : [{ ...issue, isCrossRepository: true, isDraft: true }],
      )
    if (args[1] === 'create') {
      if (++attempts === 1) throw Error('network failure')
      created = true
      return issue.url
    }
    if (args[1] === 'view')
      return JSON.stringify({
        state: 'OPEN',
        baseRefName: actualTarget,
        headRefName: repo.branch,
        isDraft: draft,
        mergeStateStatus: 'CLEAN',
        baseRefOid: target,
        headRefOid: repo.head,
        mergeable: 'MERGEABLE',
        statusCheckRollup: [{ conclusion: ci }],
      })
    throw Error('Unexpected request')
  })
  try {
    const sibling = r.root + '-notice'
    repo.git('worktree', 'add', '-b', 'notice', sibling, 'develop')
    fs.writeFileSync(sibling + '/notification.js', "export const text = 'Export queued'\n")
    const related = cross(repo, 'main', name)
    expect(related.prs[0]).toMatchObject({ isDraft: true, files: [{ path: 'queue.js' }] })
    expect(related.others[0]).toMatchObject({ branch: 'notice', changes: [{ path: 'notification.js' }] })
    expect(related.merged).toBeTruthy()
    const plan = pr(repo, 'origin', 'main', 'new CSV')
    expect(plan.existing).toBeUndefined()
    expect(plan.warnings).toEqual([])
    const develop = pr(repo, 'origin', 'develop', 'new CSV')
    expect(develop.inherited).toBe('')
    expect(() => pr(repo, 'origin', 'release/2.0', 'new CSV', develop.token)).toThrow(/Preview changed/)
    expect(attempts).toBe(0)
    const submit = () => pr(repo, 'origin', 'main', 'new CSV', plan.token)
    expect(submit).toThrow(/network failure/)
    expect(submit()).toMatchObject({ url: issue.url })
    expect(pr(repo, 'origin', 'main', 'new CSV')).toMatchObject({ existing: issue.url })
    const retarget = pr(repo, 'origin', 'release/2.0', 'new CSV')
    expect(retarget.inherited).toContain('unrelated development history')
    expect(retarget.otherTargets).toEqual([{ target: 'main', url: issue.url }])
    expect(retarget.warnings).toHaveLength(2)
    expect(() => pr(repo, 'origin', 'release/2.0', 'new CSV', plan.token)).toThrow(/Preview changed/)
    const recorded = load(repo).state.delivery.pr
    issue.url = 'https://github.com/example/shop/pull/9'
    expect(pr(repo, 'origin', 'main', 'preview').existing).toBe(issue.url)
    expect(load(repo).state.delivery.pr).toBe(recorded)
    issue.url = recorded!
    duplicate = true
    expect(() => pr(repo, 'origin', 'main', 'preview')).toThrow(/Ambiguous/)
    duplicate = false
    issue.headRefOid = target
    expect(() => pr(repo, 'origin', 'main', 'preview')).toThrow(/source changed/)
    issue.headRefOid = repo.head
    expect(attempts).toBe(2)
    const scope = cross(repo, 'main', name)
    expect(
      crossResult(repo, 'main', name, {
        reviewer: 'cross',
        snapshot: scope.snapshot,
        summary: 'fixture',
        findings: [],
      }).ready,
    ).toBe(false)
    ci = 'SUCCESS'
    expect(crossResult(repo, 'main', name).ready).toBe(true)
    actualTarget = 'release/2.0'
    expect(crossResult(repo, 'main', name).ready).toBe(false)
    actualTarget = 'main'
    draft = true
    expect(crossResult(repo, 'main', name).ready).toBe(false)
    currentTarget = repo.head!
    expect(submit).toThrow(/Empty PR/)
    stub.mockImplementation(() => {
      throw Error('gh unavailable')
    })
    expect(cross(repo, 'main', name).gaps).toContain('GitHub PRs unavailable')
  } finally {
    stub.mockRestore()
  }
})
