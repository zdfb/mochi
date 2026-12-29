## Context
参见 docs/v2-architecture.md，前置阶段 0。
## Goals / Non-Goals
- Q7 系统、应用内置、Mochi 托管及自定义路径共存，优先复用已有安装。
- Q8 兼容 CLI 配置，可选择独立 Profile、账号和模型。
- Q28 四种工具均提供检测、安装、升级、修复、卸载、版本锁定和诊断。托管版可回退，忙碌时延后升级。
- Q29 内置 Codex、Claude、DSH、Pi，扩展自定义 CLI、ACP 和插件。
- Q30 原生和托管 Provider 共存，按真实协议和模型能力过滤组合。
- Q31 多账号独立配置目录，支持连接测试、使用范围和真实用量，未知明确标注。
- Q66 无市场，支持本地和指定 GitHub 来源扩展。
## Decisions
托管升级失败时，原版本和系统工具仍可用。
## Risks / Trade-offs
中断或权限不足时保留现场，停止依赖任务，显式重试。
