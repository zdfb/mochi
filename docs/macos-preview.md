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

运行 `npm run release:check -- /path/to/evidence.json` 检查验收记录字段。键名见 `scripts/release-gate.mjs`。四种 CLI 项填写同目录的原始运行日志文件名，检查器读取末行 JSON 复核，详见 [真实交付验收](live-delivery.md)。其余每项须提供当前 Git 提交、通过标志和原始证据位置。字段检查不能替代对原始记录的人工复核。预览构建不会创建版本标签、推送制品或自动归档 OpenSpec。

## 手动更新 Mochi

点击左上角 Mochi，或在外观设置中点击“关于与更新”。应用只在点击“检查 Mochi 更新”时访问 zdfb/mochi 的 GitHub 最新正式发布接口，不附带工作区、会话或账号凭据。找不到公开版本时会提示，也可以直接打开[发布页](https://github.com/zdfb/mochi/releases)。预览版允许升级到同版本号的正式版。

从浏览器下载与版本号相符的 Apple Silicon 安装包。在 Mochi 中为对应的 DMG 或 ZIP 选择下载文件。独立 Worker 按 1 MiB 分块读取，校验大小和 SHA-256，不上传文件。只显示具有完整摘要的对应版本安装包。校验值不匹配时请勿安装。摘要仅校对文件与 GitHub 发布记录是否一致，不能确认开发者身份。正式版还应核实签名和公证。

等待任务完成，使用菜单栏“停止空闲服务并退出”。先备份 ~/.mochi 和旧版应用，再从已验证的安装包替换 Mochi.app，重新打开检查项目和任务。回退时先停止服务，使用匹配的应用和备份，保留更新后产生的数据。应用更新不会调用 Agent 中心的安装或升级操作。应用内置的 Pi 随应用包分发。

发布约定为正式标签 vX.Y.Z，文件名 Mochi-X.Y.Z-arm64.dmg 和 Mochi-X.Y.Z-arm64.zip。版本与预览状态在 shared/mochi-version.mjs 定义，打包时检查 Tauri 版本一致。可运行 `node tests/updates-ui.mjs release/Mochi-2.0-preview-XXXXXX`，用本地 SHA256SUMS 作为测试发布记录，验证两个真实文件的浏览器校验流程。

## 原生存储验证

桌面程序和包内 CLI 启动的后台服务使用 `bin/mochi-store`。它持有独占服务锁、工作区 SQLite 写连接和回环监听端口。原生服务描述文件的 pid 和 storePid 同时指向 Rust 服务。包内 CLI 的 status 命令会唤醒 Node，返回的 pid 指向本次处理请求的适配进程。不要分享描述文件，其中包含本机会话凭据。

在源码目录使用以下命令验证调试版以及已打包的原生服务。先构建两个二进制文件，再运行原生联调测试。目录名替换为实际输出。

```sh
cargo build --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run test:native-store
npm run test:native-idle
node tests/native-store.mjs release/Mochi-2.0-preview-XXXXXX/Mochi.app/Contents/Resources/workspace/bin/mochi-store
npm run test:memory -- release/Mochi-2.0-preview-XXXXXX
```

原生存储测试只使用临时数据库，包含重复消息导致的事务回滚、万条消息迁移、分页、附件读写、草稿恢复、并发启动和 Rust 进程异常退出。源码直接运行 Node 时保留原生 Node SQLite 路径用于开发和兼容测试。工作区写连接不会在 Rust 父进程崩溃时切换到 Node。旧版数据源只读连接仍由 Node 打开。

## 原生终端

代码工作台的交互终端由 Rust 服务通过 macOS PTY 启动 /bin/zsh -f。每次打开使用当前频道的工作目录，支持窗口缩放、中文和持续会话。输入与输出缓冲各限制为 128,000 字节，输入队列满时拒绝整次写入，输出超限时保留末尾。执行 exit 后界面读完最后一段输出，停止轮询并释放会话。主动关闭时服务向终端前台进程组发送挂断信号并回收 shell。已经脱离终端或自行忽略挂断信号的程序可能继续运行。

打包时运行 tests/native-store.mjs，在隔离目录中验证真实 zsh 的父进程、缩放、输出上限、前台任务清理及退出行为。源码 Node 开发入口仍依赖 node-pty。

## 按需启动

Rust 直接处理休眠期间的健康检查，校验首个请求的 Host、Origin 和 API 凭据。加载本机网页、建立事件订阅或调用 API 时，服务将监听套接字和首个连接交给同一个 Node 进程。适配进程继续校验每个请求，处理 HTTP、消息编排和 CLI 适配。它通过私有管道请求 Rust 执行数据库、Git、终端和 Agent 调度操作。端口和会话凭据在适配进程休眠期间保持有效。

没有订阅窗口、请求、运行任务、终端、预览或工具安装时，适配进程空闲约 15 秒后退出。开启空闲自动停止时，Rust 服务再等待约 45 秒后退出。关闭自动停止时，Rust 继续监听并在需要时唤醒适配进程。仅驻留 Rust 时不会维持 Node 内存中的临时连接或授权。

### 空工作区首页

没有项目时，空闲约 8 秒后，首页的事件订阅可以交给 Rust 监听器。下次用户操作或其他客户端调用 API 时唤醒 Node，网页自动重新订阅并读取最新状态。已经打开项目的窗口仍保留活动适配进程，继续接收流式消息。调试版使用 `npm run test:native-home` 验证两个首页窗口、关闭其中一个窗口后的保活和外部设置同步。该测试需要本机 Chrome。

### 发布证据文件

所有证据放在 evidence.json 同目录，文件名主体只用英文字母、数字、连字符和下划线。普通证据允许 .txt、.md、.log、.json，CLI 只允许 .log 或 .json。每份文件须可读、非空、不超过 1 MiB，拒绝符号链接。普通文档内容仍需人工审查。

在干净的候选提交上，用对应安装包运行以下命令。将两个目录变量设为实际路径，证据目录放在仓库外。最后一个场景由临时驱动点击桌面应用自带的「关闭窗口，后台继续」按钮。测试确认 WebContent 退出，桌面进程仍然存活，随后在预热 60 秒后采样。省略 --tray-close 可在终端提示时手动关闭隔离窗口。

```sh
MOCHI_MEMORY_REPORT="$evidence_dir/memory.json" npm run test:memory:desktop -- "$preview_dir" --tray-close home chat multi office editor closed
MOCHI_MEMORY_REPORT="$evidence_dir/memory-focus.json" npm run test:memory:desktop -- "$preview_dir" --cycle-focus chat
MOCHI_MEMORY_REPORT="$evidence_dir/memory-soak.json" npm run test:memory:desktop -- "$preview_dir" --soak chat
```

在清单中分别填写 `memory`、`memory-focus` 和 `memory-soak` 三项，每项包含 `commit`、`ok` 和对应的 JSON 文件名 `evidence`。请逐项执行，三份报告必须来自同一候选提交和 ZIP。焦点测试可用 `--refocus chat` 手动配合，在预热期保持窗口可见但无焦点，等待第 20 秒自动激活。自动模式还核验第 10 秒附近失焦。焦点测试 60 次和十分钟长测 600 次均核验原始窗口事件，要求聊天持续可见、无输入且无弹窗，应用内存每个样本不得超过 180 MB。

报告只新建，不覆盖。命令失败时保留失败记录。检查器对 memory 项除了核对清单的 commit、ok、evidence，还读取报告内的提交和退出状态，检查六个场景各 60 次采样的时间、应用内存、完整进程树和外部进程差额。任一次应用峰值超出对应预算都会阻止通过。该检查不能鉴定报告来源，仍需核对安装包校验和、采样日志、长测与真实 CLI 运行记录。

候选包须在干净的 Git 提交上构建，签名前写入 Contents/Resources/source-commit。含本地修改的预览包记录 dirty，仅可用于开发。内存报告中的 packageCommit 必须等于候选提交，zipSHA256 必须与 checksums 证据中唯一一条对应 ZIP 的 SHA-256 记录一致。将包目录内的 SHA256SUMS 复制到证据目录并命名为 checksums.txt，保留原文件名和摘要之间的两个空格。旧包不具备来源记录，需要重新构建。


### 关闭窗口并保留后台

桌面应用左侧的「关闭窗口，后台继续」只关闭当前窗口，其他项目窗口保持打开。代码编辑器有未保存内容时会要求确认。可通过菜单栏再次打开 Mochi 或收件箱。浏览器中不显示此按钮。空闲服务仍按后台设置释放资源。
