# 工具与确定性能力系统开发手册

> 独立建设编号：02  
> 当前状态：能力丰富但定义、调度、业务规则和 route 实现混杂  
> 建设原则：区分模型可调用工具、领域服务和开发脚本

## 1. 系统目的

工具系统为咨询师和督导提供受限、可验证、可版本化的能力。它的核心价值不是“让 Agent 什么都能做”，而是把允许调用的动作、输入输出、副作用、失败方式和权限边界明确下来。

MoodLens 当前不是通用插件平台。工具范围限于本地情绪本体、画布、对话状态、总结和督导审阅，不包含联网搜索、浏览器、邮件、支付或现实任务执行。

## 2. 当前工具资产

### 模型 function tools

| 工具 | 所属 Agent | 状态 | 当前位置 |
| --- | --- | --- | --- |
| `record_emotion_clues` | 咨询师 | 已接入 | `app/api/chat/route.ts` |
| `search_emotion_codebook` | 咨询师 | schema 和处理存在，当前调度不可达 | `app/api/chat/route.ts` |
| `select_theory_codes` | 咨询师 | 已接入 | `app/api/chat/route.ts` |
| `compose_emotion_summary` | 咨询师 | 已接入 | `app/api/chat/route.ts` |
| `propose_user_preference` | 咨询师 | schema/处理/前端承接存在，当前调度不可达 | `app/api/chat/route.ts`、`app/page.tsx` |
| `submit_supervision_review` | 督导 | 已接入 | `app/api/supervision/route.ts` |

详细现状证据见 `docs/prd-ai-agent-tool-audit.md`。不可达工具不能在重组时被标成已上线；应先补调度和端到端测试，或明确删除。

### 确定性领域能力

| 文件 | 能力 | 是否应作为模型自由工具 |
| --- | --- | --- |
| `lib/material-routing.ts` | 材料分流和编码资格 | 否，属于同步前置规则 |
| `lib/safety-state.ts` | 窄范围安全信号和固定响应 | 否，必须先于异步 Agent |
| `lib/conversation-context.ts` | 单对话上下文预算、压缩和清洗 | 否，属于应用能力 |
| `lib/conversation-agenda.ts` | 入口队列和状态迁移 | 否，属于领域状态机 |
| `lib/emotion-canvas.ts` | 本体白名单、搜索、画布变更 | 搜索/变更可封装为工具，领域不变量不可交给模型 |
| `lib/dialogue-policy.ts` | 观察清洗、规划、回复硬护栏 | 否，属于策略与验证器 |
| `lib/supervision-turns.ts` | 收集未审阅轮次 | 否，属于督导输入构造 |

### 开发和知识工具

`scripts/` 中的本体生成、资料导入、知识编译、审核板生成和审核应用属于离线开发流水线。它们可以共享 schema，但不能注册成运行时 Agent 工具。

当前状态标签：**部分实现**。工具能力真实存在，但注册、处理和调度高度集中在 route，两个工具不可达。

## 3. 当前问题

- `const tools`、输入 schema、执行分支和状态机都集中在 3591 行的聊天 route。
- “工具”“护栏”“状态机”“脚本”在文档和代码中容易被混称。
- 工具 schema 没有独立版本，无法把一次回归关联到具体工具版本。
- 工具执行结果经常直接修改 route 内局部状态，难以独立测试。
- 权限主要由当前控制流隐式保证，缺少统一的调用前置条件。
- 已开发但不可达的工具增加维护成本和误报能力风险。

## 4. 分类与边界

### A. Agent 可调用工具

具备稳定名称、JSON schema、调用预算、权限和结构化结果。模型可以请求调用，但服务端必须重新校验。

### B. 确定性领域服务

由应用编排自动执行。它们不受模型自由选择，尽可能纯函数化，并通过领域状态表达结果。

### C. 开发/知识流水线

只在构建、审核和发布阶段运行，输出版本化产物，不进入用户请求关键路径。

本系统不负责 Agent 的人格、对话目标、督导判断、数据库表结构或绩效发布决策。

## 5. 目标目录建议

```text
backend/
  capabilities/
    registry/
      tool-definition.ts
      tool-registry.ts
      permissions.ts
    model-tools/
      record-emotion-clues/
      search-emotion-codebook/
      select-theory-codes/
      compose-emotion-summary/
      propose-user-preference/
    domain-services/
      material-routing/
      safety/
      context/
      agenda/
      canvas/
      response-validation/
    execution/
      executor.ts
      budgets.ts
      errors.ts
```

离线知识脚本可以继续放在 `scripts/`，但应消费和生成明确版本的 schema/产物。

## 6. 建议工具契约

```ts
type ToolSideEffect = "none" | "state_command" | "external";

type ToolDefinition<I, O> = {
  name: string;
  version: string;
  owner: "consultant" | "supervisor" | "shared";
  inputSchema: object;
  outputSchema: object;
  sideEffect: ToolSideEffect;
  maxCallsPerTurn: number;
  execute(input: I, context: ToolExecutionContext): Promise<ToolResult<O>>;
};

type ToolResult<T> =
  | { status: "ok"; output: T; commands: StateCommand[]; traces: ToolTrace[] }
  | { status: "abstained"; reason: string; traces: ToolTrace[] }
  | { status: "rejected"; code: string; message: string; traces: ToolTrace[] }
  | { status: "failed"; code: string; retryable: boolean; traces: ToolTrace[] };
```

工具不得直接写 D1。画布修改、偏好修改等副作用返回 `StateCommand`，由咨询师/应用编排验证版本后提交。

## 7. 每个工具必须有的元数据

- 稳定 Tool ID、名称和语义版本。
- 所属 Agent 和能力所有者。
- 前置条件、禁止条件、最大调用次数。
- 输入/输出 schema 和长度/数量上限。
- 是否需要用户确认。
- 读取的最小上下文和允许产生的 command。
- 证据要求和越权处理。
- 超时、重试、abstain、fallback 策略。
- trace、耗时、错误码和版本事件。
- 单元测试、schema 测试、权限测试和回归案例。

## 8. 建设阶段

### 阶段 A：完整盘点

- 从两个 route 提取六个工具的 schema、处理分支和调用条件清单。
- 将确定性能力和开发脚本单独列出。
- 对两个不可达工具作出“接入或删除”的显式建议，不自行宣称接入。

### 阶段 B：注册表和执行器

- 建立版本化 `ToolDefinition`、registry、权限检查和预算器。
- 用 fake execution context 验证拒绝、弃权、失败和成功结果。
- 保留现有工具名称，除非有迁移映射。

### 阶段 C：纯能力迁移

- 优先迁移 `searchTheoryCodebook`、画布白名单、材料路由等低副作用逻辑。
- 再迁移线索记录、理论选择和总结等组合工具。
- 通过 characterization tests 保持当前边界。

### 阶段 D：Agent 适配

- 为咨询师和督导分别输出允许的工具视图。
- 不在本分支正式改线旧 route；提供 adapter 和集成说明。
- 由最终集成分支接入新的 registry。

## 9. 验收标准

- 六个模型工具都有独立 schema、版本、执行器和测试。
- 不可达工具状态有端到端证据，不能只检查字符串存在。
- 工具输入中的用户证据可核验，assistant 文本不能伪装成用户证据。
- 未召回编码无法通过 `select_theory_codes` 写入画布。
- 重复调用、超预算、未知工具、错层编码和过期上下文有稳定错误码。
- 纯工具在相同输入下产生相同输出；涉及模型的步骤通过 adapter 隔离。
- 工具目录不导入 React、Next route、Drizzle 或浏览器存储。
- 工具执行产生版本化 trace，但不记录隐藏思维过程。

## 10. 与其他系统的接口

- 咨询师系统决定在允许范围内何时调用工具，但不能绕过 registry 校验。
- 督导系统只获得自己的工具集合和只读轮次快照。
- 数据库系统只保存已批准 command 的结果和必要 trace。
- 反馈系统消费 `tool.started/completed/rejected/failed` 事件，不能直接更改工具定义。
- 知识产物通过只读 adapter 输入搜索工具，运行时不得修改来源卡片。

## 11. 允许修改与暂缓修改

独立建设阶段建议新增 `backend/capabilities/` 和测试。可以从现有文件复制并抽象逻辑，但不要在并行阶段删除旧分支。

暂缓共同修改：

- `app/api/chat/route.ts`
- `app/api/supervision/route.ts`
- `lib/conversation-runtime.ts`
- `lib/emotion-canvas.ts`
- `package.json`

如果必须修复原逻辑，应先写成独立补丁说明，留给集成分支应用。

## 12. 交给新 AI 对话的启动说明

```text
你负责 MoodLens 后端重组中的“工具与确定性能力系统”。
先完整阅读 docs/backend-systems/README.md、
docs/backend-systems/02-tools-system.md 和
docs/prd-ai-agent-tool-audit.md。
只在独立 worktree/分支 codex/backend-tools 工作。
必须区分模型 function tools、确定性领域服务和离线开发脚本。
先建立版本化工具契约、registry、权限和测试，不要直接改线聊天 route，
不要把已有 schema 误报为已接入能力。所有副作用返回 command，禁止直接写库。
```

## 13. 未决问题

- `search_emotion_codebook` 和 `propose_user_preference` 是正式接入还是删除？
- 工具 schema 使用手写 JSON Schema，还是引入统一 schema 库？
- 知识搜索属于工具系统还是独立知识系统；当前五系统方案暂按只读依赖处理。
- 工具版本如何与 prompt、模型、本体和策略版本共同登记？
- 未来是否允许外部行动工具；如允许，需要单独的权限和确认模型。

本手册基于当前源码和工具审计；目标 registry 和统一执行器尚未在项目中实现。
