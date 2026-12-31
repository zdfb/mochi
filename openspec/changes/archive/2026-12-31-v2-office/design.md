## Context
参见 docs/v2-architecture.md，前置阶段 5。
## Goals / Non-Goals
- Q40 首批十二个原创角色，头像、半身、动作、装饰、自定义上传与状态动画。
- Q47 PixiJS 等距 2D 像素办公室，真实状态驱动工位、会议与互动，支持布局调整。
- Q48 不开发桌面宠物。
## Decisions
隐藏办公室时，停止渲染并在返回时同步状态。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
