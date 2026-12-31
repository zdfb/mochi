## Context
参见 docs/v2-architecture.md，前置阶段 5,9。
## Goals / Non-Goals
- Q44 Monaco、多标签、文件树、Diff、搜索、PTY 和外部 IDE 跳转。
- Q45 内置预览支持独立端口、设备尺寸、元素选取、截图、控制台、Playwright 和并排比较。
## Decisions
并排预览工作树时，使用独立端口并准确关联任务。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
