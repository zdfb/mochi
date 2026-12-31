## 1. 基础迁移
- [x] 1.1 编写覆盖重复启动的回归测试
- [x] 1.2 实现并验证 Q55 纯本地，无 Mochi 账号。
- [x] 1.3 实现并验证 Q56 仅本机访问，无远程服务。
- [x] 1.4 实现并验证 Q57 全局 SQLite、可选项目配置、Keychain 分离，迁移 v1 数据。
- [x] 1.5 实现并验证 Q58 依赖系统备份，不开发自动备份系统。
- [x] 1.6 实现并验证 Q64 仅 Apple Silicon macOS，交付 app、DMG、ZIP 和校验和。
- [x] 1.7 实现并验证 Q69 迁移 Tauri 2、Rust、React，Node 适配进程按需启动。
- [x] 1.8 实现并验证 Q70 内存预算按场景实测，分别报告应用和完整进程树。
## 2. 验收
- [x] 2.1 验证旧数据可读且迁移只执行一次
- [x] 2.2 测试、构建、双轴审查，人工验收后归档

## Q70 阶段验证
- tests/history-ui.mjs 使用 10,000 条约 500 字符的频道消息和 1 条子讨论回复。Chrome 首次状态响应实测 47,301 字节，显示 80 条消息。验证前页、最新页、跨页搜索、原帖和增量回复。
- tests/history.test.mjs 验证非活动频道省略历史、分页边界、搜索结果上限以及流式片段不逐次写入 SQLite。最终回复写入独立的 transcript 表。
- tests/storage.test.mjs 验证旧快照拆分、迁移回滚、历史分叉、固定、线程检索和中断恢复。频道在内存中只保留待完成消息，读取时分页查询 SQLite。
- npm run test:memory 在 Apple M4、16 GiB、macOS 27.2.1、Node v26.12.1 上使用独立数据目录。预置单频道 10,000 条约 500 字符的消息，后台启动后请求最新 80 条，再空闲预热 30 秒。通过 macOS proc_pid_rusage 读取 ri_phys_footprint，每秒一次，共 60 次。仅后台服务 P95 27,512,168 字节，采样峰值 27,544,936 字节，低于 50 MB。
- 该结果仅针对当前 Node 后台空闲状态，不含首次迁移、桌面、WebKit、CLI 任务或测试驱动进程。完整内存门禁仍待其余场景和发布版本复测。

- tests/desktop-memory.mjs 在预览包副本中驱动 Tauri 实测，tests/tree-meter.c 通过责任归属与父 PID 关联 WebKit 和后台，tests/process-tree.test.mjs 验证排除其他应用、外部子树分列、缺失进程拒绝和 P95。优化组聊天、多频道、办公室和编辑器稳态峰值低于预算。首页和关窗仍超标。详细数据和限制见 docs/memory-macos.md，尚未完成 Q70。

## Q57 配置与钥匙串
- tests/project-config.test.mjs 和 tests/onboarding-ui.mjs 验证 mochi.config.json 显式读写、取消与过期预览、私有字段排除、链接保护、导入后不保存不生效。tests/v2.test.mjs 与 tests/storage.test.mjs 覆盖旧库导入、重复启动及回滚。
- 独立账号可引用 macOS 钥匙串，执行前校验项目授权。注入式测试覆盖跨项目拒绝、模拟凭据读取、失败脱敏及 CLI 分段回显。未使用个人真实密钥。详见 docs/project-settings.md。
- tests/keychain-macos.mjs 在 macOS 系统钥匙串中用一次性非凭据标记分别验证 Claude、Codex、Pi 授权读取，跨项目拒绝、模拟 CLI 错误脱敏、SQLite 与 WAL 不含标记、清理后读取失败。仅验证本机凭据链路，未用这些标记连接模型。
- tests/storage.test.mjs 验证从独立 v1 内联数据库迁移时，消息 ID 冲突不会留下已导入快照，修复来源后可重试并迁移 10,000 条消息，来源文件字节保持不变。导入、历史拆分和数量核对在同一事务内完成。

## Q69 原生服务控制
- 桌面端由 Rust 读取私有描述文件、校验回环地址和随机挑战响应、启动独立服务并发送菜单操作。取消每次打开窗口和执行菜单命令时的 Node 控制进程。Rust 使用 macOS CommonCrypto，与 CLI 复用现有认证协议。桌面启动的新服务默认在无连接、无请求、无任务时空闲一分钟退出。显式关闭自动退出的设置优先，连接已有服务时不改变其策略。
- cargo test 覆盖真实服务启动、重连、勿扰、恢复和停止，拒绝非本地地址、权限过宽的描述文件以及无效响应。npm run test:windows 验证原生第二窗口载入指定频道。tests/daemon.test.mjs 与 npm run test:lifecycle 覆盖默认值、显式常驻和关窗退出。
- 桌面窗口仍依赖 Node 的 HTTP、数据层和任务调度。Rust 尚未接管 SQLite、PTY 和 Git，Q69 保留待办。

## Q69 工作区写连接迁移
- src-tauri/src/bin/mochi-store.rs 通过系统 SQLite 独占 service.lock 并持有 workspace.db 写连接。server/native-store.mjs 使用私有同步管道，SQLite 实际事务状态随响应返回，消息和快照仍在同一事务提交。桌面端和包内 CLI 均通过该服务启动。源码 Node 入口保留开发兼容实现。
- tests/native-store.mjs 对调试版与打包版验证重复消息回滚、独占服务锁、10,000 条消息迁移、分页、54,000 字节附件往返、草稿、崩溃重连与数据库完整性。测试杀掉 Rust 父进程后原 HTTP 服务退出，重启仍能恢复草稿和历史。cargo test 和 npm run test:windows 通过。
- tests/preview-macos.mjs 对本轮 Apple Silicon 临时签名预览包验证 DMG 与 ZIP、启动、认证及后台父子关系。仅发布预览，仍需最终版本验收。PTY、Git、队列及按需启动适配进程仍在迁移。

## Q69 交互终端
- Rust 服务通过 openpty 持有代码工作台的交互会话，非阻塞读写和有限缓冲，使用私有管道处理输入、缩放、输出和关闭。桌面包不再显式安装 node-pty。Node 源码开发入口保留兼容路径。
- tests/native-store.mjs 在临时工作区启动真实 zsh，核对父 PID、中文变量、37 × 123 尺寸、拒绝过大输入、六万行输出后的尾部、数据库响应、忙碌退出拦截、关闭后进程回收和主动 exit。tests/ui.mjs 验证主动退出后前端发出关闭请求。Git 和会话队列迁移仍待完成。

## Q69 Git 子进程
- 桌面服务通过私有管道提交 Git 参数和补丁，Rust 按宿主 PATH 直接启动 git，不经过 shell。每轮限制输出读取量，最多 16 个并发任务，单任务标准输出上限 4,000,000 字节。取消、输出超限和服务断连时回收进程组。目录校验、人工审批、预览哈希及恢复前复查仍由业务层负责。
- Rust 测试覆盖 900,000 字节中文输入、并发任务取消和超量差异。tests/native-store.mjs 在临时仓库核对真实差异与 Git 父进程身份。HTTP 和调度仍依赖 Node，Q69 保留待办。

## Q69 Agent 并发调度
- 桌面和打包 CLI 由 Rust 持有待派发任务 ID、项目归属及运行名额。按硬件、资源模式和项目限制选择可派发任务，跳过已满项目。直接读取 macOS 内存压力，采样失败时仅放行一个，压力升高时停止新派发。Node 维护回调与取消信号、重采样定时器和业务层频道消息队列。源码运行保留 Node 调度实现。
- Rust 单测覆盖硬件上限、压力未知、项目限流、取消、压力恢复及真实系统采样。tests/native-scheduler.mjs 通过生产管道验证真实压力下的排队和名额释放。tests/native-store.mjs 核对打包服务的调度引擎及自定义上限。HTTP 及业务适配进程仍随服务启动，Q69 尚未完成。

## Q69 按需启动验证
- Rust 持有独占服务锁、工作区写连接及回环监听端口。冷启动和休眠期间直接验证健康挑战，在首个页面或已认证 API、事件请求到达时启动 Node，复用原始连接与监听端口。Node 负责活动期间的 HTTP、事件及业务逻辑。没有活跃任务、终端、预览、工具操作、订阅和请求时，15 秒后释放适配进程。启用空闲自动停止时，Rust 再等待 45 秒后退出。
- 调试版和 Apple Silicon 预览包 QzniIX 均通过 tests/native-idle.mjs。冷启动没有子进程，错误来源和凭据未唤醒 Node，五个并发状态查询共用同一适配进程。订阅与实际终端分别保持超过休眠窗口。休眠后原地址、会话和设置可用，Node PID 发生变化。开启自动停止时，55 秒仍在线，随后按时退出。
- tests/native-store.mjs、原生多窗口测试、7 项 Rust 测试、119 项 Node 测试、15 组 UI、构建及 OpenSpec 严格校验通过。tests/preview-macos.mjs 验证 DMG、ZIP、临时签名、启动、认证和父子进程。Q64 最终交付与 Q70 全场景实测独立验收。

## Q70 空工作区首页
- 没有打开项目时允许 Rust 接管休眠适配进程的首页事件订阅。每个连接需通过回环地址、来源、会话及上轮适配进程标识校验，保留最多 32 个订阅。最后一个订阅断开后恢复空闲计时。其他操作唤醒适配进程时通知现有窗口刷新并重连。
- tests/native-home.mjs 在调试版和 xKgwgl 预览包验证两个空窗口、适配进程退出、关闭其中之一、保活超过原服务时限、外部语言切换与打开文件夹界面。tests/native-idle.mjs 验证已打开项目的事件订阅与活动终端仍保持适配进程。tests/desktop-memory.mjs 在首页采样完成后激活原生窗口并验证外部语言切换。详见 docs/memory-macos.md，Q70 仍待全场景验收。

## Q70 首页重新可见
- tests/native-home.mjs 复现空工作区未收到状态变更时仅切换可见性就唤醒适配器。现有项目继续在可见时刷新，空首页仅在收到更新后刷新。验证空首页切换可见性保持休眠，另一个客户端在隐藏期间修改语言后，窗口恢复时正确显示新状态。
- tests/desktop-memory.mjs 在临时测试副本中记录窗口可见性、焦点、尺寸、像素比、交互类别、弹窗状态和适配进程 PID 变化。tests/process-tree.test.mjs 验证采样间隙内短时遮挡、操作或弹窗也会令空闲场景无效，窗口失焦与隐藏分开记录。结果见 docs/memory-macos.md，Q70 尚未全量通过。
- Q70 关窗采样复查。tests/process-tree.test.mjs 增加退出观察冲突与持续矛盾回归。桌面测试副本增加页内交互检测。本轮两次实机尝试均未形成有效验收数据，仍沿用上次有效峰值 67.14 MB，详见 docs/memory-macos.md。
- Q70 增加独立 closebench 示例和 --workspace --auto-close closed，确认原生窗口销毁和 WebContent 退出。Apple M4 完整 60 次采样，应用与完整树峰值均为 44.62 MB。手动关窗和其他前台场景仍需在发行包复验。操作和限制见 docs/memory-macos.md。
- Q70 首页七个功能面板按需加载，tests/ui.mjs 验证首次请求边界。IUwCTJ 预览包首页连续可见 60 次峰值 98.72 MB，单独测量本轮工作区副本首页峰值 100.80 MB，全程可见但未聚焦。入口脚本减少 30,993 字节，未观察到物理内存下降。详见 docs/memory-macos.md。
- Q70 五个前台场景统一记录可见性、场景变化和输入事件，超限拒绝。dc2a7e0 预览副本仅办公室和编辑器采样有效，编辑器峰值 361.98 MB 超标。终端改为按需加载后工作区副本编辑器 60 个可见样本峰值 334.52 MB。新包需复验，见 docs/memory-macos.md。
- Q70 在工作区和重新构建的 2avs4Z 预览包中各测量首页和聊天。万条历史聊天两次均低于 180 MB。预览包首页失焦后两个样本超过 120 MB，峰值 165.34 MB，仍不通过。详见 docs/memory-macos.md。tests/ui.mjs 验证小队五个头像使用 SVG 阴影且无 CSS 滤镜。
- Q70 新增 tests/agent-memory.mjs，通过包内服务发起真实会话，按启动 PID 区分同名 Node 进程及外部工具树。tests/process-tree.test.mjs 验证父子关系、去重、拒绝错误 PID。2avs4Z 的 DSH 测试观察到 macOS 压力等级 2 时暂停派发，任务未启动，外部工具实测仍待补齐。Agent 中心标明 Node 适配进程 RSS 的统计范围及 MiB 单位，并解释高压排队，tests/ui.mjs 覆盖。
- Q64、Q70 在 2712bb0 重新构建 Apple Silicon 临时签名 .app、ZIP、DMG 和校验和。严格签名、镜像挂载、解压启动、服务认证、原生存储测试通过。docs/memory-macos.md 记录全部预算场景和四种真实 CLI 的应用及完整树数据，关窗为工作区副本。尚未作为最终候选提交验收。
- Q70 新增 --preview editor 与 --soak chat，支持分列开发服务器、Chrome 进程树和持续 600 秒聊天采样。tests/process-tree.test.mjs 验证同名外部应用排除、浏览器子进程归属和进程缺失、歧义时停止。窗口失焦峰值和持续前台表现仍需验证。
- Q69、Q70 项目窗口空闲时允许 Rust 接管 EventSource 订阅。tests/native-chat.mjs 在真实双窗口中复现旧版 Node 常驻，修复后两轮休眠、语言同步、草稿持久化通过。普通 SSE 连接、活动终端及空闲退出由 tests/native-idle.mjs 验证，MCP 会话和暂停队列由 tests/gateway.test.mjs、tests/v2.test.mjs 覆盖。长测峰值仍超过预算。
- Q70 聊天头像按滚动区域延迟渲染。tests/history-ui.mjs 检查一万条消息数据集的头像数量、滚动后卸载与恢复、列表高度不变。tests/desktop-memory.mjs 新增 --refocus chat，要求有效聚焦事件。600 秒稳定长测通过，主动聚焦峰值 194.56 MB，仍保留未通过。
- Q70 src/Dialogs.tsx 按需加载，tests/ui.mjs 确认首页不请求弹窗模块，打开 Agent 中心才加载。入口减少约 27 KB，焦点切换实测峰值 196.50 MB，预算仍未通过。
- Q64 在 236f2fa 交付 Apple Silicon 本地预览 .app、DMG、ZIP 和 SHA256SUMS。tests/preview-macos.mjs 校验、签名验证、镜像挂载、解压启动、守护进程认证通过。macOS 输出 sandbox_extension_issue_file_to_process 警告，隔离启动检查通过。临时签名，未公证。全量发布验收另见 Q68。
- Q70 236f2fa 安装包焦点复测 60 次中 7 次超标，峰值 205.21 MB。新增 budgetTrace 分开定位应用与完整树峰值，原始记录回放与手工核对一致。详见 docs/memory-macos.md，仍未通过。
- Q70 tests/history-ui.mjs 验证无变化时恢复可见不重复请求状态，隐藏期间收到刷新后恢复只补读一次。前台峰值仍待优化。
- Q70 在 58aafd7 ZIP 的工作区副本中，使用生产版桌面二进制和 --tray-close 触发原生关窗。WebContent 退出后等待 60 秒，再采集 60 次，应用及完整树 P95 44.19 MB、峰值 44.22 MB。正式验收仍要求来源提交与 ZIP 对应。
- Q70 保留 React 和原始窗口尺寸。Tauri 通过回环地址读取工作区 dist，取消二进制内重复嵌入，菜单栏单独生成 64 像素图标，应用图标仍用原始图。工作区副本焦点实测 186.21 MB，超出预算。缩小窗口与实测消息高度的组合仍有 186.24 MB，已撤销这两项实验。dc473d4 长测见 docs/memory-macos.md。
- Q70 新增可选的 --cycle-focus chat 驱动与事件顺序测试。对照实验分别隐藏滚动条、调整时间格式化、换用 React 18，峰值分别为 188.44、193.96、186.90 MB，均已撤销。保留本地时间显示回归。自动切换期间观察到其他应用持有焦点，驱动拒绝抢回焦点，尚无完整有效的自动切换验收结果。
- Q70 回复按钮共享 SVG 蒙版，空附件跳过组件挂载。tests/history-ui.mjs 验证键盘回复、返回频道、历史跳转与滚动高度。Chrome 对照减少 160 个列表后代元素，详见 docs/memory-macos.md。桌面焦点和长测继续待验。
- Q70 消息操作使用带展开状态的按钮，按需挂载操作区。144 项 Node、15 组界面测试及构建通过。工作区副本重新聚焦峰值 185.03 MB，仍超出预算，保留未通过。d0daf3a 的焦点和十分钟长测数据见 docs/memory-macos.md。
- Q70 默认使用独立的临时 WebKit 存储，保留 SQLite 和旧网站存储兼容入口。tests/native-windows.mjs 验证隔离、重启及兼容路径。工作区副本两次焦点峰值 178.61、179.79 MB，十分钟长测峰值 118.35 MB。安装包证据仍待验证，详见 docs/memory-macos.md。

功能验收 dc473d4，内存复验 b57a5c6。[验收报告](../../../../docs/mochi-2.0-acceptance.md)
