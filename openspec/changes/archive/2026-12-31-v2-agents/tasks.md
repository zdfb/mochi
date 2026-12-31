## 1. 工具管理
- [x] 1.1 编写覆盖托管升级失败的回归测试
- [x] 1.2 实现并验证 Q7 系统、应用内置、Mochi 托管及自定义路径共存，优先复用已有安装。
- [x] 1.3 实现并验证 Q8 兼容 CLI 配置，可选择独立 Profile、账号和模型。
- [x] 1.4 实现并验证 Q28 四种工具均提供检测、安装、升级、修复、卸载、版本锁定和诊断。托管版可回退，忙碌时延后升级。
- [x] 1.5 实现并验证 Q29 内置 Codex、Claude、DSH、Pi，扩展自定义 CLI、ACP 和插件。
- [x] 1.6 实现并验证 Q30 原生和托管 Provider 共存，按真实协议和模型能力过滤组合。
- [x] 1.7 实现并验证 Q31 多账号独立配置目录，支持连接测试、使用范围和真实用量，未知明确标注。
- [x] 1.8 实现并验证 Q66 无市场，支持本地和指定 GitHub 来源扩展。
## 2. 验收
- [x] 2.1 验证原版本和系统工具仍可用
- [x] 2.2 测试、构建、双轴审查，人工验收后归档

## 验证记录
- tests/profiles.test.mjs 覆盖四种配置目录环境变量、默认凭据隔离、项目权限、会话分离和用量缺失。使用测试 CLI 验证连接和聊天统计。tests/ui.mjs 验证绑定及跨项目过滤。
- 真实供应商账号联调另见发布验收。配置文件、Keychain 与实际登录身份由各 CLI 管理。同一目录内切换身份不会改变 Mochi 账号 ID。
- tests/v2.test.mjs 验证 Pi 四类来源切换和卸载保留系统文件，托管安装失败保留旧版本，延后升级、取消、预发布版本锁定和同版本修复。延后队列仅在当前服务进程中有效，崩溃后不重放安装。
- Q30 部分验证。docs/managed-providers.md 记录 Codex Responses、Claude Code Messages 与原生配置共存方式。tests/profiles.test.mjs 和 tests/ui.mjs 验证协议限制、项目范围、模型锁定、图片和推理选项。tests/provider-wire.mjs 使用本机 Codex 0.180.0-alpha.5.1 与 Claude Code 2.1.358，四次调用均通过回环模拟服务校验。图片能力仍依赖用户确认，真实上游模型能力未完成验收。
- Q30 图片能力更新：取消手动勾选。托管账号默认仅文本，随机色带识别成功才启用图片。tests/profiles.test.mjs 验证伪造勾选无效、成功、关闭、复测失败和 CLI 来源切换。tests/provider-wire.mjs 通过真实 Codex、Claude Code CLI，将 PNG 发给本地模拟服务并从实际请求像素恢复答案。另在临时目录对本机原生 Codex 调用 server/vision.mjs 的 checkVision，真实模型返回正确。Claude 外部模型与托管上游账号仍未完成实测。
- Q29 / Q66：项目扩展支持本机 CLI、ACP stdio 和声明式 JSON 适配器。tests/extensions.test.mjs 覆盖执行文件变更、项目隔离、ACP 协商、按会话流式过滤、拒绝文件请求、取消、固定提交和清单限制。tests/extensions-ui.mjs 验证浏览器本地清单预览、项目绑定、Lead 切换和进程回复。协议对端为独立测试进程。使用限制见 docs/extensions.md。
- Q66 真实 GitHub 来源验证：previewExtension 从提交 4b94f182db44144b9ca9fbd0f7c04271a76533bc 读取 examples/extensions/codex-stdin.json，返回名称 Codex stdin、协议 cli 和全部五项参数，未执行远端代码。Q29 仍待第三方 ACP 实际联调。
- Q28 真实连接复测。Codex 和 DSH 通过随机文件读取，Codex 用时 134 秒，检测超时调整为 240 秒。Pi 缺少登录、Claude Code 当前模型不可用，界面分别提示 /login 和 /model。tests/connection-errors.test.mjs 检查托管账号提示、文件不匹配和错误脱敏。
- Q29 第三方 ACP 联调完成。tests/acp-wire.mjs 通过项目注册、授权解析、真实 stdio 协商、临时会话、流式回复和 end_turn。实测两个不同版本的 Codex ACP，具体版本与模型标识见 docs/extensions.md。上游 Responses 为本机测试服务，不能替代 Q30 托管账号验证和 Q67 四种 CLI 实机交付。
- Q28、Q30 连接复测开始时清除旧状态。配置目录失效或钥匙串读取失败均写入脱敏诊断，并使用与图片检测相同的凭据读取接口。tests/profiles.test.mjs 覆盖目录恢复、模拟钥匙串异常、重新通过以及内置 Pi 路径随来源切换。tests/ui.mjs 验证默认与独立账号启动命令的路径引用。2avs4Z 预览包的 Node 启动 Pi --version 实测为 1.12.0。未替用户登录，真实上游权限仍待验收。
- Q30 在 236f2fa 上经 addAccount 和 executionAccount 创建临时 Claude Code 托管账号，本机回环转发仅接受随机凭据和指定模型的 Messages 请求。内网 deepseek-v41 文本与随机色带两次均返回 HTTP 200，精确文本和 checkVision 均通过。独立原生配置 Claude Code、Pi 已通过同一模型两轮续接。托管测试注入临时凭据，未覆盖系统钥匙串和外部 HTTPS。Codex 托管 Responses 仅有回环协议测试，未使用内网凭据。

功能验收 dc473d4，内存复验 b57a5c6。[验收报告](../../../../docs/mochi-2.0-acceptance.md)
