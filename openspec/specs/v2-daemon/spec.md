# v2-daemon Specification

## Purpose
为本地项目提供后台服务能力，保持界面状态与实际执行一致，并确保操作结果可验证。独立本机 Daemon 服务桌面、CLI 和本机 Web，禁止远程访问。

## Requirements

### Requirement: 后台服务
Mochi SHALL 满足以下约束。
- Q37 独立本机 Daemon 服务桌面、CLI 和本机 Web，禁止远程访问。
- Q59 Inbox、菜单栏、系统通知和勿扰模式，默认仅关键事项。
- Q60 生命周期可配置，关闭窗口后台继续，默认不开机启动，中断恢复不重复副作用。

#### Scenario: 关闭窗口后重连
- **WHEN** 关闭窗口后重连
- **THEN** 不重复启动任务
