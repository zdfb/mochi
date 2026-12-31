# v2-delivery Specification

## Purpose
为本地项目提供交付能力，保持界面状态与实际执行一致，并确保操作结果可验证。推荐 Chat、Quick、Task、Spec 模式，允许覆盖。Mochi 自身开发固定使用 Spec。

## Requirements

### Requirement: 交付
Mochi SHALL 满足以下约束。
- Q6 推荐 Chat、Quick、Task、Spec 模式，允许覆盖。Mochi 自身开发固定使用 Spec。
- Q49 发起需求直接进入流程，无需求池。
- Q50 多 Change 并行，检测仓库、规格、接口及任务冲突，记录依赖。
- Q51 明确缺陷最多自动修复三轮，逐轮重测重审并保留报告，歧义或超限转人工。
- Q52 严格保留 Standards 与 Spec 两个独立审查轴。
- Q53 固定工作流，无自定义流程编辑器。
- Q54 仅由用户发起，在授权范围内持续推进，不自主创建新需求。

#### Scenario: 第三轮修复仍失败
- **WHEN** 第三轮修复仍失败
- **THEN** 停止并保留两轴报告
