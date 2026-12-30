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
