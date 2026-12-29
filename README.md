# Mochi · 本地研发小队

在一个聊天室里用 Claude Code、Codex、DeepSeek Harness 和 Pi 讨论需求，维护 OpenSpec 变更，在隔离工作树中实现并审查代码。当前交付目标是 Apple Silicon Mac 的本地单用户环境。

## 开始工作

1. 打开 `release/Mochi-darwin-arm64/Mochi.app`，或按下文从源码启动。桌面包为本机构建版本，未做 Apple 公证。
2. 导入**已有至少一次提交的可信 Git 仓库根目录**。变更从当前 HEAD 创建，未提交内容不会自动带入。
3. 打开项目设置，选择每位成员使用的 CLI，填写初始化命令和验证命令。例如 Node 项目可以使用 `npm ci` 与 `npm test`。初始化会在每个工作树中执行，必须可重复。验证命令必须能自行结束，成功返回 0，测试失败返回非零。
4. 在项目大厅发消息或点击「发起需求」。普通消息用于讨论，不自动启动实施。大厅发起会新建频道，其他空闲频道发起会直接绑定该频道。
5. 按轮回答问卷。确认需求后生成提案，在「规格」面板检查 proposal、design、tasks、specs 和项目根目录的 STANDARDS.md。缺少编码规范时在下拉框选择 STANDARDS.md，填写后保存。审核通过后按「批准实施」，再按「执行任务并审查」。
6. 在任务面板点依赖图查看工作树、测试日志和交接记录。修复问题时，添加具体修复任务并重新执行。验收前核对两份审查报告和 Diff。归档和快进合并各需一次人工操作。

## 聊天

- 负责人协调模式默认由 Momo 回复。使用 @名字 指定成员，回复中提及其他成员可以继续交接，每位成员每轮最多响应一次。
- 仅提及模式下，不带 @ 的消息作为工作笔记保存。圆桌讨论或 @all 会调用整队，再调用负责人总结。私聊只调用所选成员。
- 每个频道默认限制 60 次调用。该限制按调用次数计算，不等同于供应商计费或 Token 上限。项目设置可以调整并发、额度和项目知识。
- 右侧工具栏依次提供成员、任务、规格、文件、Diff 和单次 shell 命令。终端不保持 shell 会话。长任务期间可以在其他频道交流。
- ⌘K 搜索，Enter 发送，Shift+Enter 换行，Esc 关闭弹窗。侧栏支持深色主题。

## 本机依赖

使用 Node.js 26、Git 和已配置的 Git 作者信息。桌面包内含 OpenSpec 1.14.3、Pi 1.12.0 的 JS 入口，仍需系统 Node.js。Claude、Codex、DSH 复用本机 CLI 与登录状态。检测到程序文件不代表已登录或有余额。若从 Finder 启动未找到自定义位置的工具，可从配置好 PATH 的终端启动。

| 成员 | 默认适配器 | 使用前检查 |
| --- | --- | --- |
| Momo、Olli | Claude Code | `claude --version`，确认本机登录 |
| Pando | Codex | `codex login status` |
| Dudu | DeepSeek Harness | `dsh --profile headless --help`，配置相应提供商 |
| Pip | Pi | 在源码目录运行 `npx --no-install pi` 配置模型与凭据 |

可以在项目设置把多名成员绑定到同一个可用 CLI。团队成员身份与提供商分离，审查会使用不同成员、不同调用和隔离上下文。当前采用按次启动的 CLI，按项目知识和最近讨论重建上下文。聊天不是供应商原生持久会话。

技能从本机 ~/.codex/skills、Claude 的 mattpocock-skills 插件缓存和 ~/.claude/skills 查找。项目设置展示可用状态。平台读取相关 Markdown 指令并自行管理问卷、测试与两个审查轴；未安装时用内置提示。OpenSpec 通过 CLI 获取提案和 Apply 指令，执行校验及归档。

## 任务约定

在 tasks.md 使用以下格式。依赖序号按本次未完成任务从 1 开始排列，只能引用前序任务。每项应是一个能用自动化测试验证的行为。

```markdown
## 1. 组织权限
- [ ] 1.1 解析角色 | @Pando | | src/roles/,tests/roles/
- [ ] 1.2 校验租户 | @Dudu | | src/tenant/,tests/tenant/
- [ ] 1.3 联合授权 | @Momo | 1,2 | src/auth/,tests/auth/
```

字段依次为标题、成员、依赖和允许写入的路径前缀。留空范围会串行执行。至少保留两位未参与实现的成员做独立审查。任务产出为 JSON 包装的完整文本文件，暂不支持自动删除、重命名或二进制修改。测试红灯只验证退出码，请从日志确认失败原因。长 Diff 或大文件超过上下文限制时应缩小变更。

## 数据与故障恢复

- 2.0 本机数据默认位于 ~/.mochi/database/workspace.db，首次启动从 ~/.mochi-dev/workspace.db 只读导入，工作树在同目录的 trees/ 下。请勿将数据目录放进目标仓库。备份前关闭桌面和 Web，再执行 `npm run mochi -- stop`。2.0 桌面和 Web 共享同一后台服务，可用 MOCHI_HOME 指定独立路径。
- 仅监听 127.0.0.1，面向可信本机。记录以明文存储。不要在消息或配置中填写密钥。项目上下文可能交给所选 CLI 的模型服务。Worktree 只隔离 Git 文件，不能隔离系统权限、端口、数据库、凭据或网络。项目命令和模型写出的测试代码会在本机运行，请只使用可信仓库和开发环境。
- 失败时检查任务日志、工作树和频道提示。交接附带失败摘要和之前的工作树路径，新尝试从集成分支启动。原目录保留。重启会标记中断，不会自动重复提交。
- 目标仓库分支前进或有未提交文件时，平台拒绝自动合并。使用 `git worktree list` 查看工作树，在原仓库手动审查集成分支。只有确定不再需要的干净工作树才用 `git worktree remove <路径>` 清理。
- 归档仅更新变更分支。快进操作只影响本机，不会推送远端。

## 从源码运行

```sh
npm ci
npm run build
npm start
```

打开 npm start 输出的本机链接。链接含临时凭证，请勿分享。使用 `npm run mochi -- status` 查看后台状态。收件箱可设置勿扰和空闲自动退出。关闭窗口默认保留任务，不启用开机启动。Tauri 开发入口为 `npm run desktop`，需要 Rust 和 Cargo。

旧版 Electron 开发入口为 `npm run desktop:legacy`。如 Electron 二进制尚未下载，执行 `node node_modules/electron/install.js`。打包运行 `npm run package`。使用已有的官方 Electron ZIP 时可以传入 `-- --electron-zip-dir=/absolute/path`。

## 验证

```sh
npm test
npm run build
npm run test:ui
npm run package
npm run test:desktop
npx --no-install openspec validate --all --strict
```

浏览器测试需要 Google Chrome。桌面测试使用 macOS arm64 输出目录。自动化测试用临时仓库和固定模型回复，真实执行 HTTP、SQLite、Git、OpenSpec、测试命令、Chromium 和 Electron。它们不验证任何供应商账号、真实模型表现或费用。

### 2.0 独立 CLI 账号

Agent 中心里展开「CLI 账号与用量」，绑定已经登录的可信配置目录，可限制到一个项目。再从「项目设置 → 成员高级设置」选择账号，成员模型覆盖账号默认模型。默认账号沿用本机环境。独立账号使用精简环境，不继承 API 密钥。CLI 仍可按自身规则访问系统钥匙串和项目配置。请为不同身份使用不同目录。

| CLI | 配置目录变量 |
| --- | --- |
| Codex | CODEX_HOME |
| Claude Code | CLAUDE_CONFIG_DIR |
| Pi | PI_CODING_AGENT_DIR |
| DSH | DSH_HOME，模型由 headless 配置决定 |

测试连接会在临时目录执行一次真实文件读取，可能计费。账号用量仅统计 Mochi 工作流和聊天调用，按 CLI 报告的输入和输出计数，不含单独报告的缓存项。缺少完整计数或费用时显示未知。解除绑定会保留原始文件。

### 2.0 团队与交接

项目设置提供默认团队。在成员高级设置里保存全局成员模板，复用时会生成新身份，账号、备用交接和记忆需要单独设置。右侧团队面板可为频道保存独立团队，需求在批准时固定成员配置。用 `@组:API` 提及已命名的组。组长优先发言，成员继续提及时最多传递两级。

备用配置保留原发言身份。只有项目授权了备用 CLI，且首次调用报告网络、额度、登录或上下文错误时才尝试一次。交接会发送原任务和项目上下文，使用独立会话。默认不授权。独立审查不会自动交接。

Lead 可以在 tasks.md 的负责人列使用 `@temp-1` 至 `@temp-16`。按不同名称计数，默认预授权 4 人。超出时在规格审批界面单独确认。临时成员仅加入需求团队，继承默认执行者的 CLI、模型和账号，每项实现任务在独立工作树执行。
