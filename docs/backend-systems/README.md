# MoodLens 后端五系统重组开发手册总索引

> 文档日期：2026-08-18  
> 适用项目：MoodLens AI Local Lab  
> 文档性质：后端重组施工基线，不代表下述目标架构已经实现

## 1. 项目与重组目标

MoodLens 是一个面向情绪整理的受限双 Agent 系统。咨询师 Agent 负责用户对话、情绪线索提取、理论编码和阶段/最终整理；督导 Agent 在回复发出后异步审阅，只影响后续轮次。项目还包含本地情绪本体、对话知识治理、浏览器会话状态和调试账本。

当前后端已经有较丰富的规则和状态模型，但模块边界不清。最集中的风险是 `app/api/chat/route.ts`：约 3591 行代码同时承担 HTTP 入口、模型配置、咨询师编排、工具定义、状态迁移、总结、证据校验和降级响应。此次重组不是删除全部现有逻辑，而是先把职责归位，再通过契约测试逐步替换入口。

用户确定以五个系统分别建设：

1. [数据库与持久化系统](./01-database-system.md)
2. [工具与确定性能力系统](./02-tools-system.md)
3. [咨询师 Agent 系统](./03-consultant-agent-system.md)
4. [督导 Agent 系统](./04-supervisor-agent-system.md)
5. [反馈、绩效与迭代系统](./05-feedback-system.md)

五类是建设责任区，不是五个互不相干的运行进程。API 适配、应用编排、共享领域对象、LLM 网关和知识资产属于合流阶段必须明确的公共层，不能被任何一个系统私自复制出不兼容版本。

## 2. 当前架构事实

| 区域 | 当前事实 | 状态 |
| --- | --- | --- |
| 数据库 | `db/schema.ts` 为空，D1/Drizzle 只有脚手架 | 计划存在，产品数据层未实现 |
| 实际会话存储 | `app/page.tsx` 使用 `localStorage v5` | 已实现，有源码证据 |
| 调试存储 | `lib/debug-log-client.ts` 使用 IndexedDB | 已实现，有源码证据 |
| 咨询师 | `/api/chat` 包含完整工具循环与大量领域规则 | 已实现但高度耦合 |
| 督导 | `/api/supervision` 独立配置，回复后异步执行 | 已实现，仍需解耦 |
| 工具 | 5 个咨询师 function tools、1 个督导 tool；其中 2 个咨询师工具当前不可达 | 部分实现、部分接入 |
| 反馈 | 调试日志、架构页指标、测试和知识审核脚本 | 有观测雏形，尚无完整优化闭环 |
| CodeGraph | 仓库及上级目录没有 `.codegraph/` | 本手册依据源码、配置、测试和已有文档扫描 |

代表性证据：`README.md`、`docs/prd-ai-agent-tool-audit.md`、`docs/architecture-change-log.md`、`app/api/chat/route.ts`、`app/api/supervision/route.ts`、`lib/conversation-runtime.ts`、`db/`、`tests/`。

## 3. 目标连接关系

```mermaid
flowchart LR
    UI["客户端"] --> API["API / 应用编排"]
    API --> C["咨询师 Agent"]
    C --> T["工具与确定性能力"]
    C --> P["数据库 Repository"]
    API --> Q["异步督导调度"]
    Q --> S["督导 Agent"]
    S --> T
    S --> P
    API --> E["运行事件"]
    C --> E
    S --> E
    E --> F["反馈、绩效与离线评测"]
    F --> R["版本候选与发布门槛"]
    R --> C
    R --> S
```

必须保持的运行顺序：咨询师先完成本轮并返回；督导审阅不可变的已完成轮次；反馈系统消费事件，不阻塞用户请求；经过评测和审批的版本才重新进入咨询师或督导配置。

## 4. 五个对话的并行协作规则

### 4.1 分支与工作区

五个对话不要同时修改同一个工作目录。建议分别使用 Git worktree 和以下分支：

| 系统 | 建议分支 |
| --- | --- |
| 数据库 | `codex/backend-database` |
| 工具 | `codex/backend-tools` |
| 咨询师 | `codex/backend-consultant` |
| 督导 | `codex/backend-supervisor` |
| 反馈 | `codex/backend-feedback` |

当前仓库在本次扫描中出现 Git `dubious ownership` 提示。创建分支前应由用户在自己的终端确认仓库所有权和 Git 安全目录配置；手册不自动修改全局 Git 配置。

### 4.2 并行阶段禁止共同修改的热点

- `app/api/chat/route.ts`
- `lib/conversation-runtime.ts`
- `lib/emotion-canvas.ts`
- `package.json`
- `db/schema.ts`
- 最终共享 contracts 目录

并行阶段允许每个系统新增自己的目录、测试、适配器和接口提案。旧入口的正式改线、共享契约定稿、依赖升级和数据库总 schema 合并留到集成分支完成。

### 4.3 公共信封

所有跨系统消息至少携带：

```ts
type RuntimeEnvelope = {
  schemaVersion: number;
  conversationId: string;
  turnId: string;
  turnNumber: number;
  contextVersion: number;
  traceId: string;
  occurredAt: string;
  artifactVersions: {
    consultant?: string;
    supervisor?: string;
    tools?: string;
    knowledge?: string;
    policy?: string;
  };
};
```

这是目标契约，不是当前源码中已经存在的完整类型。各系统可以提出扩展，但不能删改公共标识语义。

### 4.4 状态所有权

| 数据/决策 | 语义所有者 | 持久化执行者 |
| --- | --- | --- |
| 用户消息和会话快照 | 应用编排层 | 数据库系统 |
| 情绪画布变化建议 | 咨询师 + 工具系统 | 应用编排确认后交数据库 |
| 督导检查点 | 督导系统 | 数据库系统 |
| 工具定义与执行结果 | 工具系统 | 数据库仅保存必要审计事件 |
| 运行事件和评测结果 | 反馈系统 | 数据库提供存储适配 |
| prompt/model/知识版本 | 各系统产生，反馈系统登记 | 数据库提供版本记录 |

Agent 和工具都不应直接导入具体 D1 表并写库；它们返回结果、命令或事件，由应用编排通过 Repository 持久化。

## 5. 合流顺序

1. 冻结公共信封、五个系统的输入输出 DTO 和错误码约定。
2. 合并工具系统的纯函数、schema 与契约测试，不改变旧路由行为。
3. 合并数据库 Repository 和内存测试实现，暂不默认保存敏感对话原文。
4. 合并咨询师和督导的新服务层，通过兼容适配器与旧路由并行验证。
5. 接入统一事件采集，再合并反馈指标和离线评测。
6. 在集成分支改线 `/api/chat`、`/api/supervision` 和客户端 runtime。
7. 运行行为回归、状态迁移、失败降级、隐私和真实模型验收。
8. 只有调用路径已经归零并有回滚点时，才删除旧实现。

## 6. 统一完成标准

- HTTP route 只负责鉴权、限流、解析、调用应用服务和序列化响应。
- 咨询师、督导、工具均可用 fake model 和内存 Repository 独立测试。
- 所有副作用有明确所有者、幂等键和事件记录。
- 任何过期 `contextVersion` 或重复 `turnId` 都不会覆盖新状态。
- 调试日志、绩效事件和用户内容采用不同的数据保留策略。
- 不记录模型隐藏思维过程；敏感原文的存储、保留和删除须有明确产品决定。
- 旧行为有 characterization tests，新行为有契约测试和集成测试。
- 所有版本变更可定位到模型、prompt、工具、知识和规则版本。

## 7. 用户需求与 Agent 工作归纳

用户要求先按数据库、工具、咨询师 Agent、督导 Agent、反馈系统五类重组现有后端，再分别在五个新对话中独立建设，最终合流组装。本轮 Agent 只进行了源码、配置、测试和既有文档扫描，并生成手册；没有宣称五个目标系统已经落地，也没有修改现有运行逻辑。

既有项目文档记录了观察者、状态机、规划、护栏、命题确认、上下文隔离和督导异步机制的实现与历史验证。这些记录可用作重构行为基线，但不能替代重构后的自动测试。

## 8. 能力、依赖与证据等级

| 项目 | 用途 | 证据等级 |
| --- | --- | --- |
| Next.js / vinext / React / Cloudflare Worker | 当前应用和部署运行时 | `package.json` 与源码证明 |
| Drizzle ORM / D1 | 计划中的服务端持久化 | 依赖和空脚手架证明，业务实现未发现 |
| OpenAI-compatible Chat Completions | 咨询师和督导模型调用协议 | 两个 API route 源码证明 |
| localStorage / IndexedDB | 当前会话和调试存储 | 源码证明 |
| Node test / ESLint / build | 当前验证链 | `package.json`、测试文件和既有验证记录证明 |
| `user-dev-manual` 技能 | 本手册的证据采集和版本化 | 本轮命令运行证明 |
| CodeGraph | 符号和调用图分析 | 当前不可用；未发现 `.codegraph/` |
| MCP、外部插件、向量库 | 当前后端能力 | 项目中未发现，不应写成已实现 |

## 9. 最高风险未知项

- 是否允许服务端长期保存用户对话原文，以及保存期限、删除权和跨设备同步要求。
- 五个系统最终运行在同一 Worker 还是拆成服务；当前手册默认先做模块化单体。
- 真实咨询师和督导模型下的工具遵循率、并发、超时、成本和降级质量尚未由本轮验证。
- 反馈系统的核心业务指标、人工评分责任人和发布审批人尚未确定。
- 当前 83 张专业对话来源卡片仍未形成已批准运行时规则，知识发布策略需单独确认。

手册的强证据来自当前源码、配置、测试和已有审计文档；目标目录、目标契约和实施顺序属于重组设计建议，需要在五个系统合流前共同确认。
