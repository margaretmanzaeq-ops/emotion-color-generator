# 督导 Agent 系统开发手册

> 独立建设编号：04  
> 当前状态：独立 API 和异步检查点机制已存在，仍与客户端 runtime 和共享状态耦合  
> 建设原则：审阅已完成轮次，只约束未来，不阻塞或改写当前回复

## 1. 系统目的

督导 Agent 在咨询师回复已经完成后，审阅本对话尚未复核的轮次，检查连续性、主动权、边界、议程、收敛、关系过程和安全风险，并生成可版本化的下一轮检查点。

督导不是第二个面向用户的咨询师，也不是同轮实时裁判。它不能撤回已发送内容；真正需要当前轮立即处理的安全和明确边界必须由同步确定性规则负责。

## 2. 当前实现和关联文件

| 文件 | 当前职责 | 状态 |
| --- | --- | --- |
| `app/api/supervision/route.ts` | 督导配置、tool schema、prompt 调用、结果清洗和 checkpoint 构建 | 已实现，约 666 行 |
| `lib/supervision.ts` | schedule、checkpoint 类型/清洗、新旧比较、应用和 prompt brief | 已实现 |
| `lib/supervision-turns.ts` | 收集尚未复核的已完成轮次 | 已实现，有测试 |
| `lib/conversation-runtime.ts` | 咨询师完成后 `void reviewInBackground(...)`，调用督导并写调试记录 | 已实现，但运行时耦合 |
| `lib/conversation-agenda.ts` | 督导更新入口队列和主动权 | 共享领域依赖 |
| `lib/relationship-process.ts` | 关系过程状态和过期规则 | 共享/督导依赖 |
| `lib/safety-state.ts` | 同步安全状态 | 共享依赖，督导不能替代 |
| `lib/conversation-context.ts` | 督导上下文包清洗和版本 | 共享依赖 |
| `tests/supervision-turns.test.mjs` | 未审阅轮次收集测试 | 已实现 |

当前默认行为包括：按轮次或 checkpoint/finish 调度、独立模型配置、异步失败不阻塞回复、检查点新旧版本比较、一次性警告和下一轮问题策略。

当前状态标签：**已有实现，需要服务化、持久化和契约强化**。

## 3. 核心不变量

1. 督导输入只包含一个 `conversationId` 的已完成轮次。
2. 审阅依据必须带 `reviewedThroughTurn` 和 `contextVersion`。
3. 过期结果不能覆盖更新的状态。
4. 督导失败不使本轮咨询师请求失败。
5. 同一审阅范围重复执行应幂等，至少不能重复施加一次性警告。
6. 督导只能写入约定字段和有限硬约束，不能任意改画布或用户消息。
7. 督导输出不直接展示为用户事实或诊断。

## 4. 系统边界

### 本系统负责

- 督导调度决策和审阅范围。
- 督导 prompt、模型调用和结构化工具结果。
- checkpoint/warning/dialogue control 的清洗与版本比较。
- 议程、关系过程和下一轮约束的督导建议。
- 过期、失败、禁用和跳过结果事件。

### 本系统不负责

- 生成当前轮用户可见回复。
- 修改已经发送的咨询师回复。
- 替代同步安全门。
- 直接写数据库或客户端状态。
- 执行长期绩效分析和自动发布。
- 跨对话记忆或读取其他用户会话。

## 5. 目标目录建议

```text
backend/
  agents/
    supervisor/
      contracts.ts
      service.ts
      scheduler.ts
      review-scope.ts
      prompts/
      checkpoint-builder.ts
      checkpoint-validator.ts
      warning-policy.ts
      model-adapter.ts
      events.ts
```

共享议程、安全、上下文和关系状态从公共 domain/contracts 导入。督导 tool 从工具系统 registry 导入。

## 6. 建议服务契约

```ts
type SupervisionReviewRequest = RuntimeEnvelope & {
  completedTurns: SupervisionCompletedTurn[];
  context: ConversationContextPacket;
  conversationState: ConversationState;
  currentCheckpoint?: SupervisionCheckpoint;
  sessionCommand: "start" | "continue" | "checkpoint" | "finish";
};

type SupervisionReviewResult = RuntimeEnvelope & {
  scheduled: boolean;
  reason: string;
  checkpoint?: SupervisionCheckpoint;
  events: RuntimeEvent[];
  usage?: TokenUsage;
};

interface SupervisorService {
  shouldSchedule(input: SupervisionScheduleInput): SupervisionScheduleDecision;
  review(input: SupervisionReviewRequest): Promise<SupervisionReviewResult>;
}
```

检查点至少包含审阅到的轮次、依据的上下文版本、创建时间、下一轮控制、有效期或消费语义，以及产出它的督导 artifact 版本。

## 7. 调度和应用时序

```text
咨询师完成本轮
  -> 应用层持久化咨询师结果
  -> 向用户返回
  -> 产生 supervision.requested 事件/任务
  -> 督导读取不可变轮次快照
  -> 生成 checkpoint
  -> 应用层执行 saveIfNewer
  -> 下一轮咨询师读取仍有效的 checkpoint
  -> 一次性警告消费或过期
```

首期可以继续使用 Worker `waitUntil` 或应用内后台任务，但接口不得绑定某一种队列实现。正式可靠性要求提高后，再替换为 durable queue。

## 8. 建设阶段

### 阶段 A：行为和时序测试

- 固定默认间隔、禁用、checkpoint/finish 强制调度行为。
- 覆盖咨询师失败、督导失败、重复调度、晚到结果和跨对话污染。
- 固定一次性警告的应用和过期语义。

### 阶段 B：服务抽离

- 抽出 scheduler、review scope、checkpoint builder/validator 和模型 adapter。
- 让 `SupervisorService` 可使用 fake model 独立运行。
- 保持旧 API 响应兼容。

### 阶段 C：异步边界

- 用显式事件/任务代替客户端 runtime 内部的隐式后台流程。
- 数据库通过 `saveIfNewer` 保证版本安全。
- 失败只记录事件和状态，不回滚咨询师结果。

### 阶段 D：影子评估

- 对固定对话样本比较旧/新 checkpoint。
- 统计过度控制、漏检边界、错误提问策略和 stale 比率。
- 正式切换由集成分支完成。

## 9. 验收标准

- SupervisorService 可脱离 Next.js、浏览器和数据库运行。
- 同一轮完成后，咨询师响应不等待督导模型调用。
- 跨对话数据无法进入同一审阅请求。
- 晚到旧检查点不会覆盖新状态，并有测试证明。
- 重复任务不会重复产生有效的一次性约束。
- 禁用督导时咨询师仍可完整运行。
- 结构化输出越权、缺字段或不合法约束会被拒绝或降级。
- 督导只能通过有限 allowlist 修改下一轮控制字段。
- 所有结果关联督导模型、prompt、工具和策略版本。
- 指标能够区分 `complete`、`failed`、`stale`、`skipped` 和 `disabled`。

## 10. 与其他系统的接口

- 从数据库读取不可变完成轮次和最新 checkpoint，通过 Repository 条件写入。
- 从工具系统获得 `submit_supervision_review` 定义/校验，不在 route 复制 schema。
- 咨询师只读取已经由应用层确认有效的 checkpoint。
- 反馈系统消费督导事件和匿名化结果，不能直接改变下一轮状态。
- 共享安全门始终先于督导；督导只能提出复核或未来约束。

## 11. 允许修改与暂缓修改

独立建设阶段建议新增 `backend/agents/supervisor/`、测试和旧 API adapter。可以修改督导专属文件，但应避免与咨询师/反馈分支共同改 `lib/conversation-runtime.ts`。

暂缓修改：

- `app/api/chat/route.ts`
- `app/page.tsx`
- `lib/debug-log-client.ts`
- `db/schema.ts`
- 共享 contracts 的最终版本

对 `conversation-runtime.ts` 的改线建议写成集成说明或独立小补丁，不在并行阶段直接合并。

## 12. 交给新 AI 对话的启动说明

```text
你负责 MoodLens 后端重组中的“督导 Agent 系统”。
先完整阅读 docs/backend-systems/README.md、
docs/backend-systems/04-supervisor-agent-system.md 和
docs/prd-ai-agent-tool-audit.md 中的 T06/调度章节。
只在独立 worktree/分支 codex/backend-supervisor 工作。
必须保持 response-first、supervision-background；督导只审阅已完成轮次，
只影响未来，不改写当前回复。先写时序、幂等、过期和失败测试，再抽离
SupervisorService。不要直接写数据库，不要与其他分支共同改 conversation-runtime。
```

## 13. 未决问题

- 督导任务首期继续由浏览器触发，还是改为服务端 `waitUntil`？
- 对可靠执行是否需要队列、重试和死信机制？
- 哪些 hard constraints 可以自动生效，哪些只作为软建议？
- 关系过程状态由督导独占写入，还是咨询师也能提交候选？
- 督导频率依据固定 N 轮，还是结合风险、成本和会话命令动态调整？

本手册以当前异步机制为行为基线；可靠后台任务和新 SupervisorService 尚未实现。
