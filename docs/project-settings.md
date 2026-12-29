# 项目配置与独立账号

Mochi 默认将工作区保存在本机 SQLite。打开文件夹不会读取其中的配置来修改设置。

## 共享项目限制

在项目设置展开“可选项目配置”。导出使用已保存的设置，写入前会展示目标位置和内容。文件名为 `mochi.config.json`。只共享以下字段。

```json
{
  "version": 1,
  "limit": 2,
  "budget": 60,
  "tempLimit": 4,
  "toolLimit": "default"
}
```

并发上限为 1 到 8，频道调用预算为正整数，临时成员上限为 0 到 16。工具上限可选 `default`、`read`、`none`。读取后核对权限，点击保存设置才会应用。未知字段、链接文件和超过 4 KiB 的配置会被拒绝。

配置文件不包含成员、项目知识、命令、环境变量、账号、消息或会话。修改项目设置不会自动覆盖文件。

## macOS 钥匙串

独立账号默认沿用 CLI 自身的登录流程。如果已有专用的钥匙串通用密码项，可在 Agent 中心绑定可信 CLI 配置目录时填写该项的账号标识。标识应为公开别名，不能填写密钥本身。使用下列服务名。

| CLI | 钥匙串服务名 | 注入子进程的环境变量 |
|---|---|---|
| Codex | `local.mochi.desktop.codex` | `CODEX_API_KEY` |
| Claude Code | `local.mochi.desktop.claude` | `ANTHROPIC_API_KEY` |
| Pi 使用 OpenAI 模型 | `local.mochi.desktop.pi` | `OPENAI_API_KEY` |

仅在连接测试和已授权项目的实际调用时读取。读取失败会终止调用。解绑不会删除系统钥匙串内容。DSH 使用原生 headless 配置。实际身份和环境变量优先级由各 CLI 决定。只向可信的可执行程序和配置目录授权，子进程及其扩展可以读取传入的环境变量。

开发环境可单独运行 `node tests/keychain-macos.mjs`。此测试会在当前 macOS 默认钥匙串中为三种支持的 CLI 创建随机命名的临时通用密码项，写入无登录能力的随机标记。每次成功创建后在 finally 中只移除本次创建的项目。不覆盖原有项目，不请求模型服务。强制终止进程可能留下账号名以 mochi-test- 开头的测试项。
