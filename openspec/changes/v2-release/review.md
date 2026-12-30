# Mochi 2.0 发布前增量审查

按用户指定起点执行 `git diff 2bcc353...2712bb0`，对应 `git log 2bcc353..2712bb0 --oneline` 的 61 个提交。两名审查员分别检查工程规范和 OpenSpec。范围不包括 2bcc353 之前的实现。下列修复由主开发流程完成，不代表人工验收。

## Standards

依据 STANDARDS.md。

1. 第 1 条。server/workflow.mjs 在 OpenSpec 归档写入后才检查主规格目标，符号链接可能造成目录外写入。已在归档前逐层检查目标路径，拒绝链接及非普通目标文件，归档后核对每份变更文档。
2. 第 1 条。server/index.mjs 排队、读取凭据后可能在同路径的替换目录启动。已记录项目及执行目录身份，调用前复核。复核时还发现扩展异步校验程序后存在同类问题，server/extensions.mjs 已在 CLI 和 ACP 启动前再次校验。
3. 第 4 条。server/workflow.mjs 可能批准 Git 忽略的文档。新增暂存前的可见性检查，并在暂存、提交两个阶段逐份核对 Git 对象与文档内容。
4. 维护建议。审批与归档重复实现限定路径的提交逻辑，现共用 commitDocs。

回归覆盖见 tests/workflow.test.mjs、tests/extensions.test.mjs。审查员复核确认主规格路径、文档可见性和内置 CLI 的排队保护，扩展启动部分随后也通过独立只读复核，CLI 和 ACP 两组拒绝路径测试均已通过。

## Spec

依据 openspec/changes/v2-*/specs。

1. Q52。重新审批会清空先前的任务，导致先前执行者可能自审。server/workflow.mjs 保留历次集成人员，审批、分派、审查均排除自审。旧数据仅能恢复仍有任务记录的执行者。
2. Q50。目标分支回退时快进命令可能返回成功，实际 HEAD 未变化。server/coordination.mjs 在同步前检查祖先关系，写回前检查分支与 HEAD。
3. Q20。server/teams.mjs 未分类 Pi 缺少 API key 的登录错误。已补充，仍需项目授权才允许备用交接。
4. Q51、Q59。相同阶段新增人工决策缺少提醒。server/alerts.mjs 仅在新增阻塞报告时提醒，保留勿扰策略。
5. Q67。tests/live-delivery.mjs 在修复轮仍要求首次交接标记。已按轮次检查交接来源。固定样例的 GREEN 已验证唯一预期值，重复同一断言不会出现有效 RED。该样例不证明真实模型的自动修复能力，不接受伪造失败。另由 tests/repair.test.mjs 使用可控 Agent 和真实测试命令验证递增缺陷与三轮停止。

前四项已通过独立只读复核。第五项的交接检查已复核，真实修复轮仍缺少独立实机证据。未发现明确的越界功能。

Standards 共 3 项规范问题和 1 条维护建议，最高风险为归档路径越界。Spec 共 5 项，最高风险为重新审批后自审。

## 增量复查 2bcc353...c5613a1

执行 `git diff 2bcc353...c5613a1` 和 `git log 2bcc353..c5613a1 --oneline`，仍按用户指定范围，重点复核 2712bb0 后的改动。

### Standards

- 第 1 条。server/workflow.mjs 创建工作树只保存路径，server/index.mjs 的编辑器操作没有比对工作树创建时的目录身份。根路径失效或被替换时需拒绝读写与 CLI 启动。
- 维护建议。审查角色资格判断在重新指派与两条审查路径重复，可提取共用逻辑并保留候选负责人的预演。

### Spec

- Q70 聊天复测峰值 205.21 MB，超过 180 MB。
- Q68 scripts/release-gate.mjs 对非 CLI 证据仅检查声明，缺少文件和内存报告实质验证。
- Q68 尚缺全量验收、归档与正式标签。

工程规范 1 项及维护建议 1 项，首要问题为工作树身份。规格 3 项，首要问题为发布检查可能接受缺少实际证据的声明。
