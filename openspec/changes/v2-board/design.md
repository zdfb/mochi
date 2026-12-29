## Context
参见 docs/v2-architecture.md，前置阶段 8。
## Goals / Non-Goals
- Q46 看板、依赖图、列表及时间线共享跨变更状态，拖动遵守门禁。
## Decisions
拖动未审批任务时，拒绝越过门禁并同步各视图。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
