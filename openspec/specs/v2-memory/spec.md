# v2-memory Specification

## Purpose
为本地项目提供记忆能力，保持界面状态与实际执行一致，并确保操作结果可验证。用户、项目、成员、需求四层记忆，可编辑删除并追溯来源，候选知识需确认。

## Requirements

### Requirement: 记忆
Mochi SHALL 满足以下约束。
- Q19 用户、项目、成员、需求四层记忆，可编辑删除并追溯来源，候选知识需确认。

#### Scenario: 成员跨项目切换
- **WHEN** 成员跨项目切换
- **THEN** 不泄露其他项目记忆
