## 1. 发布
- [x] 1.1 编写覆盖真机验证未完成的回归测试
- [x] 1.2 实现并验证 Q65 Mochi 手动更新，与工具升级分离。
- [x] 1.3 实现并验证 Q67 隔离临时仓库使用真实 Agent 测试会话、交接、工作树与完整交付，不推送。
- [ ] 1.4 实现并验证 Q68 全量验收，源码、文档、测试报告、归档与标签齐备，外部限制明确标注。
## 2. 验收
- [x] 2.1 验证不标记全量通过
- [ ] 2.2 测试、构建、双轴审查，人工验收后归档

## 验证记录
- tests/release.test.mjs 验证未执行、模拟、提交不匹配、未隔离、推送过或未完成真实会话、交接、工作树和完整交付均不能通过记录检查。npm run release:check 无证据时退出失败。字段齐全仍需复核真实记录。
- Apple Silicon 预览包通过 tests/preview-macos.mjs，已验证 ZIP 和 DMG 校验和、挂载及解压后的临时签名、隔离启动和已认证服务查询。启动日志有 sandbox_extension_issue_file_to_process 警告，未验证发布版所有窗口功能。没有公证、正式标签或全量通过声明。详见 docs/macos-preview.md。

- Q65 手动更新。点击 Mochi 或“外观设置 → 关于与更新”检查正式版，固定打开 zdfb/mochi 发布页，手动下载、校验和替换，不触发工具管理。tests/updates.test.mjs 覆盖版本比较、预览升级、缺失版本、异常响应、平台和摘要过滤。真实 GitHub 查询本次未找到公开正式版。tests/updates-ui.mjs 用测试发布记录验证无自动检查、错误重试、篡改拒绝及不触发工具升级。已在 Chrome 用真实预览 ZIP（114693500 字节）及 DMG（236741294 字节）验证分块 SHA-256，结果与打包输出一致。未从线上安装新正式版，未替换用户应用。
- 本次 Apple Silicon Release 构建及 tests/preview-macos.mjs 通过。ZIP 和 DMG 采用临时签名，仍有 rust-objcopy 调试信息剥离和临时目录 sandbox_extension_issue_file_to_process 警告。预览构建不代表整版验收。
- Q67 新增 tests/live-delivery.mjs 和样例范围回归，见 docs/live-delivery.md。开发中 DSH headless 完成七阶段共十次调用。Pi 登录与 Claude Code 模型权限尚未就绪。开发工作树上的演练不计入候选提交验收。
- beb94bf 干净工作树上的 DSH 复测第一次在 GREEN 阶段退出，未获得具体原因。同一提交再次运行 10 次调用通过全部七阶段，首尾均干净、无推送，耗时约 71 秒。保留第一次失败记录，后续报告增加 check 字段区分调用、样例 JSON、范围或数据、规格和工作流错误。该结果仅对应本次提交和本机 DSH。
- Codex 开发演练（基于 e220f25，含当时未提交的验收脚本）共 10 次真实调用，通过两轮会话、澄清、规格、交接、工作树、TDD 与双轴审查、归档合并七阶段，无推送。此轮早于收紧样例校验和增加首尾工作树检查，仍须在最终候选版本重验。
- Q67、Q68 发布检查直接读取同目录四个真实 CLI 报告，拒绝仅有汇总标志、错用其他工具、脏工作树、缺阶段、推送、失败或末行不完整的记录。tests/release.test.mjs 已覆盖，详见 docs/live-delivery.md。非 CLI 项仍为字段检查，原始证据需人工复核。
- Q67 在 aef6df4 上 DSH 第二轮通过，Codex 第十次调用启动后审查阶段失败，原报告未区分并发角色和具体原因。Pi 缺少登录，Claude Code 模型不可用。新增每次调用的独立结果、脱敏类别和审查轴状态，仍须在候选提交重新验收。
- Q67、Q68 在 60c2204 的干净工作树上，Codex 和 DSH 分别完成 10 次真实调用，七个阶段均通过，未推送。新检查对该提交的两份日志复核通过。tests/release.test.mjs 覆盖调用数不符、缺少明细、审查结果矛盾、重复审查员和超限修复。tests/live-cli.mjs 复用脱敏错误分类，Pi 返回 auth，Claude 返回 model。正式候选提交仍需四份对应版本的原始日志。
- Q67 在干净提交 2712bb0 上，Codex、Claude Code、Pi 和 DSH 分别独立完成两轮会话、需求澄清、提案、样例审批、交接、工作树、TDD、双轴审查、归档和本地合并。四份原始通过日志各含 10 次调用，release:check 已核对，样例仓库均无远端。Claude Code 和 Pi 使用独立账号的 deepseek-v41，Pi 首次审查超时、第二次 GREEN 范围或数据校验失败，调整采样温度为 0 后通过。保留失败日志。后续提交须重跑，不能沿用为正式候选版本证据。
- Q67 复核修正 tests/live-delivery.mjs。首轮始终检查 Pando 的交接标识，修复轮改查审查轴和缺陷说明。tests/delivery-fixture.test.mjs 覆盖两类交接不能互相替代。上述真实通过记录未触发修复轮。
- Q68 非 CLI 项也要求同目录可读非空普通文件。memory 检查六场景各 60 个样本、应用峰值、整树与外部差额、提交及退出码。tests/release.test.mjs 复现旧检查误放行并覆盖超标、缺样、缺场景、失败、链接及不可用证据。报告生成方式见 docs/macos-preview.md。最终候选实测尚未通过。
