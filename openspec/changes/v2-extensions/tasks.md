## 1. 技能工具
- [ ] 1.1 编写覆盖请求未授权工具的回归测试
- [x] 1.2 实现并验证 Q32 Skill Center 支持本地及 GitHub 安装、编辑、依赖检查、版本回退和项目、角色、成员分配。
- [ ] 1.3 实现并验证 Q33 本地 MCP Gateway 管理共享连接、工具过滤、调用日志和原生配置兼容。
## 2. 验收
- [ ] 2.1 验证拦截并记录
- [ ] 2.2 测试、构建、双轴审查，人工验收后归档

## 验证记录
- Q32 tests/skills.test.mjs 覆盖 SQLite 版本、项目隔离、角色成员选择、缺失依赖阻止分配和 GitHub 预览地址限制。GitHub 使用注入的 HTTP 响应，未实测公网下载。tests/skills-ui.mjs 使用 Chrome 导入本地文件、编辑、回退并验证成员实际收到的提示词。tests/repair.test.mjs 验证审批后版本锁定和双轴隔离。支持范围见 docs/skill-center.md。
