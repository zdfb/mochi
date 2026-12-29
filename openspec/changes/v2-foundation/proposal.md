## Why

现有工作台围绕固定成员和单一 Git 仓库设计，为了让本地研发团队灵活调配工具并控制常驻内存，本次将基础迁移作为独立能力进行验收和交付。

## What Changes
- Q55 纯本地，无 Mochi 账号。
- Q56 仅本机访问，无远程服务。
- Q57 全局 SQLite、可选项目配置、Keychain 分离，迁移 v1 数据。
- Q58 依赖系统备份，不开发自动备份系统。
- Q64 仅 Apple Silicon macOS，交付 app、DMG、ZIP 和校验和。
- Q69 迁移 Tauri 2、Rust、React，Node 适配进程按需启动。
- Q70 内存预算按场景实测，分别报告应用和完整进程树。

## Capabilities
### New Capabilities
- `v2-foundation` 基础迁移

## Impact
前置阶段 无，保留原有审批和隔离约束。
