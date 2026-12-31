# 工作区双轴审查

审查起点为用户指定的 `2bcc353`，最终代码为 `3985576`。初审范围为 `git diff 2bcc353...c132d59`。复审覆盖 `git diff c132d59...92e1377` 和标签修复 `git diff 92e1377...3985576`。本报告仅覆盖工作区增量，整版发布另行验收。

## Standards

依据 STANDARDS.md 和 AGENTS.md。

- 第 1 条，工作区根路径被替换后可能写到其他目录。已在打开时记录目录身份，在访问前复核真实路径、设备号、inode 和创建时间。测试覆盖符号链接替换和同名新目录。
- Data Clumps 建议。分析调用的七个位置参数已改成具名执行上下文。
- Divergent Change 建议。草稿读取、迁移、延迟写入和发送完成处理已移至 useRoomDraft。
- Duplicated Code 建议。前后端共用 restoredTabLimit。

## Spec

依据 openspec/changes/v2-workspace/specs/v2-workspace/spec.md。

- Q23、Q24，两个窗口同时编辑时可能覆盖或清除另一窗口的新草稿。普通保存和发送清空均检查原内容，冲突提示保留当前输入。tests/projects-ui.mjs 验证。
- Q23，恢复时临时打开失败可能破坏标签记录。首次修复仅跳过第一次写入，复审发现切换标签仍会丢失暂不可读的文件。现将此类路径保留在恢复列表，支持手动重试和移除。tests/resume-ui.mjs 验证切换多个标签后，暂时消失的文件再次可用时仍能恢复。
- Q26，扫描达到上限后遗漏已删除文件。已单独核对缺失路径并提示扫描可能不完整。tests/onboarding.test.mjs 验证。
- Q27，向导沿用缓存的 Git 状态。已在获取计划时检查当前目录。tests/onboarding.test.mjs 验证在外部初始化后重新打开向导的结果。

初审 Standards 共 4 项，最重要的是目录身份校验。Spec 共 4 项，最重要的是跨窗口草稿丢失。

两条审查线分别复核后，原发现均已处理。复核采用只读代码检查。主开发流程在 3985576 运行 npm test、npm run build、npm run test:ui、npm run test:windows 和 OpenSpec 严格校验，分别通过 61 项测试、前端构建、10 组浏览器测试、原生双窗口测试及 18 个 OpenSpec 项目。CLI 分析测试使用注入的测试执行器，未向真实模型发送示例代码。等待人工验收后归档。
