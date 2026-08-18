# 咨询师 Agent 系统开发手册

> 独立建设编号：03  
> 当前状态：核心能力已运行，但主要集中在超大 route 中  
> 建设原则：保留行为基线，拆出清晰的咨询师编排服务，不做无证据的全量重写

## 1. 系统目的

咨询师 Agent 是唯一直接生成用户可见咨询式回复的后端角色。它接收单对话上下文、当前画布和状态、用户偏好以及未过期的督导检查点，在安全和领域约束内完成本轮回应、必要的情绪编码，以及用户明确请求时的阶段或最终整理。

产品边界不变：MoodLens 是自我整理工具，不是诊断、治疗或危机干预服务；编码是可撤回假设，不是客观分类。

## 2. 当前实现和关联文件

### 主要入口

| 文件 | 当前职责 | 风险 |
| --- | --- | --- |
| `app/api/chat/route.ts` | POST/GET、模型配置、工具 schema、工具循环、状态迁移、回复和总结 | 约 3591 行，最高爆炸半径 |
| `lib/conversation-runtime.ts` | 浏览器端调用咨询师 API、写调试记录、触发异步督导 | 同时连接咨询师、督导和反馈 |
| `app/page.tsx` | 构造请求、维护线程和呈现结果 | 页面状态和应用状态耦合 |

### 咨询师领域与策略

| 文件 | 能力 |
| --- | --- |
| `lib/agent-charter.ts` | 产品宪章和默认咨询师风格 |
| `lib/dialogue-policy.ts` | 观察、校准、规划、状态迁移、硬护栏、连续性恢复 |
| `lib/conversation-agenda.ts` | 多入口议程、主动权和停止决策 |
| `lib/conversation-context.ts` | 单对话上下文包、预算和语义线程 |
| `lib/emotion-canvas.ts` | 画布、本体、会话状态和编码变化 |
| `lib/material-routing.ts` | 情绪/关系/事务/产品/安全等材料分流 |
| `lib/safety-state.ts` | 同步窄规则安全状态和固定响应 |
| `lib/relationship-process.ts` | 关系过程状态和可撤回假设 |
| `app/emotion-ontology.json` | 173 项运行时情绪本体 |
| `app/dialogue-knowledge.json` | 编译后的运行时对话知识 |

### 相关测试和文档

- `tests/agent-boundaries.test.mjs`
- `tests/dialogue-compiler.test.mjs`
- `tests/ontology-pipeline.test.mjs`
- `tests/knowledge-pipeline.test.mjs`
- `docs/architecture-change-log.md`
- `docs/prd-ai-agent-tool-audit.md`

当前状态标签：**已有实现，需要解耦和真实模型验证**。

## 3. 当前真实流程

普通轮次大体执行：请求清洗 → 意图/安全/材料路由 → 线索审计 → 候选检索和理论选择 → 对话规划 → 模型回复 → 硬护栏 → 状态更新。不可编码材料通常只调用一次模型；复杂情绪轮允许有限的工具阶段。

阶段整理或结束执行：完整历史审计 → 处理待判断候选 → 结构化总结 → 逐句证据校验 → 最多一次重写 → 安全降级。只有 `finish` 才结束会话。

回复返回后，客户端 runtime 才异步调用督导；督导不应成为当前轮咨询师生成的内部同步步骤。

## 4. 当前问题

- HTTP 协议、Agent 编排、工具执行和领域规则难以单独测试。
- 大量函数只存在于 route 内，任何修改都可能影响普通回复、编码、总结和 fallback。
- 模型 provider 配置和通用 Chat Completions client 在咨询师 route 内重复实现。
- summary protocol、工具 schema 和验证器混在同一文件，版本不可独立追踪。
- 状态由客户端、route 和多个 lib 共同维护，写入所有权不清。
- 自动测试主要使用 mock，真实模型下的遵循率和长对话质量仍未知。

## 5. 系统边界

### 本系统负责

- 咨询师目标、宪章和 prompt 组装。
- 单轮咨询师工作流及其有限模型调用预算。
- 决定在工具系统允许的范围内调用何种工具。
- 将工具结果转换为候选回复和状态 command。
- 回复、编码和总结的咨询师侧验证与降级。
- 产生结构化诊断、usage 和运行事件。

### 本系统不负责

- 直接写 D1 或 localStorage。
- 定义数据库表。
- 修改督导历史结论或执行同轮同步督导。
- 计算长期绩效或自动发布 prompt。
- 把安全关键词规则交给模型自行决定是否执行。
- 执行现实任务或输出诊断/治疗结论。

## 6. 目标目录建议

```text
backend/
  agents/
    consultant/
      contracts.ts
      service.ts
      orchestrator.ts
      stages/
        preflight.ts
        observe.ts
        code.ts
        respond.ts
        summarize.ts
      prompts/
        charter.ts
        dialogue.ts
        summary.ts
      validation/
        reply-validator.ts
        summary-validator.ts
      fallback/
      model-adapter.ts
      events.ts
```

通用工具从工具系统导入；共享状态从公共 contracts/domain 导入；具体数据库和 HTTP 类型不得进入该目录。

## 7. 建议服务契约

```ts
type ConsultationTurnRequest = RuntimeEnvelope & {
  mode: "assessment" | "roleplay";
  sessionCommand: "start" | "continue" | "checkpoint" | "finish";
  userMessage: string;
  context: ConversationContextPacket;
  conversationState: ConversationState;
  canvas: EmotionCanvas;
  preferences: UserPreferences;
  roleplayConfig?: RoleplayConfig;
  supervisionCheckpoint?: SupervisionCheckpoint;
};

type ConsultationTurnResult = RuntimeEnvelope & {
  replyMessages: string[];
  canvasCommands: CanvasCommand[];
  stateCommands: StateCommand[];
  sessionComplete: boolean;
  usage: TokenUsage;
  traces: ToolTrace[];
  validation: ValidationSummary;
  events: RuntimeEvent[];
};

interface ConsultantService {
  runTurn(request: ConsultationTurnRequest): Promise<ConsultationTurnResult>;
}
```

`ConsultantService` 不持久化结果。应用编排层检查版本并提交 Repository，然后安排督导。

## 8. 内部阶段约束

### Preflight

清洗输入，验证对话隔离、边界、安全信号和材料类型。确定性暂停/危险响应不得等待模型。

### Observe

只登记可核对的用户证据。普通轮次不重复抽取历史线索；短确认、纠正和拒绝必须进入对应状态分支。

### Code

候选召回不等于结论；只能写入返回白名单。证据不足允许 abstain，调用次数必须有限。

### Respond

生成自然、具体、不过度顺从的回复。硬护栏只处理证据、边界、安全、协议和明显死路，不把整段回复改写成模板话术。

### Summarize

只在 checkpoint/finish 执行；逐句绑定证据并校验信息域、因果、诊断和建议。失败有限重试后降级。

## 9. 建设阶段

### 阶段 A：冻结行为基线

- 为普通不可编码轮、情绪编码轮、短确认、纠正、拒绝、暂停、安全、checkpoint 和 finish 建 characterization tests。
- 记录当前模型调用上限、tool choice、错误码和响应结构。

### 阶段 B：抽离无副作用模块

- 抽出模型 client、prompt builder、summary validator、response splitter 和 fallback。
- route 保持兼容调用，结果结构不变。

### 阶段 C：建立 ConsultantService

- 用 fake model 和 fake tools 运行完整状态机。
- 将工具调用改为工具系统 registry。
- 返回 command/events，不写存储。

### 阶段 D：兼容适配和影子验证

- 提供旧 `/api/chat` 请求/响应到新 service 的 adapter。
- 使用固定对话样本比较旧/新状态变化、调用次数和降级行为。
- 正式改线由集成分支完成。

## 10. 验收标准

- route 主体只做输入输出适配，不再包含大段 prompt、工具 schema 或总结算法。
- ConsultantService 可在 Node 测试中脱离 Next.js、浏览器和 D1 运行。
- 所有模型调用经过单一 adapter，并有超时、取消、错误归一化和 usage。
- 普通轮、编码轮和总结轮的调用预算有测试。
- 暂停、拒绝和即时安全分支不会误调用编码工具。
- 所有画布新增/替换/删除都保留用户证据并通过白名单。
- 短确认不会触发重复解释；纠正不会被当作新事实确认。
- summary 硬错误有限重试，失败后安全降级而非循环。
- 督导失败不影响本轮回复结果。
- 响应事件包含模型、prompt、工具、知识和策略版本。

## 11. 与其他系统的接口

- 从数据库/应用层获得单对话快照，但不导入数据库实现。
- 通过工具 registry 调用工具，不复制工具 schema。
- 只读取未过期督导检查点；不直接调用督导内部函数。
- 向反馈系统发运行事件；反馈系统不得在请求中同步反调咨询师。
- 专业知识以只读、版本化产物进入 prompt/工具。

## 12. 允许修改与暂缓修改

本分支建议新增 `backend/agents/consultant/`、测试和旧 route adapter。咨询师系统是 `app/api/chat/route.ts` 的最终语义所有者，但并行阶段不要一次性重写或删除旧实现。

暂缓修改：

- `lib/conversation-runtime.ts` 的督导与调试逻辑
- `app/api/supervision/route.ts`
- `db/schema.ts`
- 其他系统 contracts
- `package.json` 中非必要依赖

## 13. 交给新 AI 对话的启动说明

```text
你负责 MoodLens 后端重组中的“咨询师 Agent 系统”。
先完整阅读 docs/backend-systems/README.md、
docs/backend-systems/03-consultant-agent-system.md、README.md、
docs/architecture-change-log.md 和 docs/prd-ai-agent-tool-audit.md。
只在独立 worktree/分支 codex/backend-consultant 工作。
先用 characterization tests 固定现有行为，再建立可独立测试的 ConsultantService。
不要推倒重写，不要直接写数据库，不要同步等待督导，不要复制新的工具实现。
并行阶段保留旧 route，通过 adapter/影子测试证明兼容，最终改线留给集成分支。
```

## 14. 未决问题

- 新 ConsultantService 首期是否完全行为兼容，还是允许修复已知对话质量问题？
- 通用 LLM gateway 是合流阶段公共层，还是暂由咨询师系统提供 adapter？
- `relationship-process` 的语义所有权属于共享领域还是督导；当前建议共享类型、督导主要写入。
- prompt、工具和策略分别如何定版本，回滚粒度多大？
- 哪些真实对话可以合法进入回归样本，如何去敏？

本手册不证明重构已经完成；它把当前高耦合实现转化为咨询师系统的施工和验收边界。
