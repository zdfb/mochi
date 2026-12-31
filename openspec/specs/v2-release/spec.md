# v2-release Specification

## Purpose
为本地项目提供发布能力，保持界面状态与实际执行一致，并确保操作结果可验证。Mochi 手动更新，与工具升级分离。

## Requirements

### Requirement: 发布
Mochi SHALL 满足以下约束。
- Q65 Mochi 手动更新，与工具升级分离。
- Q67 隔离临时仓库使用真实 Agent 测试会话、交接、工作树与完整交付，不推送。
- Q68 全量验收，源码、文档、测试报告、归档与标签齐备，外部限制明确标注。

#### Scenario: 真机验证未完成
- **WHEN** 真机验证未完成
- **THEN** 不标记全量通过
