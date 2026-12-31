## Context
参见 docs/v2-architecture.md，前置阶段 0,3。
## Goals / Non-Goals
- Q37 独立本机 Daemon 服务桌面、CLI 和本机 Web，禁止远程访问。
- Q59 Inbox、菜单栏、系统通知和勿扰模式，默认仅关键事项。
- Q60 生命周期可配置，关闭窗口后台继续，默认不开机启动，中断恢复不重复副作用。
## Decisions
关闭窗口后重连时，不重复启动任务。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
