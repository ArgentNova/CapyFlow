---
feature: workflow-status
depends_on: []
decisions: []
---
# Design: workflow-status

保留 v1 选择及进度文件。按实际根目录和分支解析选择，基线异常单独告警。CLI、JSON、工作区选项、恢复和上下文提示统一语义。用本地 Git 历史说明交付提交是否包含在当前历史中，保留原始记录。用临时 Git 仓库覆盖合并前后、同提交切分支、分离 HEAD、独立工作树、基线变化、写入保护与真实内容变化；验证升级兼容。
