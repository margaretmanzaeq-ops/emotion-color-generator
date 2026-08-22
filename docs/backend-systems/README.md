# MoodLens 后端 Harness 手册

本手册描述当前可运行的单一咨询师 Demo，不把演进方案写成已实现能力。

## 当前主链路

1. Runtime Harness：conversationId 隔离、上下文预算、turnId 幂等、调试账本、有限循环和失败恢复。
2. Deterministic Gates：即时安全、职能边界、材料分流、证据白名单、暂停/拒绝/结束语义。
3. Autonomous Consultant：唯一面向用户，自主完成疏导、理解、澄清、推进、收束和画布交接。
4. Investigation Worksheet Agent：每轮更新结构化证据，不生成建议或用户话术；咨询师按既定频率读取。
5. Completion Toolchain：只在整理、结束或咨询师主动交接时执行证据审计、候选检索、理论选择和总结。
6. Independent Supervisor：含混边界同轮请示、默认每三轮事后审阅、风险事件即时审阅、即时危险公开接管。
7. Observability：IndexedDB 调试日志、工具轨迹、质量诊断和版本化督察检查点。
8. Atmosphere Sidecar：独立读取当前线程事实，fire-and-forget 输出氛围事件；不参与咨询师、工作表或督察协作。

## 状态与 Agent 边界

- 咨询师使用 `CONSULTANT_*` 模型配置。
- 工作表 Agent 和督察默认可以共用 `SUPERVISOR_*` 环境变量作为回退，但 `/settings/api` 中的本地项目文件可以为两者分别配置模型；路由、系统提示、工具、状态和职责完全独立。
- 咨询师与工作表 Agent 共用同版本六层理论快照；工作表只提供证据记录，不替咨询师制定议程。
- 普通回复不等待事后督察；异步决定迟到时标记 stale，不滚动影响更后面的轮次。

## 当前存储

工作区使用浏览器 localStorage v12，包含按 conversationId 隔离的环境快照、最近 40 条事件和用户否认记录；首次迁移保留 v11 副本。调试记录使用 IndexedDB。项目当前没有 D1/Drizzle 运行实现。云端 Repository、队列、重试和跨设备同步属于演进路线。

细分手册：[存储](./01-database-system.md)、[工具](./02-tools-system.md)、[咨询师](./03-consultant-agent-system.md)、[督察](./04-supervisor-agent-system.md)、[反馈](./05-feedback-system.md)。
