# 数据库与持久化系统开发手册

> 独立建设编号：01  
> 当前状态：D1/Drizzle 仅有空脚手架；真实产品数据仍在浏览器  
> 建设原则：先定义数据所有权和 Repository，再设计表，不从现有对象机械生成数据库

## 1. 系统目的

数据库系统负责可靠保存和读取经应用层批准的会话状态、检查点、运行事件和版本记录。它提供持久化能力，但不判断用户情绪、不决定咨询师回复、不生成督导意见，也不计算绩效结论。

第一阶段建议保持“模块化单体 + Repository”结构，不急于拆成远程数据库服务。这样五个系统可以依赖稳定接口，而不是直接依赖 Cloudflare D1。

## 2. 当前实现和证据

### 已有内容

| 文件 | 当前职责 | 状态 |
| --- | --- | --- |
| `db/index.ts` | 从 Cloudflare `env.DB` 创建 Drizzle D1 客户端 | 有实现，尚无业务调用证据 |
| `db/schema.ts` | 数据表声明入口 | 有文件但明确为空 |
| `drizzle.config.ts` | Drizzle 生成配置 | 已存在 |
| `drizzle/meta/_journal.json` | migration 元数据 | 已存在，未发现业务表迁移 |
| `.openai/hosting.json` | Cloudflare 托管和 D1 binding 配置 | 部署配置存在 |
| `worker/index.ts` | Worker 入口，声明 `DB: D1Database` | binding 存在，业务未使用 |
| `examples/d1/` | D1 示例 | 仅示例，不能视作产品实现 |

### 当前真实存储

| 文件 | 数据 | 介质 |
| --- | --- | --- |
| `app/page.tsx` | 对话、消息、画布、偏好、角色配置、检查点 | 浏览器 `localStorage v5` |
| `lib/debug-log-client.ts` | 轮次调试账本 | 浏览器 IndexedDB |
| `lib/conversation-context.ts` | 上下文包和检查点的构造/清洗 | 纯逻辑，不负责持久化 |
| `lib/emotion-canvas.ts` | 会话、画布、议程等领域状态类型 | 领域模型，不是数据库模型 |
| `lib/supervision.ts` | 督导检查点和状态类型 | 领域/契约模型，不是数据库模型 |

当前状态标签：**部分实现**。数据库连接脚手架有证据，服务端业务持久化未发现。

## 3. 当前问题

- “数据库目录存在”容易被误判为产品已经有数据库。
- 页面组件同时负责状态迁移、旧版本清洗和 localStorage 写入，数据边界不清。
- 会话数据、调试数据、绩效数据将来可能混表，导致保留期和隐私策略无法分离。
- 没有 Repository，Agent 或 route 一旦直接依赖 Drizzle，未来测试和存储迁移会很困难。
- 没有明确的并发版本和幂等策略，异步督导可能覆盖较新的会话状态。

## 4. 系统边界

### 本系统负责

- Repository 接口的持久化实现。
- D1 schema、migration、索引和事务。
- `conversationId + turnId + contextVersion` 的幂等与并发保护。
- 数据保留、删除、导出和迁移能力。
- 内存 Repository，供其他四个系统单元测试。
- 存储错误分类和不含敏感内容的基础诊断。

### 本系统不负责

- 定义咨询师或督导的业务决策。
- 直接执行模型调用。
- 修改工具结果。
- 评判对话质量或自动优化 prompt。
- 保存模型隐藏思维过程。
- 在未确认隐私策略前默认上传现有浏览器对话原文。

## 5. 目标目录建议

```text
backend/
  persistence/
    contracts/
      conversation-repository.ts
      checkpoint-repository.ts
      event-repository.ts
      artifact-repository.ts
    memory/
      memory-repositories.ts
    d1/
      client.ts
      schema/
      repositories/
      migrations/
    retention/
    errors.ts
```

目录名称可以调整，但 contracts、内存实现和 D1 实现必须分离。

## 6. 建议接口

```ts
type VersionedWrite<T> = {
  value: T;
  expectedContextVersion: number | null;
  idempotencyKey: string;
};

interface ConversationRepository {
  getSnapshot(conversationId: string): Promise<ConversationSnapshot | null>;
  saveSnapshot(input: VersionedWrite<ConversationSnapshot>): Promise<SaveResult>;
  deleteConversation(conversationId: string): Promise<void>;
}

interface SupervisionCheckpointRepository {
  getLatest(conversationId: string): Promise<SupervisionCheckpointRecord | null>;
  saveIfNewer(input: VersionedWrite<SupervisionCheckpointRecord>): Promise<SaveResult>;
}

interface RuntimeEventRepository {
  append(events: RuntimeEvent[]): Promise<void>;
  query(query: RuntimeEventQuery): Promise<RuntimeEvent[]>;
}
```

接口中的领域类型应从最终共享 contracts 导入；D1 行结构只在 `persistence/d1` 内出现。

## 7. 建议数据分区

| 分区 | 典型内容 | 默认建议 |
| --- | --- | --- |
| 会话元数据 | ID、标题、模式、创建/更新时间 | 可服务端保存 |
| 会话快照 | 画布、议程、上下文检查点、偏好 | 需版本控制；是否云存需确认 |
| 原始消息 | 用户和 assistant 原文 | 高敏感；默认不迁移，等待明确授权 |
| 督导检查点 | 审阅范围、下一轮警告、版本号 | 可保存，必须防过期覆盖 |
| 运行事件 | 阶段、耗时、token、错误码、工具轨迹摘要 | 去敏后保存，独立保留策略 |
| 评测和版本 | artifact、dataset、evaluation run、release decision | 长期保存，禁止混入会话表 |

不要把完整会话状态塞进一个永久 JSON blob 后就认为 schema 已完成。允许用 JSON 保存演进快的快照，但关键索引、版本、状态和保留字段应结构化。

## 8. 建设阶段

### 阶段 A：数据盘点和隐私决策

- 列出 `app/page.tsx` 当前工作区结构及 v2/v4/v5 迁移逻辑。
- 标出用户原文、推断状态、调试数据和评测数据。
- 确认哪些数据只留本机、哪些可进 D1、是否需要用户显式同意。

### 阶段 B：Repository 契约

- 编写接口、错误类型和内存实现。
- 为版本冲突、重复写、删除和不存在记录编写契约测试。
- 不改 `/api/chat` 或 `/api/supervision`。

### 阶段 C：D1 实现

- 建表、migration、索引和 Repository adapter。
- 加入 `schemaVersion`、时间戳、版本号和幂等键。
- 用测试数据库验证迁移和查询。

### 阶段 D：兼容迁移

- 设计从 localStorage 导入的显式流程，不在页面加载时静默上传。
- 保留回滚和导出能力。
- 由最终集成对话改线应用服务。

## 9. 验收标准

- 内存和 D1 Repository 通过同一套契约测试。
- 重复提交同一 `turnId` 不产生重复事件或版本倒退。
- 较旧 `contextVersion` 无法覆盖较新快照。
- 删除一个会话不会删除其他会话或全局版本记录。
- 评测数据和会话原文具有独立保留策略。
- Agent、工具和领域模块中没有 Drizzle/D1 import。
- migration 可从空库执行，并有向后兼容或明确的失败恢复方案。
- 未经授权的情况下，现有 localStorage 原文不会自动上传。

## 10. 合流接口与依赖

- 输入来自应用编排层，不直接接受模型自由输出。
- 为咨询师系统提供会话/检查点读取和原子写入。
- 为督导系统提供 `saveIfNewer` 检查点写入。
- 为反馈系统提供去敏运行事件、评测和版本记录存储。
- 工具系统默认无数据库写权限；有副作用的工具返回 command，由编排层提交。

## 11. 允许修改与暂缓修改

独立建设阶段建议新增 `backend/persistence/`、相关测试和 migration。暂缓直接修改：

- `app/page.tsx`
- `lib/conversation-runtime.ts`
- `app/api/chat/route.ts`
- `app/api/supervision/route.ts`
- 其他系统的 contracts

`db/schema.ts` 是共享热点。可以在本分支完成数据库候选 schema，但最终由集成分支处理与反馈系统表结构的合并。

## 12. 交给新 AI 对话的启动说明

```text
你负责 MoodLens 后端重组中的“数据库与持久化系统”。
先完整阅读 docs/backend-systems/README.md 和
docs/backend-systems/01-database-system.md。
只在独立 worktree/分支 codex/backend-database 工作。
先做数据资产和 Repository 契约，不要直接改聊天路由，不要默认把
浏览器中的敏感对话上传 D1。实现必须包含内存 Repository、D1 adapter、
迁移与契约测试，并记录所有需要在最终集成阶段决定的接口问题。
```

## 13. 未决问题

- 是否需要账号、跨设备同步和多租户隔离？
- 是否允许服务端保存消息原文，保存多久，用户如何查看和删除？
- Cloudflare D1 是否是正式生产存储，还是只作为当前部署适配？
- localStorage v5 数据是否迁移，还是新架构只服务新会话？
- 反馈系统的长期评测数据是否也放 D1，数据量和查询模式是什么？

本手册判断来自源码和配置扫描；目标 Repository 与表结构尚未在项目中实现。
