---
id: upgrade-guide
baseline:
  source: existing-project
  commit: faec650370a253f910f8ce3431f5f8083a49bba6
---
# upgrade-guide

## Confirmed requirements

在简中、英文、繁中和日文 README 提供升级入口，手册说明从源码或安装包升级 CLI、逐个工作区预览和应用更新、核对旧任务并处理警告。只改文档，不改变 CLI 行为或其他项目。

## Observed behavior

简中和英文手册简述继续旧变更；全局安装与当前工作区接入更新独立执行。

Source: faec650 docs/guide.zh-CN.md:75-79, src/installer.ts:81-135, tests/package-smoke.mjs:62-87
