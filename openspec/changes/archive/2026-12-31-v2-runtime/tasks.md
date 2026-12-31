## 1. 会话调度
- [x] 1.1 编写覆盖内存压力高的回归测试
- [x] 1.2 实现并验证 Q20 分类处理网络、额度、登录、上下文及测试失败。跨提供商交接须在项目授权名单内。
- [x] 1.3 实现并验证 Q21 Codex、Claude Code、Pi 统一通过 CLI 提供流式会话及恢复，DSH 使用 headless CLI，区分原生恢复与摘要重建。
- [x] 1.4 实现并验证 Q22 团队策略和执行工具共同限制权限，不能落实时阻止受限自动操作。
- [x] 1.5 实现并验证 Q71 按空闲、压力、可恢复性休眠，保护活动任务。
- [x] 1.6 实现并验证 Q72 节能、均衡、性能及自定义策略，按内存压力和硬件动态调度。
## 2. 验收
- [x] 2.1 验证暂停新任务且保护运行任务
- [x] 2.2 测试、构建、双轴审查，人工验收后归档

## 验证记录
- Q20 tests/teams.test.mjs 覆盖网络、登录、额度、会话超限和测试失败。授权名单、CLI 工具权限和频道预算共同约束交接。原生会话失效时先清除旧标识，保留本轮输入，用近期讨论摘录在原提供商重试一次，失败后不继续交接。
- tests/cli.test.mjs 覆盖 Codex、Claude Code、Pi 非零退出时解析最后一条结构化错误。测试使用协议样例，真实账号恢复仍需独立验收。
- Q71 每轮 CLI 退出后，原生续接 ID 单独保存在 SQLite。节能、均衡、性能分别保留 0、1、3 个空闲标识，均衡与性能最长分别保留 5、15 分钟，自定义沿用均衡缓存。压力升高时淘汰空闲标识。tests/scheduler.test.mjs 验证压力、超时、活动保护、数据库重开后恢复和状态快照隔离。
- Q72 同项目的多个频道共享并发限制，其他项目可利用剩余名额。全局上限受模式、可用 CPU 和每 2 GiB 内存一个并发名额约束。压力未知时只允许一个，压力高时停止新派发。tests/scheduler.test.mjs 与 tests/v2.test.mjs 使用可控硬件和压力输入验证。
- Q22 项目、频道、成员取最严格的工具权限。tests/teams.test.mjs、tests/onboarding.test.mjs、tests/cli.test.mjs 与 tests/teams-ui.mjs 验证权限变更隔离会话和分析预览、受限 Pi 禁用扩展、无法落实的 Codex 和 DSH 在调用前拦截且不扣预算。
- Q21 Pi 首轮用 --session-id 创建，续接用 --session 查找。真实内置 Pi 在随机缺失 ID 下返回 No session found matching，已验证归为上下文失效，避免自动创建空会话后误标原生续接。登录后多轮生成仍待验证。
- Q21 node tests/live-cli.mjs pi claude codex dsh 实测，Codex 读出随机标记后在文件移走的第二轮通过原生续接复述，DSH headless 读取通过。Pi 提示登录，Claude Code 返回未分类错误，整组退出码 1。
- Q20、Q21 在 2712bb0 上对 Claude Code、Pi、Codex 使用独立临时仓库连续两轮复述随机标记，核对会话 ID、输出片段拼接结果与最终文本。Claude Code 两轮分别收到 7、6 个片段，Pi 收到 8、6 个，Codex exec --json 每轮收到 1 条完整 agent_message 事件，未证明逐字输出。DSH headless 以摘要重建通过真实交付测试。tests/teams.test.mjs 补充 Pi 缺少 API key 的登录分类。
- Q22 server/index.mjs 在排队前记录项目和执行目录的身份，解析账号后、启动 CLI 前再次检查。tests/workflow.test.mjs 验证分别替换同路径项目或工作树时拒绝启动。
- Q21 复验通过。删除随机标记文件后，Codex、Claude Code、Pi 均在原会话准确复述，两轮分别收到 2/1、4/4、4/4 个片段。DSH headless 读取通过，恢复方式仍为摘要重建。补测 Pi 工具前说明与最终消息分离，以及连续片段后暂停时界面刷新。

功能验收 dc473d4，内存复验 b57a5c6。[验收报告](../../../../docs/mochi-2.0-acceptance.md)
