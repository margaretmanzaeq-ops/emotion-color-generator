# MoodLens 独立氛围观察 Agent 设计规格 v1.0

> 状态：后端 v1 已实现并通过隔离验证；前端“呼吸纸境”、事件持久化与结束回声已接入  
> 设计日期：2026-08-21  
> Agent 名称：Atmosphere Observer / 氛围观察 Agent  
> 角色比喻：**独立氛围组**  
> 最高原则：**它只观察已经发生的人机互动，不参与任何现有 Agent 的协作、决策、监督或运行步骤。**

---

## 0. 六项结论

### 结论一：它是独立旁观 Agent，不是中介 Agent

它不位于调查工作表、咨询师和督察之间，也不向它们提供输入。它只订阅应用层复制出来的不可变对话事实快照，并把结果写入独立的氛围事件账本。

```text
现有主链（保持不变）

用户 → 调查工作表 Agent → 咨询师 Agent → 用户回复
                              └────────→ 独立督察（现行异步策略）

独立氛围组（没有回箭头）

对话事实事件 → 氛围观察 Agent → 氛围输出守门器 → 氛围事件账本 → 前端艺术适配器
```

氛围链中没有任何箭头返回现有主链。

### 结论二：Agent 观察“事实与变化”，不直接设计动画

Agent 输出合法情绪编码、原话依据、认识状态和抽象场域语义，例如“能量较高、边界收紧、保持而非释放”。它不输出 CSS、粒子数量、动画时长、摄像机、着色器或具体视觉构图。

### 结论三：等待动态与情绪动态必须分离

- AI 回复耗时由真实运行时生命周期驱动，属于“回应在场感”。
- 情绪氛围由氛围 Agent 的证据事件驱动，属于“关系环境”。
- 技术延迟不能被 Agent 解释成用户情绪或关系疏离。

### 结论四：线上不增加第二个 LLM 监督 Agent

氛围 Agent 不需要接入现有督察，也不需要一个实时 LLM 监督者。第一版使用确定性 `Atmosphere Guard` 校验编码、原话、证据状态、事件数量和用户可见内容；另建离线评测集做版本回归。

### 结论五：只开放两个工具

1. `lookup_atmosphere_codebook`：只读查询专用的情绪编码候选。
2. `emit_atmosphere_event`：唯一终止工具，把结构化观察写入隔离的氛围事件通道。

它没有发送消息、写画布、写工作表、调用咨询师、请求督察或改变会话状态的工具。

### 结论六：前端艺术方向可以后定

通过稳定的“氛围语义协议”解耦：

```text
Agent Observation
  → Validated Atmosphere Event
  → Atmosphere State Reducer
  → Art Direction Adapter
  → CSS / SVG / Canvas / PixiJS / Three.js Renderer
```

将来更换艺术语言，只替换最后两层，不修改 Agent prompt 和观察逻辑。

---

## 1. 独立性合同

### 1.1 五种隔离

| 隔离维度 | 强制规则 |
|---|---|
| 进程/路由隔离 | 使用独立 `/api/atmosphere-observation` 和独立模型网关配置 |
| 数据隔离 | 只接收应用层复制的不可变快照，不持有现有 Agent 状态引用 |
| 时间隔离 | fire-and-forget；主链绝不 `await` 氛围结果 |
| 权限隔离 | 只允许读专用编码目录、写氛围事件账本 |
| 失败隔离 | 超时、无配置、非法输出、前端渲染失败都不能影响用户回复 |

### 1.2 明确禁止的连接

氛围 Agent 不得：

- 被咨询师 Agent 作为工具调用；
- 调用调查工作表 Agent；
- 调用、询问或复用现有督察 Agent；
- 读取其他 Agent 的 system prompt、隐藏思考、tool trace 或监督 directive；
- 把输出注入咨询师下一轮上下文；
- 修改 `ConversationState`；
- 修改 `EmotionCanvas`；
- 修改 `InvestigationWorksheet`；
- 修改 `SupervisionCheckpoint`；
- 发送或改写用户可见的咨询师消息；
- 以“改善氛围”为理由延迟主链。

### 1.3 可以共享什么

可以共享纯数据定义和纯函数，但不能共享 Agent 协作关系：

- 可以复用 `emotionTheoryManual`、`emotionTheoryEntryByCode` 和 `searchTheoryCodebook()`。
- 可以复用模型网关基础类型和本地配置读写机制。
- 可以复用 `ConversationContextPacket` 的快照结构。
- 可以读取正式画布、工作表和消息的序列化副本。
- 不能复用咨询师的 tool loop、prompt、工作状态或督察决策。

---

## 2. Agent 的职责

### 2.1 唯一职责

> 将对话中已经存在、可以核对的情绪与互动变化，翻译成一个低带宽、可撤回、与艺术实现无关的氛围语义事件。

### 2.2 三种观察模式

```ts
type AtmosphereObservationMode =
  | "user_turn"
  | "canvas_commit"
  | "closure";
```

#### `user_turn`

用户消息已提交后触发。目标是在 AI 回复等待期间或回复前后形成一次低幅度环境观察。

- 当前用户原话是首要证据。
- 历史消息只用于判断延续、纠正、转折和指代。
- 结果默认为可撤回，不直接获得“确认”身份。
- 一轮最多产生一次主氛围事件。

#### `canvas_commit`

正式六层画布完成或被用户修订后触发。原则上不需要再次调用模型，由确定性适配器把正式编码同步到氛围基线；只有存在多编码冲突、用户明确要求解释时才允许调用 Agent。

#### `closure`

对话正式结束后异步触发。目标是选择最多三个有证据的环境节点，生成“环境回声”的结构化内容。

- 不阻塞正式总结和结束操作。
- 不把“请整理并结束”等控制指令当作情绪证据。
- 不生成建议或第二份心理总结。

### 2.3 第一版不单独观察 assistant 完成事件

第一版不在每次咨询师回复后再调用一次氛围模型，原因是：

- 避免每轮两次额外模型调用；
- 避免一个回合发生两次主颜色转向；
- 当前 assistant 回复会自然进入下一次 `user_turn` 的对话上下文；
- 咨询师回复生成期间的“在场感”由真实处理状态控制，不需要氛围 Agent 参与。

如果未来需要专门表达“修复、靠近、疏离”等互动变化，可增加低频 `dyad_checkpoint`，但不能把它升级为咨询师质量评审；质量评审仍属于现有督察。

---

## 3. Agent 收集什么信息

### 3.1 输入事件包

```ts
type AtmosphereObservationPacket = {
  schemaVersion: 1;
  eventId: string;
  mode: AtmosphereObservationMode;
  conversationId: string;
  turnId: string;
  turnNumber: number;
  occurredAt: string;

  currentUserTurn?: {
    content: string;
    sentAt: string;
  };

  conversationWindow: Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
    sentAt?: string;
  }>;

  evidenceSnapshot: {
    activeEvidence: Array<{
      id: string;
      turnId: string;
      turnNumber: number;
      quote: string;
      kind: "new" | "confirmation" | "correction" | "rejection" | "boundary";
      layers: LayerId[];
    }>;
    candidateCodes: Array<{
      evidenceId: string;
      layer: LayerId;
      code: string;
      status: "candidate";
    }>;
    formalCodes: Array<{
      layer: LayerId;
      code: string;
      evidence: string;
      source: "user" | "consultant";
    }>;
    rejectedEvidenceIds: string[];
    supersededEvidenceIds: string[];
    theoryVersion: string;
    theoryContentHash: string;
  };

  canvasSnapshot: EmotionCanvas;

  recentAtmosphereEvents: AtmosphereEvent[];

  closureSnapshot?: {
    fullUserEvidence: Array<{ turnId: string; quote: string }>;
    finalCanvasRevision: number;
  };
};
```

### 3.2 信息优先级

从高到低：

1. 当前用户明确纠正、否认、拒绝或边界表达。
2. 当前用户消息中的直接原话。
3. 用户确认过的正式画布编码。
4. 工作表 active evidence。
5. 工作表 candidate code，只能作为 tentative。
6. 较早对话中的用户原话。
7. assistant 消息，只能帮助理解对话指代和互动上下文，不能单独证明用户情绪。
8. 旧氛围事件，只用于判断延续和变化，不能反过来成为新事实。

### 3.3 明确不收集的信息

- 其他 Agent 的隐藏思考或 prompt；
- 咨询师工具调用过程；
- 督察 warning、评分、关系假设和下一轮 directive；
- 用户输入速度、删除次数、鼠标轨迹、窗口切换等行为遥测；
- 麦克风、摄像头、生理数据；
- 其他会话的数据或跨会话画像；
- 模型 API Key 和供应商健康信息；
- 前端当前想要呈现的颜色或视觉效果。

### 3.4 AI 回复时间如何进入系统

AI 回复耗时不提供给氛围 Agent，因为技术延迟不是情绪证据。

运行时把以下事实直接交给独立的 `Response Presence Controller`：

```ts
type ResponseLifecycleEvent =
  | { type: "user_turn_received"; at: number }
  | { type: "evidence_processing_started"; at: number }
  | { type: "consultant_request_started"; at: number }
  | { type: "consultant_reply_ready"; at: number }
  | { type: "reply_revealing"; at: number }
  | { type: "turn_settled"; at: number }
  | { type: "turn_failed"; at: number; code: string };
```

最终画面由处理状态和氛围状态合成，但两者的来源、意义和存储完全分开。

---

## 4. Agent 怎么“思考”

这里定义的是可审核的判断流程，而不是要求模型向外暴露内部思维链。模型只能提交工具结果，不输出自由文本思考过程。

### 4.1 八步判断程序

#### 第一步：确认事件边界

- 检查 `conversationId`、`turnId`、`mode`。
- 控制指令、空消息、系统错误消息不产生情绪观察。
- 只处理当前事件包，不自行请求其他 Agent 补数据。

#### 第二步：先处理纠正、否认和边界

如果当前用户表示“不对、不是这个意思、别这样理解、我不想谈”，必须先撤回或降低相关旧 signal，而不是继续加强原环境。

#### 第三步：提取证据原子

只提取能在用户消息中逐字定位的短原话，每条证据保持原意，不扩写、不美化、不用 assistant 的总结替代。

#### 第四步：判断认识状态

每个候选 signal 必须属于以下之一：

| 状态 | 含义 |
|---|---|
| `direct` | 用户当前原话直接表达 |
| `formal` | 已存在于正式画布，有可核对证据 |
| `supported` | active evidence 与合法候选共同支持，但未正式确认 |
| `tentative` | 仅有弱关联，需要低权重表达 |
| `negated` | 用户已经否认或纠正 |
| `unknown` | 无足够信息，应留白 |

#### 第五步：查询固定编码

- 正式编码可直接使用，不再搜索同义替代。
- 非正式观察必须调用 `lookup_atmosphere_codebook`。
- 候选必须通过定义和边界判断，不能按词面相似强选。
- 无法区分时 abstain。

#### 第六步：与最近氛围比较

判断本轮是：

- `continue`：同一状态延续；
- `intensify`：有明确新证据，强度增加；
- `soften`：当前表达显示缓和；
- `shift`：出现不同方向；
- `repair`：用户纠正此前观察；
- `settle`：从活动状态趋于稳定；
- `unclear`：不应变化。

Agent 不负责决定过渡时长，只给出语义关系。

#### 第七步：生成抽象场域语义

基于合法 signal 生成低维语义 token：能量、清晰度、场域压力、运动手势和空间趋向。这些 token 只能描述界面表达倾向，不能描述用户人格或 AI 心情。

#### 第八步：自检并提交

提交前检查：

- 每个 code 是否来自工具或正式画布；
- 每个 quote 是否真实存在；
- 是否优先处理了否认/纠正；
- 是否超过 3 个 signal；
- 是否把 tentative 写成事实；
- 是否输出了建议、诊断或 AI 感受；
- 是否应该选择 `hold` 或 `abstain`。

### 4.2 关键行为决策表

| 输入类型 | Agent 决策 | 氛围含义 |
|---|---|---|
| 用户明确描述情绪/身体/需要 | 查码并生成低到中权重 signal | 可发生缓慢变化 |
| “嗯、好、知道了”等低信息回复 | `hold` | 保持当前环境，不制造变化 |
| 用户纠正 AI | `repair` + withdraw 相关 signal | 先撤回，不立刻换成另一套判断 |
| 用户拒绝继续 | 记录 boundary，不解释其原因 | 降低运动、保持空间 |
| 控制消息“整理并结束” | `abstain` | 不把产品操作当情绪 |
| 当前证据互相冲突 | `unclear` | 降低色彩权重、保留混合或留白 |
| 正式画布新增用户确认编码 | 确定性同步优先 | 稳定提高对应色彩权重 |
| 安全流程激活 | Agent 不判断 | 最终渲染由安全 override 降低刺激 |

---

## 5. Agent 系统提示设计

建议系统提示骨架：

```text
你是 MoodLens 的独立氛围观察 Agent。你是应用外部表现层的静默观察者，不是咨询师、调查工作表、督察或用户代理。

你不会与任何其他 Agent 协作，不调用它们，不给它们建议，也不会改变它们的状态、顺序、工具、prompt 或下一轮行为。

你的任务是：只根据提供的单对话事实快照，找出可以由用户原话或正式编码支持的氛围变化，查询固定情绪编码，并提交一个结构化氛围事件。

认识边界：
1. 用户原话是情绪事实的首要来源。assistant 文本只能解释上下文，不能单独证明用户情绪。
2. 当前纠正、否认、拒绝优先于旧观察。
3. candidate 不是正式事实；不确定时必须 abstain。
4. 不从技术延迟、标点、输入速度或界面行为推断情绪。
5. 不诊断、不建议、不安慰、不提问、不评价咨询师质量。
6. 不声称 AI 有真实情绪，不声称关系已达到某个心理阶段。
7. 不输出颜色、CSS、动画参数、画面设计或自由文本回复。

工具规则：
- 非正式编码最多调用 lookup_atmosphere_codebook 两次。
- 最终必须调用 emit_atmosphere_event。
- 如果没有足够证据，提交 decision=abstain；不要为了让页面变化而选择编码。

不要向用户或日志暴露内部思考过程，只提交工具参数。
```

推荐模型参数：

- `temperature: 0–0.2`
- `max_tokens: 800–1200`
- 普通轮总超时 `6s`
- closure 总超时 `10s`
- 最多 2 次编码查询、1 次终止提交
- 工具参数校验失败最多允许 1 次修复

---

## 6. Agent 应调用什么工具

## 6.1 工具一：`lookup_atmosphere_codebook`

用途：从专用只读入口搜索固定编码。底层可复用现有 `searchTheoryCodebook()` 纯函数，但工具实例、调用日志和权限属于氛围 Agent 自己。

### 输入 Schema

```json
{
  "type": "function",
  "function": {
    "name": "lookup_atmosphere_codebook",
    "description": "根据真实用户证据查询可用于氛围观察的固定情绪编码。只读，不写画布或工作表。",
    "parameters": {
      "type": "object",
      "properties": {
        "evidenceQuotes": {
          "type": "array",
          "minItems": 1,
          "maxItems": 3,
          "items": { "type": "string", "maxLength": 160 }
        },
        "layers": {
          "type": "array",
          "maxItems": 6,
          "items": { "type": "string", "enum": ["1", "2", "3", "4", "5", "6"] }
        },
        "limit": { "type": "integer", "minimum": 1, "maximum": 8 }
      },
      "required": ["evidenceQuotes", "layers", "limit"]
    }
  }
}
```

### 服务端预校验

- quote 必须在事件包用户消息中逐字存在；
- 被拒绝或被替代证据不能用于查询；
- control message 不允许查询；
- 单事件最多调用两次。

### 返回内容

```ts
type AtmosphereCodeCandidate = {
  code: string;
  label: string;
  layer: LayerId;
  coreMeaning: string;
  definition: string;
  boundary: string;
  metaphor: string;
  evidenceQuote: string;
};
```

不必把 `hex` 返回给模型。颜色由终止工具处理器按 code 回填，避免模型为了画面效果偏选编码。

## 6.2 工具二：`emit_atmosphere_event`

用途：唯一终止工具。它不是向前端直接发送动画，而是向隔离的氛围事件通道提交语义观察。

### 输入 Schema

```json
{
  "type": "function",
  "function": {
    "name": "emit_atmosphere_event",
    "description": "提交本次独立氛围观察。不会修改消息、画布、工作表、咨询师或督察状态。",
    "parameters": {
      "type": "object",
      "properties": {
        "decision": {
          "type": "string",
          "enum": ["change", "hold", "abstain", "repair", "settle"]
        },
        "changeRelation": {
          "type": "string",
          "enum": ["continue", "intensify", "soften", "shift", "repair", "settle", "unclear"]
        },
        "signals": {
          "type": "array",
          "maxItems": 3,
          "items": {
            "type": "object",
            "properties": {
              "code": { "type": "string", "maxLength": 40 },
              "evidence": {
                "type": "array",
                "minItems": 1,
                "maxItems": 3,
                "items": {
                  "type": "object",
                  "properties": {
                    "turnId": { "type": "string", "maxLength": 120 },
                    "quote": { "type": "string", "maxLength": 160 }
                  },
                  "required": ["turnId", "quote"]
                }
              },
              "epistemicStatus": {
                "type": "string",
                "enum": ["direct", "formal", "supported", "tentative"]
              },
              "salience": {
                "type": "string",
                "enum": ["low", "medium", "high"]
              }
            },
            "required": ["code", "evidence", "epistemicStatus", "salience"]
          }
        },
        "withdrawSignalIds": {
          "type": "array",
          "maxItems": 6,
          "items": { "type": "string", "maxLength": 120 }
        },
        "semanticField": {
          "type": "object",
          "properties": {
            "energy": { "type": "string", "enum": ["low", "medium", "high", "unknown"] },
            "clarity": { "type": "string", "enum": ["diffuse", "soft", "clear", "unknown"] },
            "pressure": { "type": "string", "enum": ["contracted", "held", "open", "unknown"] },
            "motionGesture": { "type": "string", "enum": ["still", "hover", "gather", "drift", "release"] },
            "spatialTendency": { "type": "string", "enum": ["contract", "hold", "open"] }
          },
          "required": ["energy", "clarity", "pressure", "motionGesture", "spatialTendency"]
        },
        "uncertaintyCode": {
          "type": "string",
          "enum": ["none", "insufficient_evidence", "conflicting_evidence", "correction_pending", "control_turn"]
        },
        "closureNodes": {
          "type": "array",
          "maxItems": 3,
          "items": {
            "type": "object",
            "properties": {
              "kind": { "type": "string", "enum": ["opening", "shift", "closing", "uncertainty"] },
              "code": { "type": "string", "maxLength": 40 },
              "evidence": {
                "type": "array",
                "minItems": 1,
                "maxItems": 3,
                "items": {
                  "type": "object",
                  "properties": {
                    "turnId": { "type": "string", "maxLength": 120 },
                    "quote": { "type": "string", "maxLength": 160 }
                  },
                  "required": ["turnId", "quote"]
                }
              }
            },
            "required": ["kind", "code", "evidence"]
          }
        }
      },
      "required": ["decision", "changeRelation", "signals", "withdrawSignalIds", "semanticField", "uncertaintyCode", "closureNodes"]
    }
  }
}
```

### 为什么不让 Agent 输出用户文案

普通轮不需要可见文案，避免氛围 Agent 变成第二个说话者。结束反馈由经过校验的 `closureNodes` 和固定模板生成，因此仍然表达 Agent 的观察，但没有自由文本幻觉和语言风格竞争。

---

## 7. Agent 的正式输出内容

终止工具处理器校验并补全后的事件：

```ts
type AtmosphereEvent = {
  schemaVersion: 1;
  eventId: string;
  conversationId: string;
  turnId: string;
  turnNumber: number;
  mode: AtmosphereObservationMode;
  createdAt: string;

  decision: "change" | "hold" | "abstain" | "repair" | "settle";
  changeRelation: "continue" | "intensify" | "soften" | "shift" | "repair" | "settle" | "unclear";

  signals: Array<{
    id: string;
    code: string;
    label: string;
    layer: LayerId;
    hex: string;
    metaphor: string;
    evidence: Array<{ turnId: string; quote: string }>;
    epistemicStatus: "direct" | "formal" | "supported" | "tentative";
    salience: "low" | "medium" | "high";
    normalizedWeight: number;
  }>;

  withdrawSignalIds: string[];

  semanticField: {
    energy: "low" | "medium" | "high" | "unknown";
    clarity: "diffuse" | "soft" | "clear" | "unknown";
    pressure: "contracted" | "held" | "open" | "unknown";
    motionGesture: "still" | "hover" | "gather" | "drift" | "release";
    spatialTendency: "contract" | "hold" | "open";
  };

  uncertaintyCode: "none" | "insufficient_evidence" | "conflicting_evidence" | "correction_pending" | "control_turn";

  closureNodes: Array<{
    kind: "opening" | "shift" | "closing" | "uncertainty";
    signalId: string;
    evidence: Array<{ turnId: string; quote: string }>;
  }>;

  diagnostics: {
    requestId: string;
    model?: string;
    latencyMs: number;
    toolCalls: number;
    degraded: boolean;
    validationWarnings: string[];
  };
};
```

### 7.1 输出中的事实与观察必须分开

事实部分：

- 用户说过的原话；
- 原话所在 turn；
- 工作表或正式画布中已有的编码身份；
- 固定手册中的 label、layer、hex、metaphor。

观察部分：

- 当前 signal 的认识状态；
- 相对上一环境是延续、缓和、转向还是修复；
- 抽象场域语义。

前端可以展示“依据是什么”，但不能把观察部分改写成“系统已经确定你就是……”。

### 7.2 权重由服务端确定

Agent 只给 `epistemicStatus + salience`，服务端计算权重：

| 状态 | 基础权重范围 |
|---|---|
| `formal` | 0.42–0.58 |
| `direct` | 0.28–0.44 |
| `supported` | 0.18–0.32 |
| `tentative` | 0.06–0.16 |

权重再受以下因素限制：

- 同层冲突：降低；
- 当前纠正：相关旧 signal 归零；
- 连续重复：只做轻微增加；
- 单轮上限：主色变化不超过预设 delta；
- reduced-motion 只影响运动，不改变语义权重。

---

## 8. 确定性 Atmosphere Guard

### 8.1 为什么它比在线监督 Agent 更合适

氛围输出是有限枚举、固定编码和精确原话引用，适合用确定性规则完整校验。再增加一个 LLM 监督者会：

- 增加实时延迟和成本；
- 形成新的 Agent 协作关系；
- 产生“谁监督监督者”的递归问题；
- 让一个本应可解释的结构化任务变得不稳定。

### 8.2 必须执行的守门规则

1. JSON Schema 校验。
2. code 必须存在于 `emotionTheoryEntryByCode`。
3. 非 formal code 必须出现在本次查询返回集合或工作表候选集合。
4. quote 必须在相应 user turn 中逐字存在。
5. assistant quote 不能作为用户情绪证据。
6. rejected/superseded evidence 一律拒绝。
7. `signals.length <= 3`。
8. `closureNodes.length <= 3`。
9. closure control message 不能成为 evidence。
10. model 不能提交 hex；hex 由服务器回填。
11. `hold/abstain` 不允许携带高权重新 signal。
12. `repair` 必须绑定当前纠正证据或合法 withdraw id。
13. 事件必须匹配当前 conversationId、turnId 和理论 hash。
14. 相同 `eventId` 幂等，只保存一次。
15. 超过 TTL 的事件不能进入实时前端。

### 8.3 修复策略

- 第一次工具参数不合格：把具体字段错误返回模型，允许修复一次。
- 第二次仍不合格：生成确定性 `abstain` 事件或直接返回 `event: null`。
- 不尝试让咨询师、工作表或督察修复氛围 Agent 的输出。

---

## 9. 是否需要监督系统

### 9.1 实时结论

**不接入现有督察，不新增在线 LLM 督察。**

实时保障由四部分组成：

```text
Schema Validator
  + Evidence Verifier
  + Codebook Whitelist
  + Runtime/Stale Guard
```

### 9.2 离线监督

Agent 仍需要离线质量管理：

- 建立 80–150 个固定对话片段的黄金评测集；
- 包含明确情绪、含混表达、否认、纠正、低信息、控制消息、结束、安全状态、跨轮转折；
- 每次 prompt、模型或手册版本变化后回放；
- 统计非法引用率、过度变化率、错误确认率、应 abstain 未 abstain 率；
- 面试 Demo 使用固定 Harness 回放一组人工审核事件。

### 9.3 何时才需要升级监督

只有当未来氛围 Agent 获得以下任何权限时，才需要重新评审实时监督：

- 输出直接进入咨询师 prompt；
- 改变用户长期记忆；
- 主动发送自然语言；
- 触发安全流程；
- 决定内容推荐或用户留存策略。

这些权限当前全部不应开放。

### 9.4 与现有安全系统的关系

现有安全系统不监督氛围 Agent，但最终渲染合成器必须接受一个确定性 `safetyOverride`：

```text
safetyOverride active
  → 运动上限降低
  → 对比度提高
  → 装饰层减少
  → 禁止红色闪烁、心跳加速、空间剧烈收缩
```

氛围 Agent 无权取消、弱化或重新解释这个 override。

---

## 10. 工具失败与降级措施

| 失败位置 | 降级行为 | 用户是否感知 |
|---|---|---|
| 环境模型未配置 | 不调用模型，返回 `event: null` | 对话正常；环境保持中性/上一状态 |
| 模型超时 | 6s 后取消等待，主链继续 | 不插入错误气泡 |
| 编码查询失败 | 仅允许使用正式画布编码；否则 abstain | 环境不变化 |
| 模型未调用终止工具 | 允许一次结构化修复 | 通常无感 |
| 非法 code | Guard 删除；无合法 signal 则 abstain | 无感，评审模式可见 warning |
| 编造 quote | Guard 删除并记录 | 无感 |
| 理论 hash 不一致 | 丢弃事件，要求下轮使用新快照 | 保持旧环境 |
| 事件迟到 | turnId/TTL 检查后丢弃 | 不发生突然变色 |
| 用户已切换对话 | Abort + conversationId 检查 | 不串线 |
| 事件账本写入失败 | 仅使用当前内存事件；刷新后不恢复 | 对话不受影响 |
| 前端艺术适配器异常 | 回退静态中性色与原聊天界面 | 功能保持完整 |
| closure 观察失败 | 不显示环境回声 | 正式总结照常存在 |
| reduced-motion | 保留静态颜色，关闭持续运动 | 用户主动选择 |
| safetyOverride | 忽略高运动 token | 安全内容优先 |

### 10.1 降级优先级

```text
正式对话可用
  > 文字可读与安全
  > 环境状态连续
  > 动画完整
  > 艺术复杂度
```

氛围系统任何一层失败，都只能向右降级，不能向左影响对话。

---

## 11. Agent 输出如何耦合前端动画

### 11.1 四级接口

```text
Level 1  AtmosphereEvent
         证据、编码、认识状态、抽象场域语义

Level 2  AtmosphereStateReducer
         撤回、合并、惯性、单轮变化上限、历史状态

Level 3  ArtDirectionAdapter
         把语义 token 翻译为某套艺术语言的 RenderRecipe

Level 4  Renderer
         CSS/SVG/Canvas/PixiJS/Three.js 的具体执行
```

### 11.2 稳定的语义 token

无论未来视觉做成光、雾、流体、植物还是空间建筑，都可以读取：

| Token | 语义 | 不代表什么 |
|---|---|---|
| `energy` | 场域活动水平 | 不等于诊断严重程度 |
| `clarity` | 表达与环境的可辨识程度 | 不模糊正文文字 |
| `pressure` | 空间收紧、保持或开放 | 不代表用户被困住 |
| `motionGesture` | 静止、悬停、聚合、漂移、释放 | 不是固定动画名称 |
| `spatialTendency` | 收拢、保持、打开 | 不决定具体布局 |
| `changeRelation` | 延续、增强、缓和、转向、修复、稳定 | 不代表咨询进展评分 |

### 11.3 Art Direction Adapter 示例

艺术方案尚未定型时，只定义适配器接口：

```ts
type RenderRecipe = {
  palette: {
    base: string;
    primary: string;
    secondary: string;
    primaryWeight: number;
    secondaryWeight: number;
  };
  field: {
    luminance: number;
    depth: number;
    density: number;
    aperture: number;
    focus: number;
  };
  motion: {
    amplitude: number;
    velocity: number;
    coherence: number;
    gesture: "still" | "hover" | "gather" | "drift" | "release";
  };
  transition: {
    kind: "hold" | "blend" | "shift" | "settle";
    durationMs: number;
    easingToken: "soft" | "viscous" | "breathing";
  };
};

interface ArtDirectionAdapter {
  fromAtmosphere(state: AtmosphereState): RenderRecipe;
}
```

Agent 永远看不到 `RenderRecipe`，这样艺术团队可以大胆迭代而不污染观察逻辑。

### 11.4 场景合成优先级

```ts
finalScene = compose({
  atmosphereRecipe,
  responsePresenceRecipe,
  userMotionPreference,
  devicePerformanceProfile,
  safetyOverride,
});
```

优先级：

1. `safetyOverride`
2. 用户“减少动态/关闭环境”偏好
3. 设备性能降级
4. 真实回复处理状态
5. 氛围 Agent 的环境状态

### 11.5 一个抽象示例

氛围事件：

```json
{
  "decision": "change",
  "changeRelation": "intensify",
  "signals": [
    {
      "code": "1.02.01",
      "label": "高唤醒",
      "hex": "#EEB85B",
      "epistemicStatus": "direct",
      "normalizedWeight": 0.38
    }
  ],
  "semanticField": {
    "energy": "high",
    "clarity": "soft",
    "pressure": "held",
    "motionGesture": "gather",
    "spatialTendency": "hold"
  }
}
```

不同艺术适配器可以产生完全不同但语义一致的表现：

- 光环境：暖色边缘光增强、光团缓慢聚合；
- 雾环境：雾层流速略升但空间保持；
- 植物环境：叶片朝中心收拢，不快速生长；
- 几何环境：点阵提高一致性并轻微靠拢；
- 3D 空间：远景粒子速度增加，镜头和正文保持稳定。

---

## 12. 事件账本与生命周期

### 12.1 独立存储

建议单独建立：

```ts
type AtmosphereLedger = {
  conversationId: string;
  theoryVersion: string;
  events: AtmosphereEvent[];
  acceptedSignalIds: string[];
  rejectedSignalIds: string[];
  userCorrections: AtmosphereCorrection[];
  latestStableState: AtmosphereState;
};
```

它不合并进 `EmotionCanvas` 或 `InvestigationWorksheet`，只作为 `ConversationThread` 下的独立子状态持久化。

### 12.2 幂等键

- 普通轮：`${conversationId}:${turnId}:atmosphere:v1`
- 画布同步：`${conversationId}:canvas:${revision}:atmosphere:v1`
- 结束：`${conversationId}:closure:${finalCanvasRevision}:atmosphere:v1`

### 12.3 实时 TTL

- `user_turn` 事件建议实时 TTL 为 12 秒。
- 事件超过 TTL 后仍可进入调试日志，但不能突然改变当前画面。
- closure 事件不使用实时 TTL，只要会话仍存在即可展示。

### 12.4 用户纠正

用户对氛围的纠正只写入 `AtmosphereLedger`：

```ts
type AtmosphereCorrection = {
  id: string;
  conversationId: string;
  signalId: string;
  action: "accept" | "reject" | "replace";
  replacementCode?: string;
  note?: string;
  createdAt: string;
};
```

默认不发给咨询师。如果用户明确选择“把这个纠正带回对话”，才作为下一轮普通用户消息进入原主链。

---

## 13. 结束反馈协议

### 13.1 不生成第二个聊天者

氛围 Agent 不在消息列表中以头像或气泡出现。结束反馈是界面卡片，不是 assistant message。

### 13.2 由结构化节点生成

`closureNodes` 经 Guard 校验后，由固定呈现器组装：

```ts
type AtmosphereFeedback = {
  title: "这段对话留下的环境回声";
  nodes: Array<{
    kind: "opening" | "shift" | "closing" | "uncertainty";
    code: string;
    label: string;
    hex: string;
    evidence: Array<{ turnId: string; quote: string }>;
  }>;
  disclaimer: "这是基于对话证据的界面观察，不是诊断；你可以纠正或删除。";
};
```

### 13.3 用户动作

- 贴近：接受本地氛围记录。
- 不贴近：拒绝 signal，立即从稳定环境中撤回。
- 查看依据：显示原话、编码、状态与固定颜色。
- 删除环境记录：只删除 `AtmosphereLedger`。
- 带回对话：显式地将纠正作为一条新用户消息发送；默认不发送。

---

## 14. 可直接复用的现有项目能力

### 14.1 直接复用

- `emotionTheoryManual`：理论版本、hash 和六层规则。
- `emotionTheoryEntryByCode`：终止工具的合法编码与固定颜色回填。
- `searchTheoryCodebook()`：专用查询工具的底层纯函数。
- `ConversationContextPacket`：构建有预算的单会话窗口。
- `InvestigationWorksheet`：只读证据快照。
- `EmotionCanvas`：只读正式编码快照。
- `local-model-gateway-store.ts`：独立模型配置的持久化方式。
- 现有 debug log：扩展独立 `atmosphere` 字段或独立记录类型。

### 14.2 不直接复用

- 咨询师 `record_emotion_clues` 工具实例；
- 咨询师 `search_emotion_codebook` tool loop；
- 督察 prompt、checkpoint 或调度器；
- 关系过程假设；
- 咨询师人格和回复风格控制器。

底层纯函数可以共享，运行时角色和工具权限必须重新定义。

---

## 15. 可用或可借鉴的开源项目

### 15.1 推荐第一阶段直接使用

#### Motion

[Motion for React](https://motion.dev/docs/react) 适合把稳定的 React 状态映射为可中断、可平滑过渡的 DOM/SVG 动画，也提供 reduced-motion 能力。适合等待状态、环境层淡入、颜色/透明度/位置过渡。第一版建议把它作为可选动画编排层；简单颜色变化仍优先使用 CSS transition。

结论：**推荐直接使用或至少借鉴其 motion value / spring / reduced-motion 设计。**

#### Color.js

[Color.js](https://github.com/color-js/color.js/) 支持 LCH 等颜色空间中的插值和混合，适合把固定 hex 以更感知均匀的方式合成，减少多色插值变脏。

结论：**推荐用于颜色归一化、混色与对比度测试；也可先用原生 `color-mix(in oklab, ...)`，再决定是否引入依赖。**

#### simplex-noise.js

[simplex-noise.js](https://github.com/jwagner/simplex-noise.js/) 是小型、无依赖、可设种子的 JavaScript/TypeScript noise 实现。适合生成可复现的缓慢漂移、雾场和纹理变化。

结论：**如果最终视觉需要有机运动，推荐小范围使用；必须固定 seed，避免刷新后环境完全变化。**

### 15.2 推荐用于艺术原型

#### p5.js

[p5.js](https://p5js.org/) 是面向创意编程的免费开源 JavaScript 库，适合设计师快速验证光、雾、粒子、流线和声音视觉概念。

结论：**非常适合做艺术方向探索和独立 sketch；第一版不建议把整个聊天页面建立在 p5 draw loop 内。**

#### tsParticles

[tsParticles](https://github.com/tsparticles/tsparticles) 提供 TypeScript 粒子引擎、React 组件和可扩展插件体系，可以快速验证密度、速度、颜色和交互参数。

结论：**适合快速验证“粒子是否有用”，但不要直接采用烟花、星空等默认 preset；容易让产品看起来像通用营销背景。**

### 15.3 艺术方向确定后再决定

#### PixiJS

[PixiJS](https://github.com/pixijs/pixijs) 是面向高性能 2D 的 WebGL/WebGPU 渲染器，适合大量精灵、滤镜、纹理和自定义 2D 场。

结论：**如果最终方向是二维雾场、流体感粒子或纹理混合，PixiJS 是最值得进入生产评估的引擎。当前阶段先不安装。**

#### Three.js / React Three Fiber

[React Three Fiber](https://github.com/pmndrs/react-three-fiber) 是 Three.js 的 React renderer；其官方仓库说明 v9 对应 React 19，技术上与当前项目版本相容。

结论：**只有当艺术方向明确需要真实景深、空间镜头和三维材质时再用。面试 Demo 第一版不建议上 3D，它会显著增加性能、调试和视觉失控风险。**

### 15.4 适合固定艺术资产，不适合核心环境算法

#### Rive

[Rive Web Runtime](https://rive.app/docs/runtimes/web/web-js) 提供开源 Web 运行时、状态机和 Canvas/WebGL2 渲染，适合设计师制作可交互的固定视觉物件。

#### Lottie

[Lottie Web](https://github.com/airbnb/lottie-web) 可以在 Web 上渲染设计师预制的 After Effects 动画。

结论：**Rive/Lottie 适合头像呼吸、等待标志、结束回声等有限状态资产，不适合承担根据 173 个编码连续生成环境的核心层。**

### 15.5 状态建模参考

#### XState

[XState](https://github.com/statelyai/xstate) 提供事件驱动状态机、statechart 和基于模型的测试工具。

结论：**可以借鉴它描述 `idle → received → processing → revealing → settled` 的方法。当前项目只需 `useReducer` 即可，等并发状态明显变复杂后再引入依赖。**

### 15.6 推荐选型组合

```text
Agent/数据：现有 TypeScript + JSON Schema 风格手工 Guard
状态：useReducer（先不引入 XState）
颜色：原生 OKLab color-mix 或 Color.js
基础动画：CSS + Motion
有机漂移：simplex-noise.js（可选）
艺术原型：p5.js
生产二维场：PixiJS（待艺术方向确认）
三维空间：React Three Fiber（暂缓）
固定微动画：Rive/Lottie（按需）
```

---

## 16. 评测指标

### 16.1 硬性指标

- 非法 code 进入事件账本：`0`。
- 编造用户原话进入事件账本：`0`。
- rejected/superseded 证据被采用：`0`。
- 氛围失败造成咨询师失败：`0`。
- 跨 conversation 串线：`0`。
- 主链因等待氛围结果增加时延：`0ms`。

### 16.2 模型质量指标

- 应 abstain 场景的 abstain 召回率。
- 明确纠正场景的 repair 召回率。
- 低信息回复的无变化率。
- 一轮多于一次主转向的比例。
- tentative 被错误提升为正式状态的比例。
- 用户“不贴近”率和具体原因。

### 16.3 艺术耦合指标

- 相同 AtmosphereEvent 在不同 renderer 中语义是否一致。
- 关闭动画后信息是否仍可理解。
- 事件从到达到开始过渡的延迟。
- 动画是否遮挡或降低正文可读性。
- 安全 override 是否能覆盖所有 renderer。

---

## 17. 实施顺序

以下顺序用于约束实现；后端 A–C 与前端 D–E 均已完成首版：

### A. 冻结独立性和 Schema（已完成）

- 确认本文件的输入包、两个工具和输出事件。
- 建立 TypeScript 类型与 JSON Schema 测试。
- 先不接真实模型和前端动画。

### B. 实现纯 Guard（已完成）

- codebook whitelist；
- quote verifier；
- evidence status；
- idempotency/stale；
- 权重归一化；
- deterministic abstain。

### C. 建立 Agent Harness（v1 已完成）

- 已建立 8 项自动化隔离与 Guard 测试；后续在模型选型时扩展为 20–30 组质量样本；
- 验证 control、否认、纠正、含混、明确情绪和 closure；
- 比较 1–2 个低延迟模型。

### D. 建立独立事件账本（已完成）

- 只写 atmosphere state；
- 每线程保存稳定快照、最近 40 条事件和用户否认记录；
- 评审模式以环境依据抽屉展示原话、编码、认识状态与降级边界。

### E. 再设计前端艺术适配器（已完成首版）

- 使用 CSS 自定义变量和五层低成本渐变实现“呼吸纸境”；
- `/demo` 使用明确标记的固定事件回放；
- Agent 无需随艺术方向返工。

---

## 18. Agent 设计验收清单

- [x] Agent 有独立路由、独立模型配置、独立 prompt。
- [x] 主链没有任何步骤等待氛围 Agent。
- [x] 氛围 Agent 没有调用其他 Agent 的工具。
- [x] 只开放 lookup 和 emit 两个工具。
- [x] code、hex、quote、evidence status 全部由 Guard 验证。
- [x] 模型不输出 CSS、动画和用户回复。
- [x] 技术延迟不进入情绪判断。
- [x] 用户纠正优先于历史 signal。
- [x] abstain 是正常成功结果，不是失败。
- [x] 无配置和失败时保持静态环境。
- [x] 不接现有督察、不新增在线 LLM 督察。
- [x] 安全状态通过最终渲染 override 生效。
- [x] 艺术适配器可在不改 Agent 的情况下替换。
- [x] closure 反馈不阻塞、不进入聊天气泡、不改正式画布。
- [x] 所有事件都携带 conversationId/turnId 并通过输出 Guard。
- [x] 独立事件账本完成持久化和评审审计界面。

---

## 19. 后端 v1 实现清单

后端 v1.1 在不改写现有聊天、工作表、督察、模型网关或部署配置的前提下，补上了浏览器可见的独立 API 设置线路：

| 文件 | 责任 |
|---|---|
| `app/api/atmosphere-observation/route.ts` | 独立 GET/POST API、工具循环、超时和失败降级 |
| `app/api/atmosphere-gateway/route.ts` | 独立浏览器设置 API、本机限制、最小请求检测、失败不启用 |
| `lib/atmosphere-observer-core.ts` | 无框架依赖的输入清洗、证据核验、codebook 与 Atmosphere Guard |
| `lib/atmosphere-observer.ts` | 将现有情绪手册以只读方式适配为专用 codebook，并定义独立 prompt |
| `lib/atmosphere-model-gateway.ts` | 优先读取独立本地项目文件，未启用时回退 `ATMOSPHERE_*` |
| `lib/local-atmosphere-gateway-store.ts` | `.moodlens/atmosphere-gateway.local.json` 的独立读写、清洗和 sidecar 支持 |
| `tests/atmosphere-observer.test.mjs` | 工具权限、证据约束、纠正撤回、控制轮 abstain 和源码隔离测试 |
| `tsconfig.atmosphere.json` | 只覆盖新增后端链路的隔离类型检查入口 |

### 19.1 配置边界

后端 v1.1 **不会**读取或回退到 `MODEL_*`、`CONSULTANT_*`、`SUPERVISOR_*`、`DEEPSEEK_*` 等现有键。氛围模型只有两条独立来源：

1. 浏览器 `/settings/api` 写入的 `.moodlens/atmosphere-gateway.local.json`。
2. 未启用本地文件时的 `ATMOSPHERE_*` 专用环境变量。

```env
ATMOSPHERE_ENABLED=true
ATMOSPHERE_PROVIDER=openai-compatible
ATMOSPHERE_BASE_URL=https://your-provider.example/v1
ATMOSPHERE_API_KEY=replace-me
ATMOSPHERE_MODEL=your-low-latency-model
```

这些值本次没有写入 `.env.local`、`.env.example` 或任何部署文件。浏览器写入的本地文件在 `.moodlens/` 下，已被 Git 和 Demo 打包排除。未配置、禁用、超时、模型错误或 Guard 拒绝时，观察接口均降级为 HTTP 200 的 `event: null`，现有回复主链不受影响。

### 19.2 已完成验证

- 独立测试：8/8 通过。
- 新增文件 ESLint：通过。
- 独立 TypeScript 检查：通过。
- Next.js 生产构建：通过，并生成 `/api/atmosphere-observation`。
- 运行中 GET/POST 冒烟测试：通过；未配置时正确静态降级，控制指令轮正确 abstain。
- 原有 `/api/chat`、`/api/worksheet`、`/api/supervision` 冒烟测试仍为 HTTP 200。
- 全量旧测试的 5 项失败来自现有本地模型配置与旧测试预期不一致；为遵守部署冻结原则，本次没有改动相关配置或旧代码。

### 19.3 前端接入边界

- 前端只在工作表更新后复制不可变快照，fire-and-forget 调用本接口；咨询师 Promise 不等待氛围结果。
- 事件只写入所属 conversationId 的 v12 环境状态，迟到、重复、非法编码和降级结果都不能覆盖当前线程。
- 环境依据、固定回放和 closure 回声属于表现层，不写回正式画布、工作表、咨询师或督察。

---

## 20. 最终定义

氛围观察 Agent 不是“第四个协作专家”，而是系统外侧的一名静默记录者：

> 它看见已经发生的对话，从事实中选择有限的环境信号，把这些信号交给艺术系统；它既不能改变 AI 怎么工作，也不能替用户定义感受。

这一角色定义必须在后续产品文案、架构图、代码权限和评审演示中保持一致。
