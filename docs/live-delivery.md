# 真实 CLI 交付验收（Q67）

从干净的候选提交逐项运行，保留终端末行的 JSON 和对应提交号。每轮通常调用约十次真实模型，可能产生费用。先在 Agent 中心测试文件读取，确认本机 CLI 已授权。Pi 可用 /login，Claude Code 可用 /model 检查模型权限。

```sh
npm run test:live-delivery -- codex
npm run test:live-delivery -- claude
npm run test:live-delivery -- pi
npm run test:live-delivery -- dsh
```

前三种 CLI 可在名称后追加模型名，仅对本轮生效。DSH 使用 headless 模式。每轮全部角色使用同一种 CLI，通过本地服务调用真实工作流与 CLI 适配器，跳过调度池和托管账号选择。跨工具交接、桌面交互和托管账号另验。

测试创建无远端的临时 Git 仓库和独立 Mochi 数据目录，沿用本机 CLI 账号和权限。临时目录不提供系统级沙箱，CLI 可能保留自己的会话记录。仅在信任本机 CLI 和配置时运行。

1. 两轮聊天核对随机代号及续接方式。DSH 验证上下文重建。
2. 澄清需求后生成 OpenSpec。仅对规定的标签表样例核对文件清单、任务范围、规格和版本后自动批准。
3. 从 Pando 转交 Dudu，检查交接信息和独立工作树。只允许提交约定的 JSON 数据，固定验证程序依次检查红、绿、重构。
4. 检查两个审查角色对同一已测试提交的结论。归档后仅在临时仓库合并，核对主规格、结果数据、工作区及远端列表。结束后删除临时目录。

任何失败均需复查后重跑。仅当 ok、cleanAtStart、cleanAtEnd 均为 true，pushed 为 false，七个阶段完整且提交号匹配候选版本，才可作为该 CLI 的验收证据。测试不会批准 Mochi 本身的发布、归档或推送。

## 交给发布检查

用仓库外的独立目录保存同一候选提交的验收材料，每次尝试使用新文件，保留失败记录。例如在项目根目录执行以下命令。

```sh
evidence_dir=$(mktemp -d)
npm run test:live-delivery -- dsh > "$evidence_dir/dsh-1.log"
```

在同目录的 evidence.json 中为每个 CLI 填写一个文件名，例如 `"dsh": {"evidence":"dsh-1.log"}`。其他三项分别使用 codex、claude、pi，不能复用其他工具的记录。其余验收项目按 docs/macos-preview.md 填写。运行 `npm run release:check -- "$evidence_dir/evidence.json"`。只有 DSH 日志时，检查仍会列出全部缺失项目并返回失败。

CLI 证据必须是同目录内不超过 1 MiB 的普通文件，文件名主体仅限英文字母、数字、下划线或连字符，扩展名为 .log 或 .json。检查读取末行 JSON，要求七个阶段顺序完整、开始结束时间有效、至少十次调用、真实隔离运行、首尾干净且提交匹配。十次包括两轮会话、一次澄清、两次提案阶段调用、三步 TDD 和两个审查角色。旧版汇总标记无法单独通过。原始日志仍需人工核对，字段检查不能证明文件来源或排除篡改。

每次调用在 attempts 中分别记录序号、角色、阶段、耗时和 CLI 返回状态。并行审查按调用开始顺序排列。调用失败只记录预设类别，不保存原始异常、提示或回复。review 单独记录是否到达验收阶段以及两个审查轴的通过状态。CLI 正常返回仍可能因样例校验、审查意见或合并验证失败而无法通过整轮验收。

发布检查会按隔离样例的固定角色逐条验证 attempts，包括连续序号、成功状态、非负整数耗时、两次会话、初始化、最多两次追加澄清和两次提案调用。每轮实现须按 RED、GREEN、REFACTOR 执行，随后由 Olli 和 Pip 各审查一次，允许两种返回顺序。最多三轮修复。最终 review 的 accepted、standards 和 spec 必须都通过。缺少明细的旧日志需重新运行，不能手工补写。此处角色仅用于验收样例，不限制用户团队设置。

## 单独验证会话恢复

运行 `node tests/live-cli.mjs codex claude pi dsh`，也可按配置分开运行。Claude Code 和 Pi 可分别用 CLAUDE_CONFIG_DIR 和 PI_CODING_AGENT_DIR 指向已登录的独立配置。每个 CLI 在临时目录读取独立随机标记。前三者还需在文件删除后用相同会话 ID 准确复述，并核对输出片段。日志省略会话 ID 和标记。Codex 的 agent_message 可能一次返回整段，片段数不代表逐字输出。DSH 此处只测 headless 读取，摘要重建由完整交付测试覆盖。
