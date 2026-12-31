## Context
参见 docs/v2-architecture.md，前置阶段 8,10,11,12,13,14。
## Goals / Non-Goals
- Q65 Mochi 手动更新，与工具升级分离。
- Q67 隔离临时仓库使用真实 Agent 测试会话、交接、工作树与完整交付，不推送。
- Q68 全量验收，源码、文档、测试报告、归档与标签齐备，外部限制明确标注。
## Decisions
真机验证未完成时，不标记全量通过。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
