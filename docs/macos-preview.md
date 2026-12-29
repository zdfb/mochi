# Mochi 2.0 Apple Silicon 预览包

本地预览版本采用临时签名，尚未经过 Developer ID 签名或 Apple 公证。请保留旧版本和工作区备份。预览包使用独立的 Tauri 应用，更新 Mochi 时先等待任务完成，从菜单栏停止空闲服务并退出，再替换应用。Agent 安装和升级由 Agent 中心单独管理。更新 Mochi 不会自动升级系统 CLI。

## 构建和验证

在 Apple Silicon Mac 上准备 Xcode 命令行工具、Rust、Node 和 npm。使用锁文件安装依赖，运行以下命令。

```sh
npm ci
npm test
npm run package
node tests/preview-macos.mjs release/Mochi-2.0-preview-XXXXXX
```

将最后一条命令中的目录替换为构建输出。打包脚本从 Node 官方分发站获取固定版本的 arm64 运行时并检查 SHA-256，包含 npm、OpenSpec、Pi、PTY 和浏览器控制库。浏览器预览功能仍需要本机 Chrome。Codex、Claude Code 和 DSH 需要安装或在 Agent 中心配置。

验证脚本检查 ZIP 和 DMG 的校验和、挂载镜像与解压包的签名，并在隔离数据目录启动应用，查询后台服务后退出。使用同步桌面时，Finder 可能为散装应用写入扩展属性而影响严格签名检查，请使用镜像中的应用。

## 验收记录

运行 `npm run release:check -- /path/to/evidence.json` 检查验收记录字段。键名见 `scripts/release-gate.mjs`。每项须提供当前 Git 提交、通过标志和原始证据位置。真实 CLI 记录还必须标注隔离测试、会话、交接、工作树、完整交付与未推送。字段检查不能替代对原始记录的人工复核。预览构建不会创建版本标签、推送制品或自动归档 OpenSpec。
