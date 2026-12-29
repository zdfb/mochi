## 1. 交付
- [x] 1.1 编写覆盖第三轮修复仍失败的回归测试
- [x] 1.2 实现并验证 Q6 推荐 Chat、Quick、Task、Spec 模式，允许覆盖。Mochi 自身开发固定使用 Spec。
- [x] 1.3 实现并验证 Q49 发起需求直接进入流程，无需求池。
- [x] 1.4 实现并验证 Q50 多 Change 并行，检测仓库、规格、接口及任务冲突，记录依赖。
- [x] 1.5 实现并验证 Q51 明确缺陷最多自动修复三轮，逐轮重测重审并保留报告，歧义或超限转人工。
- [x] 1.6 实现并验证 Q52 严格保留 Standards 与 Spec 两个独立审查轴。
- [x] 1.7 实现并验证 Q53 固定工作流，无自定义流程编辑器。
- [x] 1.8 实现并验证 Q54 仅由用户发起，在授权范围内持续推进，不自主创建新需求。
## 2. 验收
- [x] 2.1 验证停止并保留两轴报告
- [ ] 2.2 测试、构建、双轴审查，人工验收后归档

## 验证记录
- Q50 tests/workflow.test.mjs 覆盖已有频道占用变更 ID 和无效 ID，在创建频道或启动工作区之前拒绝。真实 OpenSpec 审批在冲突时保持原提交，依赖满足后将关联频道及提交写入审批记录。
- Q50 tests/coordination.test.mjs 验证同目标分支提示、能力名、声明的 HTTP 方法与路径、任务写入前缀冲突。没有路径限制的任务占用全部路径。审批时同步预留范围，互不冲突的变更可并行。验证循环依赖、已合并提交的本地祖先检查和需确认的快进同步。远端 PR 合并后，须先在本地更新目标分支。
- Q50 tests/delivery-ui.mjs 在审批页打开时另起变更，验证依赖选中、禁止审批、解除依赖及后续完整交付。检测依据是 OpenSpec 声明，无法推断未声明的运行时接口。
- Q6、Q49 tests/modes.test.mjs 使用真实 Git 和 OpenSpec，验证 Quick 单项范围、项目命令验证、Task 分解后 RED/GREEN/REFACTOR、共同审批及双轴审查。tests/delivery-ui.mjs 验证推荐和覆盖后直接发起 Spec。tests/onboarding-ui.mjs 验证 Chat 不初始化 Git 和 OpenSpec。tests/ui.mjs 验证 Mochi 项目锁定 Spec。推荐使用本地关键词规则，无模型调用，缺省 API 请求继续走 Spec。
- Q51、Q52 tests/repair.test.mjs 通过真实 OpenSpec、Git、Node 测试命令和可控 Agent 响应验证首轮及三轮修复。四个提交分别运行 RED、GREEN、REFACTOR 和集成验证，两个独立审查员分别收到 STANDARDS.md 与当前变更规格。第四次仍阻塞时留在人工处理阶段，拒绝归档。tests/v2.test.mjs 另覆盖决策歧义。每轮历史保留双轴报告、审查员、提交及每条集成命令末尾 2000 字符。修复范围沿用原任务的授权路径并集。
- Q53、Q54 tests/modes.test.mjs 通过本地 HTTP API 验证固定阶段限制、空需求和自定义工作流拒绝。模拟模型输出包含发起需求、审批、阶段和命令的 JSON，验证仅存为消息、不新增变更、不更改配置与工作目录。
