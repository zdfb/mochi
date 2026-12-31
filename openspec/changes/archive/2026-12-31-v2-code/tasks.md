## 1. 编码预览
- [x] 1.1 编写覆盖并排预览工作树的回归测试
- [x] 1.2 实现并验证 Q44 Monaco、多标签、文件树、Diff、搜索、PTY 和外部 IDE 跳转。
- [x] 1.3 实现并验证 Q45 内置预览支持独立端口、设备尺寸、元素选取、截图、控制台、Playwright 和并排比较。
## 2. 验收
- [x] 2.1 验证使用独立端口并准确关联任务
- [x] 2.2 测试、构建、双轴审查，人工验收后归档

## Q44 终端迁移验证
- tests/native-store.mjs 验证 Rust PTY，tests/ui.mjs 验证 xterm 主动退出后关闭会话。缓冲和进程回收限制见 docs/macos-preview.md。
- Q44 终端独立加载。tests/ui.mjs 验证打开编辑器、保存、并排预览时不请求 Shell 脚本，点击终端后请求一次，并保留 PTY 输入与清理验证。

功能验收 dc473d4，内存复验 b57a5c6。[验收报告](../../../../docs/mochi-2.0-acceptance.md)
