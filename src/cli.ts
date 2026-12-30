#!/usr/bin/env node
import fs from 'node:fs'
import { Command, CommanderError } from 'commander'
import * as ui from '@clack/prompts'
import { z } from 'zod'
import { Repo } from './git.js'
import { configure, discover, host, languages, preferences, settings } from './config.js'
import { doctor, installed, setup, version } from './installer.js'
import { ensure, read } from './files.js'
import { checked, decision, feature, show } from './knowledge.js'
import * as flow from './workflow.js'
import * as git from './delivery.js'
import { start, workspaceOptions } from './workspace.js'

const json = process.argv.includes('--json')
const requested =
  process.argv.find((a) => a.startsWith('--lang='))?.slice(7) ??
  (process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : undefined)
let zh = (requested ?? process.env.LANG ?? Intl.DateTimeFormat().resolvedOptions().locale).startsWith('zh')
const tr = (en: string, cn: string) => (zh ? cn : en)
const steps = {
  workspace: ['Check branch and workspace', '核对分支和工作区'],
  paused: ['Resume when ready', '已暂停，可继续开发'],
  cancelled: ['Cancelled', '已取消'],
  confirm: ['Confirm scope and design', '确认需求与设计'],
  reconfirm: ['Check documents and reconfirm the revision', '核对文档并重新确认修订'],
  human: ['Review limit reached; human decision required', '已达到审核轮次上限，等待人工决定'],
  tasks: ['Add or finish tasks', '添加或完成任务'],
  verify: ['Verify current changes', '验证当前变更'],
  review: ['Awaiting independent review', '等待独立审核'],
  blocked: ['Resolve review blockers', '处理审核阻塞项'],
  complete: ['Run capyflow complete', '执行 capyflow complete'],
  completed: ['Development complete', '开发已完成'],
  reopen: ['Reopen and verify again', '重新打开并验证'],
} as const
let repository: Repo | undefined
function repo() {
  return (repository ??= new Repo())
}
const cli = new Command('capyflow')
  .description('Git-backed development workflow / 需求开发与项目知识管理')
  .version(version)
  .option('--json', tr('return structured data', '输出结构化数据'))
  .option('--lang <language>', 'zh-CN | en')
  .exitOverride()
let help = ''
if (json)
  cli.configureOutput({
    writeOut: (s) => {
      help += s
    },
    writeErr: () => {},
  })
function emit(result: unknown) {
  // Windows PowerShell 5 can decode UTF-8 pipes with a legacy console code page.
  if (json) {
    const data = JSON.stringify(result)
    console.log(
      process.platform === 'win32'
        ? data.replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
        : data,
    )
  } else if (result && typeof result === 'object' && 'selected' in result && 'changes' in result) {
    const s = result as ReturnType<typeof flow.status>
    console.log(`CapyFlow  ${s.root}  [${s.branch ?? 'HEAD'}]`)
    if ('state' in s) {
      console.log(`${s.selected}  ${s.state.title}  ${steps[s.checkpoint][zh ? 1 : 0]}`)
      console.log(
        `${s.next ? tr('Next', '下一步') + ': ' + s.next + '   ' : ''}${tr('Review round', '审核轮次')}: ${s.state.review.round}   ${tr('Delivery stop', '交付停止点')}: ${s.state.delivery.stop}`,
      )
      if (s.checkpoint === 'review')
        for (const role of s.pendingReview)
          console.log(
            `  ${role}: ${(s.reviewCurrent && s.state.review.unavailable[role as 'spec' | 'code']) || tr('pending', '待审核')}`,
          )
      for (const [check, reason] of Object.entries(s.state.failed ?? {}))
        console.log(`${tr('Pending check', '验证未通过')}: ${check}: ${reason}`)
      if (s.reviewCurrent)
        for (const finding of s.findings)
          console.log(`${finding.severity}: ${finding.location} — ${finding.impact}`)
      if (s.state.exception)
        console.log(`${tr('Review exception', '审核例外')}: ${s.state.exception.reason}`)
      if (s.warning) console.log(s.warning)
      if (s.approvalIssue) console.log(s.approvalIssue)
      if (s.verificationStatus === 'stale') console.log(tr('Verification is stale', '验证结果已失效'))
      if (s.verificationStatus === 'unchecked')
        console.log(tr('Cannot check verification in this workspace.', '当前工作区无法核验。'))
      for (const item of s.overlaps) console.log(`${tr('Related', '相关需求')}: ${item.id} ${item.title}`)
    } else {
      if (!s.candidates.some((c) => c.status !== 'completed'))
        console.log(tr('No active change on this branch.', '当前分支无进行中的需求。'))
      if (!s.previous || s.candidates.length) console.log(tr('No change selected.', '未选择需求。'))
      const p = s.previous
      if (p) {
        const label =
          p.status === 'completed'
            ? tr('Completed', '已完成')
            : p.status === 'cancelled'
              ? tr('Cancelled', '已取消')
              : p.paused
                ? tr('Paused', '已暂停')
                : tr('In progress', '进行中')
        console.log(`${label}: ${p.id}  ${p.title}  [${p.branch ?? 'HEAD'}]  ${p.root}`)
        if (p.verificationStatus === 'unchecked')
          console.log(
            tr(
              'Verification preserved. Return to the original checkout to check it.',
              '验证记录已保留，需回到原工作区和分支核验。',
            ),
          )
        if (p.paused)
          console.log(tr('Return to the original checkout and run', '请回到原工作区和分支，执行') + ` capyflow resume ${p.id}`)
        else if (!['completed', 'cancelled'].includes(p.status))
          console.log(
            tr(
              'Return to that checkout to continue or pause the change.',
              '请回到原工作区和分支继续或暂停该需求。',
            ),
          )
      }
      if (s.candidates.length) {
        console.log(
          p && !p.paused && !['completed', 'cancelled'].includes(p.status)
            ? tr('Candidates after pausing the other change:', '暂停原需求后可选择：')
            : tr('Choose with capyflow resume <id>:', '使用 capyflow resume <id> 选择需求：'),
        )
        for (const c of s.candidates) console.log(`  ${c.id}  ${c.title}  ${c.paused ? 'paused' : c.status}`)
      }
    }
    const observed = 'state' in s ? s.observed : s.previous?.observed
    const delivery = 'state' in s ? s.state.delivery : s.previous?.delivery
    if (observed?.includedCommit)
      console.log(
        `${tr('Recorded commit in current history', '当前历史包含已记录的提交')}: ${observed.includedCommit}`,
      )
    if (delivery?.pr) console.log(`${tr('Recorded PR', '已记录 PR')}: ${delivery.pr}`)
    if (delivery?.pr || ('previous' in s && s.previous?.status === 'completed'))
      console.log(tr('Merge status unknown (offline).', '合并状态未知（未查询远端）。'))
    console.log(`${tr('Changed files', '变更文件')}: ${s.changes.length}`)
  } else if (result && typeof result === 'object' && 'healthy' in result) {
    const d = result as ReturnType<typeof doctor>
    console.log(
      `CapyFlow ${d.version}  ${d.healthy ? tr('Healthy', '安装正常') : tr('Needs attention', '需要处理')}  ${d.agents?.join(', ') ?? ''}`,
    )
    for (const problem of d.problems) console.log(`- ${problem}`)
  } else if (result && typeof result === 'object' && 'applied' in result && 'agents' in result) {
    const plan = result as ReturnType<typeof setup>
    console.log(
      `${plan.applied ? tr('Applied', '已应用') : tr('Preview', '预览')}  ${plan.agents.join(', ')}  ${plan.language}`,
    )
    if (!plan.changes.length) console.log(tr('Already up to date', '无需变更'))
    for (const change of plan.changes) {
      console.log(
        `${zh ? ({ create: '创建', update: '更新', remove: '移除' } as Record<string, string>)[change.action] : change.action}  ${change.file}`,
      )
      if (change.before !== undefined)
        console.log(
          `--- ${tr('Before', '原内容')}\n${change.before}\n+++ ${tr('After', '新内容')}\n${change.after ?? ''}`,
        )
    }
    for (const warning of plan.warnings) console.log(`${tr('Warning', '注意')}: ${warning}`)
  } else console.log(JSON.stringify(result, null, 2))
}
cli.hook('preAction', (_, command) => {
  const r = repo(),
    m = installed(r)
  zh =
    languages.parse(cli.opts().lang ?? m?.language ?? preferences().language ?? (zh ? 'zh-CN' : 'en')) ===
    'zh-CN'
  if (
    ![
      'init',
      'doctor',
      'config',
      'status',
      'hook',
      'show',
      'list',
      'check',
      'update',
      'agent',
      'uninstall',
      'capyflow',
    ].includes(command.name())
  )
    ensure(m, 'Run capyflow init first')
})
function choice<T>(value: T) {
  if (ui.isCancel(value)) throw new Error(tr('Cancelled', '已取消'))
  return value as Exclude<T, symbol>
}
async function install(
  action: 'init' | 'agent' | 'update' | 'uninstall',
  options: { agents?: string[]; apply?: boolean; hooks?: boolean; replace?: boolean },
) {
  const r = repo(),
    prev = installed(r),
    interactive = !json && process.stdin.isTTY && !options.apply
  let language = cli.opts().lang ?? prev?.language ?? preferences().language ?? (zh ? 'zh-CN' : 'en')
  if (interactive && (action === 'init' || action === 'agent')) {
    if (action === 'init' && !cli.opts().lang)
      language = choice(
        await ui.select({
          message: 'Language / 语言',
          initialValue: language,
          options: [
            { label: '简体中文', value: 'zh-CN' },
            { label: 'English', value: 'en' },
          ],
        }),
      )
    zh = language === 'zh-CN'
    options.agents ??= choice(
      await ui.multiselect({
        message: tr('Connect agents', '选择接入的 Agent'),
        initialValues: prev?.agents ?? [preferences().agent?.preferred ?? 'opencode'],
        required: true,
        options: host.options.map((value) => ({ value, label: value })),
      }),
    )
  }
  const opts = { ...options, language }
  const result = setup(r, action, opts)
  emit(result)
  if (
    interactive &&
    result.changes.length &&
    choice(
      await ui.confirm({
        message: tr('Apply these changes?', '应用以上变更？'),
        active: tr('Yes', '是'),
        inactive: tr('No', '否'),
        initialValue: false,
      }),
    )
  ) {
    const check = setup(r, action, opts)
    ensure(JSON.stringify(check) === JSON.stringify(result), 'Installation changed; preview again')
    setup(r, action, { ...opts, apply: true })
    ui.outro(tr('Done', '操作完成'))
  }
}
cli.action(async () => {
  if (installed(repo())) emit(flow.status(repo()))
  else await install('init', {})
})
for (const name of ['init', 'agent', 'update', 'uninstall'] as const)
  cli
    .command(name)
    .description('Preview integration changes / 预览集成变更')
    .option('--agents <hosts...>')
    .option('--no-hooks')
    .option('--replace', 'back up and replace edited files')
    .option('--apply', 'accept preview')
    .action((o) => install(name, { ...o, hooks: process.argv.includes('--no-hooks') ? false : undefined }))
cli
  .command('doctor')
  .description('Check installed files / 诊断安装')
  .action(() => emit(doctor(repo())))
cli
  .command('config')
  .option('--personal')
  .option('--set <json>')
  .option('--apply')
  .action(async (o) => {
    const r = repo()
    if (o.set) {
      emit(
        configure(
          r,
          o.personal ? 'personal' : 'project',
          z.record(z.string(), z.unknown()).parse(JSON.parse(o.set)),
          o.apply ?? false,
        ),
      )
      return
    }
    emit(settings(r))
    if (!json && process.stdin.isTTY) {
      const scope = choice(
        await ui.select({
          message: tr('Preferences', '偏好设置'),
          options: [
            { value: 'done', label: tr('Close', '返回') },
            { value: 'language', label: 'Language / 语言' },
            { value: 'review', label: tr('Personal review default', '个人审核偏好') },
          ],
        }),
      )
      if (scope === 'done') return
      const values =
        scope === 'language'
          ? {
              language: choice(
                await ui.select({
                  message: 'Language / 语言',
                  options: languages.options.map((value) => ({ value })),
                }),
              ),
            }
          : {
              review: {
                enabled: choice(
                  await ui.confirm({
                    message: tr('Review by default?', '默认开启审核？'),
                    active: tr('Yes', '是'),
                    inactive: tr('No', '否'),
                  }),
                ),
              },
            }
      configure(r, 'personal', values, true)
    }
  })
cli
  .command('status')
  .description('Resume summary / 当前需求及验证状态')
  .action(() => emit(flow.status(repo())))
cli
  .command('list')
  .description('List local changes / 本地需求列表')
  .action(() => emit(flow.list(repo())))
cli
  .command('show <id>')
  .option('--at <revision>')
  .action((id, o) => emit(show(repo(), id, o.at)))
cli
  .command('feature <slug>')
  .requiredOption('--requirements <text>')
  .requiredOption('--design <text>')
  .option('--existing')
  .option('--observed <text>')
  .option('--source <path-or-revision>')
  .option('--open <questions>')
  .option('--depends-on <ids...>')
  .option('--decisions <ids...>')
  .action((name, o) =>
    emit(feature(repo(), name, o.requirements, o.design, o.existing, o.dependsOn, o.decisions, o)),
  )
cli
  .command('adr <slug>')
  .requiredOption('--title <text>')
  .requiredOption('--reason <text>')
  .option('--supersedes <ids...>')
  .action((name, o) => emit(decision(repo(), name, o.title, o.reason, o.supersedes)))
cli
  .command('docs')
  .command('check')
  .option('--at <revision>')
  .action((o) => emit({ valid: true, ids: checked(repo(), o.at).ids }))
cli
  .command('workspace')
  .command('options')
  .description('List local and remote-tracking branches and worktrees without fetching')
  .action(() => emit(workspaceOptions(repo())))
cli
  .command('draft <slug>')
  .description('Preview the workspace and draft, then repeat with --approve instead of --preview')
  .requiredOption('--title <text>')
  .requiredOption('--feature <ids...>')
  .requiredOption('--reason <text>')
  .option('--task <tasks...>')
  .option('--related <ids...>')
  .option('--reverts <ids...>')
  .requiredOption('--mode <mode>', 'current | branch | worktree | reuse | initial (empty repository)')
  .option('--base <ref>', 'existing local or remote-tracking branch, required except for initial')
  .requiredOption('--branch <name>', 'development branch')
  .option('--worktree <directory>', 'new or existing worktree path')
  .requiredOption('--review <on|off>')
  .requiredOption('--stop <step>', 'development | commit | push | pr')
  .option('--target <branch>', 'required PR target for --stop pr')
  .option('--preview', 'inspect the plan without writing')
  .option('--approve <token>', 'apply the reviewed preview')
  .action((name, o) => emit(start(repo(), name, o)))
cli
  .command('confirm')
  .option('--revision <reason>')
  .option('--feature <ids...>')
  .action((o) => emit(flow.confirm(repo(), o.revision, o.feature)))
for (const name of ['pause', 'resume', 'cancel', 'reopen'])
  cli.command(`${name} [id]`).action(async (id) => {
    const r = repo()
    if (name === 'resume' && !id && !flow.selected(r) && !json && process.stdin.isTTY) {
      const candidates = flow.candidates(r)
      ensure(candidates.length, tr('No matching change in this checkout', '当前工作区没有可继续的需求'))
      id = choice(
        await ui.select({
          message: tr('Choose a change to resume', '选择要继续的需求'),
          options: candidates.map((c) => ({ value: c.id, label: `${c.id}  ${c.title}` })),
        }),
      )
    }
    emit(flow.lifecycle(r, name, id))
  })
cli
  .command('limit <step>')
  .description('Record explicit delivery stop / 记录交付停止点')
  .action((step) =>
    emit(
      flow.edit(
        repo(),
        (s) => {
          s.delivery.stop = flow.setupRecord.shape.stop.parse(step)
        },
        true,
      ),
    ),
  )
cli
  .command('task <operation> <value>')
  .description('add <title> | done <n> | undo <n>')
  .action((operation, value) => {
    flow.edit(repo(), (s, tasks) => {
      if (operation === 'add') tasks.push({ title: value, done: false })
      else {
        const task = tasks[Number(value) - 1]
        ensure(
          task && ['done', 'undo'].includes(operation),
          'Use add, done or undo and a valid task number',
        )
        task.done = operation === 'done'
      }
      if (s.status === 'verifying') s.status = 'developing'
      s.verification = undefined
    })
    emit(flow.load(repo()).tasks)
  })
cli
  .command('verify')
  .requiredOption('--checks <json>', '{name:{status:passed|failed|missing,evidence:string}}')
  .option('--accepted <text>')
  .action((o) => emit(flow.verificationResult(repo(), JSON.parse(o.checks), o.accepted)))
const review = cli.command('review')
review.command('start').action(() => emit(flow.beginReview(repo()).review))
review
  .command('continue')
  .description('Start one human-authorized review after the automatic limit / 人工授权追加一次审核')
  .requiredOption('--snapshot <key>')
  .requiredOption('--reason <text>')
  .action((o) => emit(flow.beginReview(repo(), { snapshot: o.snapshot, reason: o.reason }).review))
review
  .command('context')
  .description('Read evidence for independent reviewers / 读取独立审核依据')
  .option('--diff', 'Include tracked patch against the change baseline')
  .action((o) => emit(flow.reviewContext(repo(), o.diff)))
review
  .command('unavailable <role>')
  .requiredOption('--snapshot <key>')
  .requiredOption('--reason <text>')
  .action((role, o) => emit(flow.reviewUnavailable(repo(), role, o.snapshot, o.reason).review))
review
  .command('submit')
  .requiredOption('--file <json>')
  .action((o) => emit(flow.submitReview(repo(), JSON.parse(read(o.file))).review))
cli
  .command('checks')
  .description('Suggest verification commands without running them / 识别验证命令')
  .action(() => emit(discover(repo())))
cli
  .command('complete')
  .option('--review-exception <reason>', 'explicit human exception when project policy permits')
  .action((o) => {
    const r = repo()
    ensure(
      flow.selected(r),
      tr('No change selected for completion on this branch.', '当前分支没有选中待收尾的需求。'),
    )
    emit(flow.complete(r, o.reviewException))
  })
cli
  .command('branch <name>')
  .option('--base <ref>', 'starting revision', 'HEAD')
  .option('--worktree <directory>')
  .option('--reuse', 'reuse an existing branch containing the selected baseline')
  .option('--apply')
  .action((name, o) => emit(git.branch(repo(), name, o.base, o.worktree, o.apply, o.reuse)))
cli
  .command('commit')
  .requiredOption('--files <paths...>')
  .option('--message <subject>')
  .option('--approve <token>')
  .action((o) => emit(git.commit(repo(), o.files, o.message, o.approve)))
cli
  .command('push <remote> <target>')
  .option('--approve <token>')
  .action((remote, target, o) => emit(git.push(repo(), remote, target, o.approve)))
cli
  .command('pr <remote> <target>')
  .requiredOption('--body <description>')
  .option('--retarget', 'explicitly override the original PR target for this preview and approval')
  .option('--approve <token>')
  .action((remote, target, o) => emit(git.pr(repo(), remote, target, o.body, o.approve, o.retarget)))
cli
  .command('cross-check <target>')
  .option('--repo <owner/repo>')
  .option('--file <json>')
  .action((target, o) =>
    emit(
      o.file
        ? git.crossResult(repo(), target, o.repo, JSON.parse(read(o.file)))
        : git.cross(repo(), target, o.repo),
    ),
  )
cli
  .command('readiness <target>')
  .option('--repo <owner/repo>')
  .action((target, o) => emit(git.crossResult(repo(), target, o.repo)))
cli.command('hook <event> [args...]').action((event) => {
  git.hook(repo(), event, event === 'pre-push' ? fs.readFileSync(0, 'utf8') : '')
  if (json) emit({ decision: 'allow' })
})

try {
  await cli.parseAsync()
} catch (error) {
  if (error instanceof CommanderError && error.exitCode === 0) {
    if (json) emit({ text: help.trim() })
  } else {
    const message = error instanceof Error ? error.message : String(error)
    if (json) emit({ error: message, ...(process.argv[2] === 'hook' ? { decision: 'deny' } : {}) })
    else if (!(error instanceof CommanderError))
      console.error(tr('CapyFlow error', 'CapyFlow 错误') + ': ' + message)
    process.exitCode = 1
  }
}
