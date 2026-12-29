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

## 手动更新 Mochi

点击左上角 Mochi，或在外观设置中点击“关于与更新”。应用只在点击“检查 Mochi 更新”时访问 zdfb/mochi 的 GitHub 最新正式发布接口，不附带工作区、会话或账号凭据。找不到公开版本时会提示，也可以直接打开[发布页](https://github.com/zdfb/mochi/releases)。预览版允许升级到同版本号的正式版。

从浏览器下载与版本号相符的 Apple Silicon 安装包。在 Mochi 中为对应的 DMG 或 ZIP 选择下载文件。独立 Worker 按 1 MiB 分块读取，校验大小和 SHA-256，不上传文件。只显示具有完整摘要的对应版本安装包。校验值不匹配时请勿安装。摘要仅校对文件与 GitHub 发布记录是否一致，不能确认开发者身份。正式版还应核实签名和公证。

等待任务完成，使用菜单栏“停止空闲服务并退出”。先备份 ~/.mochi 和旧版应用，再从已验证的安装包替换 Mochi.app，重新打开检查项目和任务。回退时先停止服务，使用匹配的应用和备份，保留更新后产生的数据。应用更新不会调用 Agent 中心的安装或升级操作。应用内置的 Pi 随应用包分发。

发布约定为正式标签 vX.Y.Z，文件名 Mochi-X.Y.Z-arm64.dmg 和 Mochi-X.Y.Z-arm64.zip。版本与预览状态在 shared/mochi-version.mjs 定义，打包时检查 Tauri 版本一致。可运行 `node tests/updates-ui.mjs release/Mochi-2.0-preview-XXXXXX`，用本地 SHA256SUMS 作为测试发布记录，验证两个真实文件的浏览器校验流程。
