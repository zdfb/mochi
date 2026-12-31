## Context
参见 docs/v2-architecture.md，前置阶段 2,4。
## Goals / Non-Goals
- Q32 Skill Center 支持本地及 GitHub 安装、编辑、依赖检查、版本回退和项目、角色、成员分配。
- Q33 本地 MCP Gateway 管理共享连接、工具过滤、调用日志和原生配置兼容。
## Decisions
请求未授权工具时，拦截并记录。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
