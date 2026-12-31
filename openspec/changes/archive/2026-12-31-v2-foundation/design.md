## Context
参见 docs/v2-architecture.md，前置阶段 无。
## Goals / Non-Goals
- Q55 纯本地，无 Mochi 账号。
- Q56 仅本机访问，无远程服务。
- Q57 全局 SQLite、可选项目配置、Keychain 分离，迁移 v1 数据。
- Q58 依赖系统备份，不开发自动备份系统。
- Q64 仅 Apple Silicon macOS，交付 app、DMG、ZIP 和校验和。
- Q69 迁移 Tauri 2、Rust、React，Node 适配进程按需启动。
- Q70 内存预算按场景实测，分别报告应用和完整进程树。
## Decisions
重复启动时，旧数据可读且迁移只执行一次。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
