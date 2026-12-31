# v2-extensions Specification

## Purpose
为本地项目提供技能工具能力，保持界面状态与实际执行一致，并确保操作结果可验证。Skill Center 支持本地及 GitHub 安装、编辑、依赖检查、版本回退和项目、角色、成员分配。

## Requirements

### Requirement: 技能工具
Mochi SHALL 满足以下约束。
- Q32 Skill Center 支持本地及 GitHub 安装、编辑、依赖检查、版本回退和项目、角色、成员分配。
- Q33 本地 MCP Gateway 管理共享连接、工具过滤、调用日志和原生配置兼容。

#### Scenario: 请求未授权工具
- **WHEN** 请求未授权工具
- **THEN** 拦截并记录
