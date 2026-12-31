# v2-board Specification

## Purpose
为本地项目提供任务视图能力，保持界面状态与实际执行一致，并确保操作结果可验证。看板、依赖图、列表及时间线共享跨变更状态，拖动遵守门禁。

## Requirements

### Requirement: 任务视图
Mochi SHALL 满足以下约束。
- Q46 看板、依赖图、列表及时间线共享跨变更状态，拖动遵守门禁。

#### Scenario: 拖动未审批任务
- **WHEN** 拖动未审批任务
- **THEN** 拒绝越过门禁并同步各视图
