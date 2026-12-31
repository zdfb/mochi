## Context
参见 docs/v2-architecture.md，前置阶段 2。
## Goals / Non-Goals
- Q20 分类处理网络、额度、登录、上下文及测试失败。跨提供商交接须在项目授权名单内。
- Q21 Codex、Claude Code、Pi 统一通过 CLI 提供流式会话及恢复，DSH 使用 headless CLI，区分原生恢复与摘要重建。
- Q22 团队策略和执行工具共同限制权限，不能落实时阻止受限自动操作。
- Q71 按空闲、压力、可恢复性休眠，保护活动任务。
- Q72 节能、均衡、性能及自定义策略，按内存压力和硬件动态调度。
## Decisions
内存压力高时，暂停新任务且保护运行任务。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
