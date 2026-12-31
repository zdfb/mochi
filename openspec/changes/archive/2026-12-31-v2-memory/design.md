## Context
参见 docs/v2-architecture.md，前置阶段 1,4。
## Goals / Non-Goals
- Q19 用户、项目、成员、需求四层记忆，可编辑删除并追溯来源，候选知识需确认。
## Decisions
成员跨项目切换时，不泄露其他项目记忆。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
