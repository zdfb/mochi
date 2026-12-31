## 1. 技能工具
- [x] 1.1 编写覆盖请求未授权工具的回归测试
- [x] 1.2 实现并验证 Q32 Skill Center 支持本地及 GitHub 安装、编辑、依赖检查、版本回退和项目、角色、成员分配。
- [x] 1.3 实现并验证 Q33 本地 MCP Gateway 管理共享连接、工具过滤、调用日志和原生配置兼容。
## 2. 验收
- [x] 2.1 验证拦截并记录
- [x] 2.2 测试、构建、双轴审查，人工验收后归档

## 验证记录
- Q32 tests/skills.test.mjs 覆盖 SQLite 版本、项目隔离、角色成员选择、缺失依赖阻止分配和 GitHub 预览地址限制。GitHub 使用注入的 HTTP 响应，未实测公网下载。tests/skills-ui.mjs 使用 Chrome 导入本地文件、编辑、回退并验证成员实际收到的提示词。tests/repair.test.mjs 验证审批后版本锁定和双轴隔离。支持范围见 docs/skill-center.md。
- Q33 tests/gateway.test.mjs 使用本地 stdio 子进程验证并发连接复用、拒绝未授权调用、记录且排除参数、项目隔离、会话过期、空闲休眠和变更后重新授权。HTTP 测试用替身 CLI 启动内置真实 Pi MCP 客户端，验证发现工具过滤及凭证失效。Codex、Claude Code 和 Pi 的聊天启动参数另有测试，真实模型触发工具调用尚未验收。
- tests/gateway-ui.mjs 通过 Chrome 验证用户取消启动、确认启动、勾选工具与成员、再次打开检查和撤销。兼容范围见 docs/mcp-gateway.md，导入限本地 stdio 原生配置。
- 目录复核。tests/extensions.test.mjs 覆盖 CLI 和 ACP 扩展在可执行文件校验后再次核对排队前的目录身份，失效时在启动前停止。

功能验收 dc473d4，内存复验 b57a5c6。[验收报告](../../../../docs/mochi-2.0-acceptance.md)
