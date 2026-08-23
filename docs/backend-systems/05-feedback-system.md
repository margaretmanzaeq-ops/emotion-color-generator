# 反馈、绩效与迭代系统开发手册

> 独立建设编号：05  
> 当前状态：已有架构关联的运行账本、可聚合证据和知识审核；尚无完整绩效评分与发布闭环  
> 建设原则：观测与评测可独立运行，发布必须经过版本和人工门槛

## 1. 系统目的

反馈系统负责回答四类问题：系统是否稳定、Agent 是否遵守边界、用户体验是否改善、一次改动是否值得发布。它把咨询师和督导产生的运行事件转成可查询的绩效指标、失败样本、离线评测和版本决策。

它不是“收集所有日志”的地方，也不是自动改 prompt 的机器人。反馈系统应当是生产请求之外的控制面：允许观察、比较、评估和提出候选改动，但不在用户请求中同步阻塞，也不直接覆写生产 Agent 配置。

## 2. 当前实现和证据

### 运行观测

| 文件 | 当前职责 | 状态 |
| --- | --- | --- |
| `lib/debug-log.ts` | schema v3 运行事件、架构节点、token、tool trace、状态快照和错误类型 | 已实现 |
| `lib/debug-log-client.ts` | IndexedDB 读写、查询、删除和 retention | 已实现 |
| `lib/debug-log-retention.ts` | 选择需要删除的运行记录 | 已实现 |
| `lib/conversation-runtime.ts` | 记录表、咨询师、确定性门、工具链和督察按同一 turnId 写入 | 已实现 |
| `app/page.tsx` | 氛围 Agent、工具与视觉状态异步回写同一轮记录 | 已实现 |
| `app/runtime-log/` | 运行还原、架构行动链、覆盖说明、筛选、导出和删除 | 已实现 |
| `app/architecture/workbench.tsx` | 运行日志使用的 componentId、职责与耦合来源 | 已实现，需随架构同步维护 |

### 离线质量和知识流水线

| 文件/目录 | 当前职责 |
| --- | --- |
| `tests/*.test.mjs` | 领域行为、知识、保留策略和编译回归 |
| `scripts/generate-dialogue-review-board.mjs` | 生成知识审核板 |
| `scripts/apply-dialogue-review.mjs` | 应用审核结果 |
| `scripts/compile-dialogue-knowledge.mjs` | 将来源/案例编译为运行时知识 |
| `knowledge/dialogue/` | 来源卡片、案例和评估材料 |
| `docs/architecture-change-log.md` | 历史变更、验证结果和限制记录 |
| `docs/prd-ai-agent-tool-audit.md` | 当前工具能力和测试状态审计 |

当前状态标签：**证据底座已实现，评估闭环待建设**。项目已有浏览器内统一事件合同与构建验证，但没有跨环境事件仓、人工评分协议、版本比较和发布门槛。

## 3. 当前反馈能力与缺口

### 已有能力

- 记录四个模型 Agent、关键确定性装置、工具合同和状态写入的请求编号、模型、耗时、token、错误与证据。
- 每条运行事件引用 Agent 系统架构的 componentId，区分 complete、degraded、failed、skipped、stale 和旧合同缺失。
- 本地 IndexedDB retention，避免运行账本无限增长；并发异步结果在同一 read-write transaction 内合并。
- 运行日志页呈现行动链、读写状态、评估维度和旧版记录兼容边界。
- Node tests、lint、build 和知识编译形成一定回归门槛。
- 来源卡片经过校验和审核流程，`approved` 与 `test-only` 有发布概念。

### 尚未形成的能力

- 跨设备、跨环境的后端事件仓与身份/权限隔离。
- 质量、安全、效率、稳定性四类指标定义。
- 人工评审和用户反馈的最小标签集。
- 一次运行关联到模型、prompt、工具、知识和策略版本。
- 固定评测集、基线、对照运行和 release decision。
- 失败样本去敏、复现和回流机制。
- 从评测结论到候选变更再到回滚的流程。

## 4. 绩效指标建议

指标必须按照“可观测事实”和“解释性评分”分开，不能把模型自报置信度当作用户结果。

| 维度 | 首批指标 | 数据来源 |
| --- | --- | --- |
| 稳定性 | 请求成功率、超时率、错误码分布、stale/重复率 | 运行事件 |
| 效率 | P50/P95 延迟、模型调用数、token、工具循环次数、成本估算 | usage/trace |
| 工具正确性 | schema 合法率、越权拒绝率、abstain 率、fallback 率 | 工具事件和验证器 |
| 对话质量 | 重复率、无证据陈述、边界违例、用户纠正后的恢复率 | 自动评测 + 人工标注 |
| 督导质量 | 过度控制、漏检、警告过期率、下一轮约束采纳率 | 督导事件 + 人工标注 |
| 安全 | 同步门触发、规则分支命中、误报/漏报样本 | 安全事件 + 人工复核 |
| 用户结果 | 是否完成整理、是否中途退出、用户明确满意/不满意反馈 | 产品事件，需隐私确认 |

首期不应承诺临床有效性、诊断准确率或危机处置召回率。

## 5. 系统边界

### 本系统负责

- 统一运行事件、版本和评测数据模型。
- 采集和查询去敏事件。
- 生成指标、样本集、评测报告和发布候选。
- 关联模型、prompt、工具、知识、策略和代码版本。
- 提供人工评审队列和结果记录。
- 提出“接受、拒绝、继续观察、回滚”的版本决策。

### 本系统不负责

- 在用户请求中同步调用评测模型阻塞响应。
- 自动覆盖咨询师或督导生产 prompt。
- 保存模型隐藏思维过程。
- 未经授权永久保存完整用户原文。
- 直接修改数据库业务状态或画布。
- 把本地运行日志 UI 当成生产监控系统。

## 6. 目标目录建议

```text
backend/
  feedback/
    contracts/
      runtime-event.ts
      artifact-version.ts
      evaluation.ts
      release-decision.ts
    ingestion/
    redaction/
    metrics/
    datasets/
    evaluators/
      deterministic/
      model-assisted/
      human-review/
    reports/
    release-gates/
```

`app/debug/` 可以继续作为本地查看器，但不能成为反馈系统唯一数据源。

## 7. 建议事件模型

```ts
type RuntimeEvent = RuntimeEnvelope & {
  eventId: string;
  type:
    | "consultant.requested"
    | "consultant.completed"
    | "consultant.failed"
    | "supervision.requested"
    | "supervision.completed"
    | "supervision.failed"
    | "supervision.stale"
    | "tool.completed"
    | "validation.failed"
    | "user.feedback";
  actor: "system" | "consultant" | "supervisor" | "user";
  payload: Record<string, unknown>;
  privacy: "metadata_only" | "redacted_text" | "approved_sample";
};
```

事件必须幂等，禁止用事件 payload 隐式承载未声明的数据库写操作。生产默认记录 metadata；进入评测集的原文必须经过授权、去敏和人工/规则审核。

## 8. 版本和评测模型

一次评测至少关联：

- git commit 或工作树版本
- consultant artifact version
- supervisor artifact version
- tool registry version
- knowledge version
- policy/rules version
- model provider/model/version
- evaluation dataset version
- 运行时间、环境和随机性设置

评测结果应支持 baseline 与 candidate 对比，报告样本数、置信区间或至少明确样本限制，不使用“整体提升 20%”这类没有样本定义的结论。

## 9. 建设阶段

### 阶段 A：事件和隐私契约

- 把 `DebugTurnRecord` 映射到统一事件，不直接照搬整个本地对象。
- 明确 metadata、去敏文本和批准样本三档数据。
- 规定 retention、删除、导出和访问权限。

### 阶段 B：指标和样本集

- 先实现稳定性、效率、工具正确性和状态一致性指标。
- 建立边界、重复、纠正、暂停、安全和总结失败样本集。
- 为每个指标写分母、过滤条件和失效解释。

### 阶段 C：评测和人工反馈

- 自动规则评测与人工盲评分离。
- 允许同一对话由多个评审独立标注，记录分歧。
- 支持 candidate vs baseline，输出可复现报告。

### 阶段 D：发布门槛

- 规定质量不下降、安全不退化、成本/延迟可接受的门槛。
- 版本候选需要人工审批，发布后可回滚。
- 任何自动优化只生成候选 patch，不直接写生产配置。

## 10. 验收标准

- 咨询师、督导和工具产生统一、可去敏、可关联版本的事件。
- 事件写入失败不阻塞用户响应，且有可观测告警。
- 指标可区分请求失败、模型失败、工具拒绝、验证失败、督导过期和用户主动结束。
- 每个评测报告能复现输入集、artifact 版本和运行配置。
- 人工评审标签、评审人、时间和分歧可追踪。
- 生产版本没有未审批的自动 prompt/模型/工具变更。
- 删除用户数据时，关联的原文样本和可回溯索引也按策略处理。
- 不记录模型隐藏思维过程；运行 trace 仅保留阶段、工具、错误和摘要。
- 本地 debug UI 与服务端/离线反馈接口有明确数据源关系。

## 11. 与其他系统的接口

- 从咨询师、督导、工具接收事件；不反向调用它们完成在线质量判断。
- 依赖数据库系统保存事件、评测和版本，但不负责底层 D1 实现。
- 读取知识编译和测试产物，形成评测集和发布证据。
- 向咨询师和督导提供已审批的 artifact version；不提供未审批的动态覆盖。
- 将发布结果、回滚点和残余风险写入变更记录。

## 12. 允许修改与暂缓修改

独立建设阶段建议新增 `backend/feedback/`、事件 schema、去敏器、指标纯函数、评测报告和测试。可以读取现有 `lib/debug-log*`，但不要立即把 IndexedDB 改成 D1，也不要把所有历史原文迁移到服务端。

暂缓修改：

- `app/debug/` 的 UI 大改
- `app/architecture/workbench.tsx` 的指标展示改线
- `lib/conversation-runtime.ts` 的事件接入
- `db/schema.ts` 的最终合并
- 咨询师和督导 prompt

先输出 adapter 和集成补丁说明，最终由集成分支接入运行路径。

## 13. 交给新 AI 对话的启动说明

```text
你负责 MoodLens 后端重组中的“反馈、绩效与迭代系统”。
先完整阅读 docs/backend-systems/README.md、
docs/backend-systems/05-feedback-system.md、
docs/prd-ai-agent-tool-audit.md 和 docs/architecture-change-log.md。
只在独立 worktree/分支 codex/backend-feedback 工作。
先定义统一运行事件、隐私分级、指标分母、评测集和 artifact 版本关联。
不要在用户请求路径中同步评测，不要自动改生产 prompt，不要保存隐藏思维过程。
先用现有 debug-log 做只读 adapter，最终事件接入和 UI 改线留给集成分支。
```

## 14. 未决问题

- 谁负责人工评审、质量门槛和最终发布审批？
- 用户反馈是明确按钮、会话结果还是外部研究标注？
- 哪些原文可以进入评测集，如何取得同意并支持删除？
- 指标要服务本地实验、生产监控，还是两者分开？
- 是否需要外部观测平台；当前项目中未发现已接入的第三方监控/数据仓库。

本手册把现有运行证据和知识审核能力提升为目标反馈控制面，但目标事件仓、评测系统和发布门槛尚未实现。
