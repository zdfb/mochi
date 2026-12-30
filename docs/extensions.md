# 项目扩展

在 Agent 中心展开「项目扩展」。可以手动填写，也可以先预览本机清单的绝对路径或 GitHub 固定提交地址。清单只包含名称、协议和固定参数，示例见 [Codex stdin](../examples/extensions/codex-stdin.json)。GitHub 地址格式为 `https://raw.githubusercontent.com/OWNER/REPO/40位提交哈希/path/plugin.json`。仅接受不超过 32 KiB 的 JSON，不跟随重定向。

可粘贴以下地址试用本仓库的只读 Codex 示例。

`https://raw.githubusercontent.com/zdfb/mochi/4b94f182db44144b9ca9fbd0f7c04271a76533bc/examples/extensions/codex-stdin.json`

1. 阅读参数，特别留意脚本、命令和网络地址。预览不执行程序。请勿在参数中存储凭据。
2. 指定本机可执行文件的绝对路径和授权项目。确认框会列出项目目录、协议、程序和参数。一个项目可绑定多个扩展。
3. 进入项目设置，将成员的执行工具切换到 CLI / ACP，在高级设置中选择已绑定的扩展。保存后可在频道中提及该成员。
4. 需要移除时，先把项目和频道里的关联成员切换到其他工具，再在 Agent 中心解除绑定。不会删除本机文件。

## 运行约定

- CLI 每次调用启动一个进程。工作目录是当前项目或任务工作树。固定参数直接作为 argv 传入。完整 UTF-8 请求通过标准输入发送并关闭输入流，标准输出作为回复，退出码必须为零。诊断信息请写入标准错误。实现任务需要按提示返回 JSON。
- ACP 使用 stdio JSON-RPC 和协议版本 1。每轮初始化并建立新会话，逐段显示当前会话的文本。客户端不提供文件、终端或审批能力。需要用户授权的请求不会自动通过。仅接受正常结束的文本回复。
- 两类扩展都使用上下文重建，暂不提供图片、原生续接、托管密钥、模型覆盖或 MCP 转发。需要这些功能时优先选择内置适配器。
- **仅使用可信程序。** 项目授权限制 Mochi 的派发范围，程序本身具有本机用户权限，可以读写其他目录和访问网络。Mochi 传递 HOME、USER、PATH、LANG 和 TMPDIR。执行前核验绑定程序的 SHA-256，程序更新后需要重新绑定。该检查不覆盖解释器加载的脚本、依赖或外部配置。GitHub 导入只传递参数清单，程序需在本机安装。

## Codex ACP 协议联调

在项目根目录运行 `npm run test:acp-wire -- /绝对路径/codex-acp gpt-5.5`。只传入已信任的本机可执行文件，使用实际文件路径，符号链接会被拒绝。测试按正常的项目绑定流程启动第三方进程，使用临时 HOME、测试凭据、本机回环地址和随机问答。它检查请求到达、流式正文、最终正文和正常结束。临时目录不提供系统级沙箱。

在 Apple Silicon 上验证了 @agentclientprotocol/codex-acp 2.18.0 的 dist/index.js（gpt-5.5）和旧版 @zed-industries/codex-acp-darwin-arm64 0.16.0 的 bin/codex-acp（gpt-5.4）。模型名用于适配器元数据匹配，Responses 服务由本机模拟，未验证线上模型权限。元数据缺失时，适配器可能把警告作为正文发出，严格 JSON 任务会失败。请核对模型名与适配器版本，Mochi 保留原始文本。
