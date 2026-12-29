# Mochi 2.0 · 待人工审核

编号用于引用，按依赖执行。先审 P0、P1、P2、P4 和 P8。[架构与内存预算](v2-architecture.md)

## [P0 基础迁移](../openspec/changes/v2-foundation/specs/v2-foundation/spec.md) · 前置阶段 无

- Q55 纯本地，无 Mochi 账号。
- Q56 仅本机访问，无远程服务。
- Q57 全局 SQLite、可选项目配置、Keychain 分离，迁移 v1 数据。
- Q58 依赖系统备份，不开发自动备份系统。
- Q64 仅 Apple Silicon macOS，交付 app、DMG、ZIP 和校验和。
- Q69 迁移 Tauri 2、Rust、React，Node 适配进程按需启动。
- Q70 内存预算按场景实测，分别报告应用和完整进程树。

## [P1 文件夹](../openspec/changes/v2-workspace/specs/v2-workspace/spec.md) · 前置阶段 0

- Q5 打开任意文件夹即可浏览和讨论。并行开发前引导初始化 Git，不自动建仓或扩大目录范围。
- Q23 首次启动展示欢迎页，后续可恢复项目、频道、布局、文件和草稿。
- Q24 多项目标签、独立窗口、后台任务和统一 Inbox。
- Q25 自由组合多个目录，各自维护 Git、测试、权限和合并结果。
- Q26 打开时仅本地静态扫描，深度模型分析需确认，支持增量更新。
- Q27 可跳过的初始化向导，仅建议缺失项，写入前预览。

## [P2 工具管理](../openspec/changes/v2-agents/specs/v2-agents/spec.md) · 前置阶段 0

- Q7 系统、应用内置、Mochi 托管及自定义路径共存，优先复用已有安装。
- Q8 兼容 CLI 配置，可选择独立 Profile、账号和模型。
- Q28 四种工具均提供检测、安装、升级、修复、卸载、版本锁定和诊断。托管版可回退，忙碌时延后升级。
- Q29 内置 Codex、Claude、DSH、Pi，扩展自定义 CLI、ACP 和插件。
- Q30 原生和托管 Provider 共存，按真实协议和模型能力过滤组合。
- Q31 多账号独立配置目录，支持连接测试、使用范围和真实用量，未知明确标注。
- Q66 无市场，支持本地和指定 GitHub 来源扩展。

## [P3 会话调度](../openspec/changes/v2-runtime/specs/v2-runtime/spec.md) · 前置阶段 2

- Q20 分类处理网络、额度、登录、上下文及测试失败。跨提供商交接须在项目授权名单内。
- Q21 Codex、Claude Code、Pi 统一通过 CLI 提供流式会话及恢复，DSH 使用 headless CLI，区分原生恢复与摘要重建。
- Q22 团队策略和执行工具共同限制权限，不能落实时阻止受限自动操作。
- Q71 按空闲、压力、可恢复性休眠，保护活动任务。
- Q72 节能、均衡、性能及自定义策略，按内存压力和硬件动态调度。

## [P4 团队](../openspec/changes/v2-teams/specs/v2-teams/spec.md) · 前置阶段 3

- Q1 成员身份独立于执行工具，支持指定备用 Agent。
- Q2 Lead 自主分工和修复，永久增员、规格变动与主分支合并须人工批准。
- Q3 全局成员库与模板可复用，项目和需求可覆盖配置，记忆隔离。
- Q4 同一工具允许多实例与临时 Worker，独立会话和工作目录。
- Q11 简单和专家设置，按能力显示模型、推理强度、权限及工具。
- Q12 人格模板、Prompt 与偏好记忆不得覆盖工程规范。
- Q13 Lead 按规模直接实现、委派或组织子团队。
- Q17 预授权范围内自动创建临时成员，默认最多四个，越界申请审批。
- Q18 默认扁平团队，按需分组和子负责人，委派深度默认两级。

## [P5 聊天](../openspec/changes/v2-chat/specs/v2-chat/spec.md) · 前置阶段 1,4

- Q9 Chat 默认，Code、Board、Office 共用工作状态。
- Q10 专业工作台配治愈系角色，代码区保持清晰。
- Q14 公共频道、任务 Thread、内部协作均可追溯，重要结论回传。
- Q15 极简、协作、完整三档事件展示，默认协作。
- Q16 允许排队、纠偏、暂停、停止和跨成员并行，显式提示不支持的操作。
- Q38 四栏可拖拽折叠，布局记忆、专注模式。
- Q39 抹茶、樱花、薰衣草、午夜、炭黑及跟随系统，支持字体、密度、强调色和动画设置。
- Q41 分开显示连接和工作状态，提供成员详情及时间线。
- Q42 成员和小组提及、文件引用、命令补全、图片和文档附件、草稿、历史及队列。
- Q43 消息编辑、重试、换人、分叉、引用、固定与转任务，代码回滚另行确认。

## [P6 技能工具](../openspec/changes/v2-extensions/specs/v2-extensions/spec.md) · 前置阶段 2,4

- Q32 Skill Center 支持本地及 GitHub 安装、编辑、依赖检查、版本回退和项目、角色、成员分配。
- Q33 本地 MCP Gateway 管理共享连接、工具过滤、调用日志和原生配置兼容。

## [P7 记忆](../openspec/changes/v2-memory/specs/v2-memory/spec.md) · 前置阶段 1,4

- Q19 用户、项目、成员、需求四层记忆，可编辑删除并追溯来源，候选知识需确认。

## [P8 交付](../openspec/changes/v2-delivery/specs/v2-delivery/spec.md) · 前置阶段 5,6,7,9

- Q6 推荐 Chat、Quick、Task、Spec 模式，允许覆盖。Mochi 自身开发固定使用 Spec。
- Q49 发起需求直接进入流程，无需求池。
- Q50 多 Change 并行，检测仓库、规格、接口及任务冲突，记录依赖。
- Q51 明确缺陷最多自动修复三轮，逐轮重测重审并保留报告，歧义或超限转人工。
- Q52 严格保留 Standards 与 Spec 两个独立审查轴。
- Q53 固定工作流，无自定义流程编辑器。
- Q54 仅由用户发起，在授权范围内持续推进，不自主创建新需求。

## [P9 版本控制](../openspec/changes/v2-git/specs/v2-git/spec.md) · 前置阶段 1,3

- Q34 每个变更独立集成树，动态分配 Worker 工作树，安全复用，保留失败现场。
- Q35 消息、任务、变更三级快照，可预览并选择性恢复，保护后续手动修改。
- Q36 项目 Git 策略模板，自动提交已验证任务，主分支合并、推送和合并 PR 需人工确认。

## [P10 编码预览](../openspec/changes/v2-code/specs/v2-code/spec.md) · 前置阶段 5,9

- Q44 Monaco、多标签、文件树、Diff、搜索、PTY 和外部 IDE 跳转。
- Q45 内置预览支持独立端口、设备尺寸、元素选取、截图、控制台、Playwright 和并排比较。

## [P11 任务视图](../openspec/changes/v2-board/specs/v2-board/spec.md) · 前置阶段 8

- Q46 看板、依赖图、列表及时间线共享跨变更状态，拖动遵守门禁。

## [P12 角色办公室](../openspec/changes/v2-office/specs/v2-office/spec.md) · 前置阶段 5

- Q40 首批十二个原创角色，头像、半身、动作、装饰、自定义上传与状态动画。
- Q47 PixiJS 等距 2D 像素办公室，真实状态驱动工位、会议与互动，支持布局调整。
- Q48 不开发桌面宠物。

## [P13 后台服务](../openspec/changes/v2-daemon/specs/v2-daemon/spec.md) · 前置阶段 0,3

- Q37 独立本机 Daemon 服务桌面、CLI 和本机 Web，禁止远程访问。
- Q59 Inbox、菜单栏、系统通知和勿扰模式，默认仅关键事项。
- Q60 生命周期可配置，关闭窗口后台继续，默认不开机启动，中断恢复不重复副作用。

## [P14 设置统计](../openspec/changes/v2-settings/specs/v2-settings/spec.md) · 前置阶段 5,13

- Q61 按时间、项目、成员、模型、账号和需求统计用量、费用、耗时、成功率与重试，标注估算。
- Q62 仅基础快捷键。
- Q63 简体中文默认，可切英文，保留原始日志和标识。

## [P15 发布](../openspec/changes/v2-release/specs/v2-release/spec.md) · 前置阶段 8,10,11,12,13,14

- Q65 Mochi 手动更新，与工具升级分离。
- Q67 隔离临时仓库使用真实 Agent 测试会话、交接、工作树与完整交付，不推送。
- Q68 全量验收，源码、文档、测试报告、归档与标签齐备，外部限制明确标注。
