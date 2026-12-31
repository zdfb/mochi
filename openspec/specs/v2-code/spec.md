# v2-code Specification

## Purpose
为本地项目提供编码预览能力，保持界面状态与实际执行一致，并确保操作结果可验证。Monaco、多标签、文件树、Diff、搜索、PTY 和外部 IDE 跳转。

## Requirements

### Requirement: 编码预览
Mochi SHALL 满足以下约束。
- Q44 Monaco、多标签、文件树、Diff、搜索、PTY 和外部 IDE 跳转。
- Q45 内置预览支持独立端口、设备尺寸、元素选取、截图、控制台、Playwright 和并排比较。

#### Scenario: 并排预览工作树
- **WHEN** 并排预览工作树
- **THEN** 使用独立端口并准确关联任务
