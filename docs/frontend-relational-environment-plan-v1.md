# MoodLens「关系环境」前端改造计划书 v2.0

> 状态：前端 MVP 已实施；呼吸纸境、真实等待、v12 环境账本、评审抽屉、结束回声与固定回放已接入  
> 计划日期：2026-08-21  
> 项目用途：AI 情感陪伴方向产品经理招聘 Demo  
> 核心观念：**对话不是发生在聊天框里，而是发生在人与 AI 共同形成的关系环境里。**  
> 首要架构约束：**新增环境观察 Agent 只能旁路读取和输出，不进入、不改写、不阻塞现有咨询师、调查工作表、督察及完成工具链。**
> Agent 详细规格：`backend-systems/06-atmosphere-observer-agent-system.md`

---

## 0. 执行摘要

本次改造不是给现有聊天页增加一套“情绪换肤”，而是把 MoodLens 从工程型对话工作台改造成一个可进入、可停留、会随人机互动缓慢变化的“关系环境”。

前端改造由四部分组成：

1. **稳定的对话容器**：消息、输入框、纠正权和安全信息始终清晰、稳定，不随情绪剧烈变形。
2. **连续的环境渲染**：背景光、景深、场域密度、运动节奏和空间开合根据经过校验的情绪观察缓慢过渡。
3. **有意义的回复等待**：把模型延迟拆成真实可解释的阶段，让用户在等待期间持续感到“输入已被接住、系统仍在场”，但不伪造进度或假装 AI 正在产生情绪。
4. **独立环境观察 Agent**：只观察当前单对话上下文、情绪调查工作表、正式六层编码与固定颜色手册，输出结构化环境事件；它不回复用户、不向咨询师提供建议、不生成对话议程，也不回写现有 Agent 状态。

一句话架构：

```text
现有主链：用户 → 调查工作表 → 咨询师 → 回复 → 异步督察

独立旁观链：对话事实快照 → 氛围观察 Agent → 校验器 → 氛围事件账本 → 前端连续渲染

两条链之间没有控制、等待或结果回写关系。
```

旁路失败时，现有对话必须照常完成；环境保持上一个已确认状态并自然静止，不能出现错误消息打断陪伴。

---

## 1. 当前产品基线

### 1.1 当前真实运行链路

根据现有代码，普通对话轮次在 `app/page.tsx` 的 `runTurn()` 中执行：

1. 追加用户消息，锁定输入框，进入 `isSending=true`。
2. 调用 `/api/worksheet`，等待调查工作表更新。
3. 调用 `runConversationTurn()`，由 `/api/chat` 获取咨询师完整回复。
4. `/api/chat` 返回后，前端把状态从 `thinking` 改为 `typing`。
5. 前端按每条回复 240–1250ms 的人工延迟依次显示消息。
6. `runConversationTurn()` 在咨询师回复完成后，通过 `reviewInBackground()` 异步执行督察，不阻塞用户看到回复。

当前等待体验只有两种文字状态：

- “正在想……”
- “对方正在输入……”

当前页面已有固定三点跳动动画，但没有表现输入已经保存、系统处理到了什么真实阶段，也没有利用等待时间建立空间连续性。

### 1.2 当前可复用资产

本改造不需要重新发明情绪系统，现有项目已经具备：

- `app/emotion-ontology.json`：完整六层情绪本体。
- `app/color-codebook.json`：固定编码、固定颜色和视觉隐喻。
- `lib/emotion-theory.ts`：理论版本、内容哈希、六层规则与编码查询入口。
- `lib/investigation-worksheet.ts`：单对话原话证据、候选编码、正式编码和修订状态。
- `lib/emotion-canvas.ts`：正式六层画布、关系状态、安全状态和用户偏好。
- `lib/conversation-context.ts`：单对话上下文隔离、压缩和检查点。
- `lib/conversation-runtime.ts`：咨询师主调用与异步督察边界。
- `app/page.tsx`：宽屏、手机、消息、会话切换、画布、结束流程与本地存储。

### 1.3 当前前端问题

| 问题 | 用户感受 | 产品影响 |
|---|---|---|
| 页面以工程工作台和微信仿真为主 | 能用，但不像一个可进入的陪伴空间 | “环境”观念没有成为第一感受 |
| 等待仅显示三点动画 | AI 在几秒到几十秒内像暂时消失 | 情感连续性被延迟切断 |
| 情绪颜色主要存在于结果画布 | 颜色是事后报告，不是对话现场 | 用户看不到关系环境如何形成 |
| 工程状态与体验状态混在一个页面 | 评委能看到能力，但主体验被信息稀释 | 产品主张不够集中 |
| 动态状态只有 thinking/typing | 无法区分输入接收、上下文整理、回应形成、消息呈现 | 等待缺乏真实反馈 |

---

## 2. 产品目标与非目标

### 2.1 产品目标

1. 用户发送消息后 100ms 内获得明确的“已接收”反馈。
2. AI 回复尚未生成时，空间保持连续、有呼吸感，但不喧闹、不催促用户。
3. 环境变化有原话、工作表或正式编码依据，并可被用户纠正。
4. 情绪变化采用连续过渡和状态惯性，不做逐句、逐词、逐颜色跳变。
5. 用户结束对话后，可以看到一份克制、可核对、可否认的“环境回声”。
6. 评委可以清楚看到：多 Agent 内部环境如何通过一个受约束旁路转译成外部体验。
7. 新增能力不能降低咨询师回复成功率，不能改变现有督察时序和咨询师决策。

### 2.2 非目标

- 不把颜色等同于诊断结果。
- 不声称 AI 自己产生了真实情绪。
- 不根据单个词、标点或输入速度直接判断用户情绪。
- 不用高频粒子、闪烁、强缩放等视觉刺激制造“高级感”。
- 不让环境观察 Agent 决定咨询师说什么、问什么或下一步做什么。
- 不让环境 Agent 写入正式六层画布、调查工作表、督察检查点或关系假设。
- 第一版不引入 WebGL、3D 引擎、音效或全屏视频背景。

---

## 3. 不可破坏的架构合同

### 3.1 现有主链保持原样

以下顺序和权属必须保持：

```text
用户消息
  → Investigation Worksheet Agent 更新证据
  → Consultant Agent 自主对话/编码/整理
  → 用户收到咨询师回复
  → Independent Supervisor 按现行策略异步审阅
```

新增环境 Agent 不能：

- 出现在 `/api/chat` 的工具列表中；
- 被咨询师调用；
- 把观察结果注入咨询师 prompt；
- 修改 `ConversationState`、`EmotionCanvas`、`InvestigationWorksheet`；
- 修改督察调度、检查点或下一轮 directive；
- 延迟或拦截咨询师回复；
- 在失败时让本轮对话失败。

### 3.2 旁路只读合同

环境观察 Agent 的数据权限如下：

| 数据 | 权限 | 用途 |
|---|---|---|
| 当前单对话上下文 | 只读 | 判断当前表达与前文是延续、修正还是转折 |
| 当前用户原话 | 只读、必须保留原文边界 | 为每条观察提供可核对证据 |
| 调查工作表快照 | 只读 | 查看 active/rejected/superseded 证据和候选编码 |
| 正式六层画布 | 只读 | 读取用户已确认或咨询师已写入的正式编码 |
| 固定颜色手册 | 只读 | 从合法编码取得固定 hex 和 metaphor |
| 环境历史 | 只读 | 判断是延续、转折还是逐渐稳定 |
| 前端环境状态 | 不直接读取 | 防止 Agent 为了“画得好看”反向编造观察 |

### 3.3 失败隔离合同

- 环境请求使用独立超时，建议普通轮 `6s`、结束轮 `10s`。
- 环境请求不参与 `await` 咨询师结果的主 Promise。
- 环境请求失败只写调试日志，不向对话区插入错误气泡。
- 观察结果到达时，如果 `conversationId` 或 `turnId` 已过期，直接丢弃。
- 用户切换对话时，旧环境请求使用 `AbortController` 取消；即使服务端未真正停止，也不能回写新对话。
- 环境 Agent 未配置时，使用“中性环境 + 真实等待阶段”，不做情绪猜测。

---

## 4. 目标体验架构

### 4.1 四层前端空间

```text
┌─────────────────────────────────────────────────────┐
│ A. Ambient Field 环境场                              │
│    固定颜色、光、深度、密度、方向；缓慢连续变化       │
│                                                     │
│   ┌─────────────────────────────────────────────┐   │
│   │ B. Stable Conversation 容器                 │   │
│   │    消息、输入、纠正、安全信息始终稳定可读    │   │
│   │                                             │   │
│   │ C. Response Presence 回复在场感             │   │
│   │    真实处理阶段、长等待说明、回复逐段出现    │   │
│   └─────────────────────────────────────────────┘   │
│                                                     │
│ D. Reflection Layer 反思层                           │
│    “为何变化”抽屉、环境回声、用户纠正与评审模式      │
└─────────────────────────────────────────────────────┘
```

### 4.2 两条动态通道

必须明确区分：

#### 通道一：处理动态 Processing Motion

来源是前端掌握的真实生命周期：消息已发送、证据整理中、咨询师请求中、回复已返回、逐条呈现中。它只在等待时出现，作用是维持在场感。

#### 通道二：情绪环境 Emotion Environment

来源是经过服务端校验的环境观察事件。它可以跨轮保留和缓慢演变，作用是呈现这段关系空间的当前状态。

处理动态不能改变主色含义；情绪环境不能被用作进度条。

---

## 5. AI 回复等待体验设计

### 5.1 等待状态机

前端把当前 `thinking | typing` 扩展为以下状态：

```ts
type ResponsePhase =
  | "idle"
  | "received"
  | "contextualizing"
  | "forming_response"
  | "reply_ready"
  | "revealing"
  | "settling"
  | "failed";
```

| 阶段 | 真实触发条件 | 界面反馈 | 环境行为 |
|---|---|---|---|
| `received` | 用户消息已追加到本地状态 | “这句话已经留在这里” | 消息周围出现一次 300–500ms 的柔和扩散 |
| `contextualizing` | `/api/worksheet` 已发出、未完成 | “正在把这一轮放回前面的对话里” | 边缘光缓慢聚合，不改情绪主色 |
| `forming_response` | `/api/chat` 已开始、未返回 | “回应正在形成” | 环境保持低速呼吸；观察事件若到达则开始长过渡 |
| `reply_ready` | 咨询师 JSON 已返回 | 不显示技术词 | AI 头像附近亮度轻微上升 |
| `revealing` | 回复消息按段进入列表 | “正在输入” | 局部波纹随段落出现，不推动全局情绪变化 |
| `settling` | 最后一段已显示 | 无额外文案 | 800–1600ms 回到环境常态 |
| `failed` | 主链真实失败 | 使用现有错误协议 | 环境回到前一稳定快照，不染成红色 |

### 5.2 不同等待长度的处理

| 实际等待 | 策略 |
|---|---|
| `< 800ms` | 保留最短 280ms 的接收过渡，避免状态闪烁，不额外制造长延迟 |
| `0.8–6s` | 展示当前真实阶段和低运动环境，不显示百分比 |
| `6–15s` | 文案切换为“这次需要多一点时间；你的输入已经保留” |
| `15–30s` | 降低动画频率，避免用户被持续加载动画催促；保留已用时间但不提供虚假 ETA |
| `> 30s` | 显示“仍在处理”与本地已保存说明；主请求仍按现有超时和错误策略处理 |

### 5.3 回复呈现节奏

当前 `messageDelay()` 会在模型已经耗时较久后继续增加人工等待。建议改为“延迟补偿”：

- 模型真实耗时 `< 2s`：允许较自然的逐段节奏，总人工延迟不超过 `1.2s`。
- 模型真实耗时 `2–6s`：每段间隔 `160–420ms`。
- 模型真实耗时 `> 6s`：首段尽快显示，后续间隔 `100–260ms`，总人工延迟不超过 `700ms`。
- 安全督察接管回复：不做拟人化停顿，内容准备好后优先显示。
- 用户开启“减少动态”：所有人工呈现延迟缩短到 `0–120ms`。

原则：等待设计用于解释真实延迟和保持连续性，不用于故意拖慢系统以伪装“深思”。

### 5.4 输入区策略

第一版继续维持单轮轮替，不允许在 AI 处理中再次发送，避免破坏现有 turnNumber 和上下文边界；但输入区不应完全“死亡”：

- textarea 变为只读视觉态，不降低到难以辨认的 disabled 灰色。
- 保留用户刚才的消息和“已保存”状态。
- P2 可增加“先写在这里”草稿区，只存本地、当前轮结束后才允许发送，不进入当前 Agent 链。

---

## 6. 环境视觉系统

### 6.1 静态环境

静态环境承担安全感，不因情绪改变布局：

- 对话区始终处于视觉中心，宽屏建议最大内容宽度 `760–880px`。
- 消息气泡、输入框、危险提示维持高对比中性底色。
- 页面顶部工程入口收进“产品/评审”二级导航，体验模式默认不展开调试信息。
- 保留“宽屏空间”和“移动空间”两种响应式形态，但不再以微信仿真作为品牌主视觉。
- 环境只占据外围、留白、边缘和深度，不穿过正文文字。

### 6.2 动态视觉参数

第一版只开放六个确定性渲染参数：

```ts
type EnvironmentVisualState = {
  primaryColor: string;
  secondaryColor: string;
  luminance: number;     // 0..1
  motion: number;        // 0..1
  depth: number;         // 0..1
  density: number;       // 0..1
  aperture: number;      // 0..1，空间开合
  focus: number;         // 0..1，清晰/模糊程度
};
```

Agent 不得直接输出这些 CSS 参数。前端只根据合法编码、层级、置信度和状态变化，用纯函数派生它们。

### 6.3 六层与环境通道的固定映射

| 六层 | 主要视觉职责 | 示例 |
|---|---|---|
| 1 整体体验状态 | 全局环境光、亮度、基础色温 | “高唤醒”提高局部亮度，但不闪烁 |
| 2 身体/行为信号 | 呼吸速度、场域收缩、边缘压力 | “胸闷”可略收紧空间，不做胸口图示 |
| 3 情绪概念 | 主强调色与色彩重心 | 只使用手册中该编码的固定 `hex` |
| 4 情境意义 | 景深、焦点、结构清晰度 | “说不清”降低背景边界清晰度，正文不模糊 |
| 5 需要 | 空间开口、趋向和容纳感 | “安全/空间”提升留白与稳定度 |
| 6 回应/行动 | 方向性流动、收束或外展 | 已执行的行动可形成较明确但低速的方向 |

### 6.4 颜色合成规则

1. 所有颜色只能来自 `emotionTheoryEntryByCode` / 固定颜色手册。
2. 每次最多使用一个主色、一个次色、一个中性基底。
3. 正式编码优先级高于候选观察；用户确认高于咨询师记录；当前纠正高于旧记录。
4. `tentative` 观察只影响 8%–18% 的环境色权重，不应大面积换色。
5. `supported` 观察影响 18%–35%；`confirmed` 影响 30%–52%。
6. 文本区背景不使用情绪色直接填充，只允许 3%–8% 的环境透出。
7. 使用 `color-mix(in oklab, ...)` 或等价预计算，避免多个颜色混成脏灰。
8. 安全状态不使用红色闪烁；安全接管时降低运动、提高对比、减少环境信息量。

### 6.5 变化速度与惯性

- 单次环境主过渡：`1800–4200ms`。
- 同一轮微变化：`600–1200ms`。
- 连续状态采用指数平滑，推荐 `next = previous × 0.72 + target × 0.28`。
- 置信度低或与上一状态矛盾时，提高阻尼，不立即反转。
- 一轮最多一次主环境转向，避免多个异步结果造成抖动。
- 对话结束后环境进入稳定快照，不自动恢复默认。

---

## 7. 环境观察 Agent 设计

### 7.1 Agent 定位

建议名称：**Environment Observer / 环境观察 Agent**。

它是一个“静默的界面转译器”，不是咨询师、督察或情绪裁判。它只回答一个问题：

> 在当前可核对证据范围内，前端环境可以安全地表达哪些变化，又有哪些内容必须保持未知？

### 7.2 运行时机

#### 普通轮

用户消息进入本地状态后：

1. 现有调查工作表请求照常启动。
2. 环境观察请求以旁路 Promise 启动，读取当前上下文、加入当前原话后的确定性工作表快照、现有正式画布和环境历史。
3. 主链继续等待调查工作表并调用咨询师，绝不等待环境观察。
4. 环境观察若在本轮仍有效时返回，则校验并生成一次环境转向。
5. 若咨询师先返回，环境观察仍可在回复呈现期间到达；下一轮一旦开始，旧结果作废。

#### 阶段整理/结束轮

- 控制指令本身不能作为情绪证据。
- 普通的当前轮观察跳过。
- 当咨询师完成阶段画布或最终画布后，再异步调用一次 `mode="closure"` 的聚合观察。
- 聚合观察读取完整上下文、最终画布、环境事件历史，生成可展示的“环境回声”。
- 用户不需要等待这份回声才能看到咨询师总结或结束会话。

### 7.3 输入协议

```ts
type EnvironmentObservationRequest = {
  schemaVersion: 1;
  mode: "turn" | "closure";
  conversationId: string;
  turnId: string;
  turnNumber: number;
  currentUserMessage?: string;
  context: ConversationContextPacket;
  worksheet: InvestigationWorksheet;
  canvas: EmotionCanvas;
  previousEnvironment: EnvironmentSnapshot;
  recentEnvironmentEvents: EnvironmentEvent[];
};
```

服务端自行从当前原话和工作表生成有限候选目录；不把前端传来的任意颜色、标签或 CSS 当作可信输入。

### 7.4 Agent 工具输出

模型必须调用结构化工具 `submit_environment_observation`：

```ts
type RawEnvironmentObservation = {
  trajectory: "entering" | "holding" | "shifting" | "settling" | "unclear";
  signals: Array<{
    code: string;
    evidenceQuote: string;
    certainty: "explicit" | "supported" | "tentative";
    salience: "low" | "medium" | "high";
  }>;
  relationalTempo: "slower" | "steady" | "more_active" | "unknown";
  spatialTendency: "contract" | "hold" | "open" | "unknown";
  closureClaims?: Array<{
    text: string;
    evidenceQuotes: string[];
    relatedCodes: string[];
    certainty: "supported" | "tentative";
  }>;
  uncertainty: string;
};
```

禁止模型输出：

- 任意 `hex`、CSS、动画时长、粒子数量；
- 诊断、风险评级、人格标签；
- 建议、安慰、追问、咨询师回复；
- “AI 感到……”或“我们的关系已经……”等无法核验的拟人判断；
- 工作表和画布中没有来源的编码；
- 将 `candidate` 描述成已确认事实。

### 7.5 服务端校验与归一化

服务端返回前必须执行：

1. `code` 必须存在于固定本体。
2. `evidenceQuote` 必须能在本对话用户消息中逐字找到。
3. 普通轮 `explicit` 的证据优先要求来自当前用户消息。
4. `supported` 编码必须存在于 active worksheet candidates 或 formalCodes。
5. `confirmed` 环境权重只从正式画布和用户确认记录派生，模型无权自行声明。
6. `rejected`、`superseded` 证据不能进入观察结果。
7. 单轮最多保留 3 个 signal；同层冲突时降为 tentative 或 abstain。
8. `hex`、`label`、`layer`、`metaphor` 由服务端按合法 code 回填。
9. closure claim 每条必须绑定至少一条真实原话和一个合法 code；不满足则删除。
10. 如果没有足够证据，返回 `trajectory="unclear"` 和空 signals，而不是猜测。

归一化后的前端事件：

```ts
type EnvironmentEvent = {
  schemaVersion: 1;
  id: string;
  conversationId: string;
  turnId: string;
  turnNumber: number;
  mode: "turn" | "closure";
  observedAt: string;
  trajectory: "entering" | "holding" | "shifting" | "settling" | "unclear";
  signals: Array<{
    code: string;
    label: string;
    layer: LayerId;
    hex: string;
    metaphor: string;
    evidenceQuote: string;
    certainty: "explicit" | "supported" | "tentative" | "confirmed";
    weight: number;
  }>;
  relationalTempo: "slower" | "steady" | "more_active" | "unknown";
  spatialTendency: "contract" | "hold" | "open" | "unknown";
  feedback?: EnvironmentFeedback;
  diagnostics: {
    model?: string;
    latencyMs: number;
    degraded: boolean;
    requestId: string;
  };
};
```

### 7.6 独立模型配置

当前实现不扩展 `MODEL_AGENT_ROLES`，避免影响前三个 Agent 的类型、设置文件和运行链路。氛围 Agent 在设置页上作为第四个可见卡片出现，但后端使用独立接口 `/api/atmosphere-gateway` 和独立本地文件：

- `.moodlens/model-gateways.local.json`：咨询师、调查工作表、督察。
- `.moodlens/atmosphere-gateway.local.json`：氛围观察 Agent。

建议保留独立环境变量作为本地文件未启用时的备用来源：

- `ATMOSPHERE_API_KEY`
- `ATMOSPHERE_BASE_URL`
- `ATMOSPHERE_MODEL`
- `ATMOSPHERE_PROVIDER`
- `ATMOSPHERE_ENABLED`

设置页增加第四个 Agent 卡片，并提供“复制咨询师草稿到其它 Agent”。只有检测通过的氛围配置才会启用。

环境 Agent 推荐使用低延迟、低温度模型；它只做受限结构化分类，不需要咨询师同等级推理预算。

---

## 8. 新增 API 规格

### 8.1 路由

`POST /api/atmosphere-observation`

### 8.2 普通响应

```json
{
  "event": {
    "schemaVersion": 1,
    "id": "environment-...",
    "conversationId": "conversation-...",
    "turnId": "user-...",
    "turnNumber": 3,
    "mode": "turn",
    "trajectory": "shifting",
    "signals": [
      {
        "code": "1.03.02",
        "label": "有些模糊",
        "layer": "1",
        "hex": "#B4A470",
        "metaphor": "清晰度与可辨识性",
        "evidenceQuote": "我也说不清为什么",
        "certainty": "explicit",
        "weight": 0.46
      }
    ],
    "relationalTempo": "slower",
    "spatialTendency": "hold",
    "diagnostics": {
      "latencyMs": 1240,
      "degraded": false,
      "requestId": "..."
    }
  }
}
```

### 8.3 降级响应

环境 Agent 未配置、超时或结果不合格时仍返回 `200`：

```json
{
  "event": null,
  "degraded": true,
  "code": "environment_observation_unavailable"
}
```

环境旁路的技术失败不应成为用户对话错误，因此不使用会被主链当成失败的 5xx 传播方式；诊断信息写入 debug log。

### 8.4 为什么第一版不使用 SSE

环境的输入是离散的每轮观察，但渲染是连续的 CSS/SVG 插值。模型的半截 JSON 不应直接驱动颜色，否则会产生闪烁和未经校验的推断。

第一版采用“一轮一个已校验事件 + 前端连续过渡”；只有未来需要展示多个可验证服务端里程碑时再引入 SSE。处理阶段本身由前端真实生命周期驱动，不需要伪流式接口。

---

## 9. 前端状态与数据结构

### 9.1 新增会话状态

每个 `ConversationThread` 增加：

```ts
type ConversationEnvironmentState = {
  snapshot: EnvironmentSnapshot;
  events: EnvironmentEvent[];
  feedback: EnvironmentFeedback | null;
  feedbackStatus: "idle" | "pending" | "ready" | "failed";
  userCorrections: EnvironmentCorrection[];
};
```

`EnvironmentSnapshot` 是渲染后的稳定状态，不保存 DOM 信息：

```ts
type EnvironmentSnapshot = {
  version: 1;
  primaryCode: string | null;
  secondaryCode: string | null;
  visual: EnvironmentVisualState;
  sourceThroughTurnNumber: number;
  updatedAt: string;
};
```

### 9.2 reducer，而不是散落的 setState

建立纯 reducer：

```ts
environmentReducer(state, action)
```

建议 action：

- `TURN_RECEIVED`
- `PROCESSING_PHASE_CHANGED`
- `OBSERVATION_APPLIED`
- `OBSERVATION_IGNORED_STALE`
- `TURN_SETTLED`
- `CLOSURE_FEEDBACK_PENDING`
- `CLOSURE_FEEDBACK_APPLIED`
- `USER_CORRECTED_ENVIRONMENT`
- `RESET_CONVERSATION_ENVIRONMENT`

所有颜色混合、权重、惯性、稳定状态由纯函数生成，便于测试和回放。

### 9.3 工作区迁移

当前工作区为 `moodlens-local-workspace-v11`。建议升级为 v12：

- 旧线程首次加载时补充中性 `environment` 状态。
- 不从历史对话倒推情绪环境，避免用新规则改写旧记录。
- 每个线程只保存最近 80 个 turn event 和最近一次 closure feedback。
- 删除对话时，环境事件与该线程一起删除。
- 环境数据继续只存浏览器 localStorage；调试详情进入现有 IndexedDB 日志。

---

## 10. 组件改造方案

### 10.1 先拆分 `app/page.tsx`

当前首页约 2600 行，不宜继续直接叠加视觉状态。第一阶段先做无视觉变化的组件提取：

```text
app/
  components/
    conversation/
      ConversationShell.tsx
      ConversationHeader.tsx
      MessageList.tsx
      MessageItem.tsx
      Composer.tsx
      ResponsePresence.tsx
    environment/
      ConversationEnvironment.tsx
      AmbientField.tsx
      EnvironmentGlow.tsx
      EnvironmentTexture.tsx
      EnvironmentFeedbackCard.tsx
      EnvironmentInspector.tsx
```

逻辑文件：

```text
lib/
  atmosphere-observer-core.ts      # 服务端类型、校验、权重
  environment-visual-state.ts      # code → 视觉参数纯映射
  atmosphere-ui.ts                 # 前端环境状态机与 packet 适配器
  environment-feedback.ts          # 结束反馈校验/本地纠正
```

### 10.2 环境容器

`ConversationEnvironment` 包裹稳定对话容器，使用 CSS 自定义变量：

```css
--env-primary;
--env-secondary;
--env-luminance;
--env-motion;
--env-depth;
--env-density;
--env-aperture;
--env-focus;
--processing-presence;
```

推荐使用 3–5 个低成本图层：

- 两层径向渐变；
- 一层低透明度 SVG 纹理；
- 一层可变模糊的边缘光；
- 一层只在等待时出现的局部“回应在场”光；
- 可选一层非常低密度的漂移点，不超过 12 个 DOM 节点。

不在消息滚动区内做全屏滤镜，避免滚动和文字重绘性能问题。

### 10.3 体验模式与评审模式

#### 体验模式（默认）

- 只保留品牌、当前对话、环境开关、对话阶段的轻量提示。
- Agent API、架构图、调试日志、PRD 收入右上角“产品说明”。
- 不在首屏持续展示工具轨迹和内部术语。

#### 评审模式

- 保留当前工程入口。
- 增加“环境为何变化”抽屉，展示：合法 code、固定 hex、证据原话、certainty、事件耗时、是否降级。
- 可切换“主链/旁路”视图，清楚证明环境 Agent 没有进入咨询师链。
- 允许冻结某一环境快照，方便评委比较前后变化。

---

## 11. 环境观察与 `runTurn()` 的集成点

保持主链语义不变，建议按以下方式接入：

```ts
// 1. 原逻辑：追加消息、构造 contextPacket
dispatchEnvironment({ type: "TURN_RECEIVED", ... });

// 2. 原 worksheet 请求仍是主链第一步
const worksheetPromise = updateInvestigationWorksheetViaApi(...);

// 3. 新旁路：读取确定性追加后的 worksheet 快照，不阻塞主链
void requestEnvironmentObservation({
  context: contextPacket,
  worksheet: deterministicWorksheetAppend(...),
  canvas,
  previousEnvironment,
}).then(applyOnlyIfTurnIsCurrent).catch(logOnly);

dispatchEnvironment({ type: "PROCESSING_PHASE_CHANGED", phase: "contextualizing" });
const worksheetUpdate = await worksheetPromise;

// 4. 原逻辑：咨询师照常开始
dispatchEnvironment({ type: "PROCESSING_PHASE_CHANGED", phase: "forming_response" });
const result = await runConversationTurn(...);

// 5. 原逻辑：展示回复；环境只收到生命周期事件
dispatchEnvironment({ type: "PROCESSING_PHASE_CHANGED", phase: "reply_ready" });
...
dispatchEnvironment({ type: "TURN_SETTLED" });
```

注意：

- 不给 `runConversationTurn()` 增加环境字段。
- 不修改 `/api/chat` 请求体。
- 不把环境 event 放入 `messages` 或 `contextPacket`。
- 不把用户对环境的本地纠正自动变成咨询师下一轮输入。
- 如果未来用户明确点击“把这个纠正告诉咨询师”，才作为普通用户消息进入下一轮，并完整遵守现有主链。

---

## 12. 结束反馈：“环境回声”

### 12.1 展示目标

结束反馈不是第二份心理总结，也不与六层画布竞争。它只描述这段互动环境怎样变化，以及变化依据是什么。

建议标题：**这段对话留下的环境回声**。

卡片结构：

1. **开始时**：最多一个有证据的环境状态。
2. **变化处**：最多一个明确转折，绑定前后原话。
3. **停留处**：结束时仍不确定或仍在场的内容。
4. **透明说明**：颜色来自固定编码，不代表诊断；用户可以纠正或关闭。

示例结构，不作为固定话术：

```text
这段空间一开始更偏向“有些模糊”。
当你说“……”后，环境逐渐出现了“……”的颜色。
结束时仍有一部分没有足够证据，因此保持留白。

[贴近我的感受] [不太贴近] [查看依据]
```

### 12.2 用户纠正

- “贴近我的感受”：把本地环境反馈状态标记为 accepted，不修改正式画布。
- “不太贴近”：允许选择错误 signal 或填写一句纠正；记录为 `EnvironmentCorrection`。
- “查看依据”：展开原话、编码、颜色和置信度。
- “删除环境记录”：只删除环境历史，不删除对话和六层画布。

### 12.3 与正式总结的边界

| 正式六层总结 | 环境回声 |
|---|---|
| 由咨询师完成工具链生成 | 由环境旁路生成 |
| 是可修订的结构化理解 | 是可关闭的界面观察 |
| 可以覆盖六层内容 | 最多呈现 2–3 个环境变化 |
| 进入正式画布历史 | 不进入正式画布 |
| 对话任务的正式结果 | 关系体验的补充反馈 |

---

## 13. 无障碍、心理安全与性能

### 13.1 动态控制

- 遵守 `prefers-reduced-motion: reduce`。
- 页面提供“环境动态：完整 / 轻微 / 关闭”。
- 关闭动态后仍保留静态颜色和文字状态，不影响功能。
- 不使用频闪；任何持续动画频率低于强刺激区间。
- 页面失焦或 `document.hidden` 时暂停非必要动画。

### 13.2 可读性

- 正文区域达到 WCAG AA 对比度。
- 情绪颜色不是唯一信息通道；“为何变化”中同时显示标签与证据。
- `aria-live` 只播报重要阶段，不能每次动画变化都朗读。
- 长等待最多播报一次补充状态，避免读屏反复打断。

### 13.3 心理安全

- 安全督察激活时，环境立即进入低运动、高对比、低信息密度状态。
- 不使用警报式红色背景和心跳加速动画。
- 环境反馈必须明确“这是一种基于对话证据的界面观察，不是诊断”。
- 用户纠正优先于历史观察；被否认 signal 立即从下一稳定快照移除。

### 13.4 性能预算

- 首版环境不增加大型运行时依赖。
- 动画只使用 `transform`、`opacity` 和有限 CSS 变量，避免频繁 layout。
- 同时运动 DOM 节点不超过 16 个。
- 宽屏目标 60fps；低端设备或省电模式自动降为 30fps/静态渐变。
- 环境事件 JSON 单轮目标 `< 8KB`。
- 环境 Agent 不应显著增加首条咨询师回复 P95；验收标准为主链时延差异不超过测量误差范围或 3%。

---

## 14. 评测指标

### 14.1 体验指标

- **等待连续性感知**：用户是否知道消息已收到、系统仍在工作。
- **被回应感**：环境变化是否让用户感到对话被接住，而不是被分类。
- **环境贴近率**：用户选择“贴近”的比例。
- **纠正率**：用户否认或修正环境观察的比例；该指标不应被隐藏。
- **环境干扰度**：动态是否妨碍阅读、输入和情绪稳定。
- **结束理解度**：用户是否能区分正式六层总结与环境回声。

### 14.2 技术指标

- 环境 Agent 成功率、超时率、空观察率。
- stale event 丢弃数量。
- 非法 code、无原话 evidence、任意颜色注入的拦截数量。
- 主链咨询师成功率和 P50/P95 时延对比。
- 动画帧率、长任务数量、布局偏移。
- `prefers-reduced-motion` 和手动关闭动态的覆盖测试。

### 14.3 招聘 Demo 的成功判断

评委在 5 分钟内能够复述以下三点，即可认为观念表达成功：

1. 这是“关系环境”，不是情绪皮肤。
2. 等待时间也属于人机关系设计，而不是技术空白。
3. 外部环境由一个有证据边界的旁路 Agent 产生，绝不控制咨询师。

---

## 15. 分阶段实施计划

### Phase 0：基线与冻结合同（0.5 天）

交付：

- 记录当前 `runTurn()` 调用顺序和关键时延。
- 保存首页宽屏、手机、长等待、安全接管、结束画布截图。
- 为“环境失败不影响主链”建立回归测试骨架。
- 明确 `/api/chat`、`/api/worksheet`、`/api/supervision` 本轮不改协议。

验收：现有测试、lint、build 全部通过。

### Phase 1：前端组件拆分，无视觉变化（1.5–2 天）

交付：

- 从 `app/page.tsx` 提取消息列表、输入区、等待组件、会话头。
- 保持 DOM 语义、状态逻辑、消息显示和存储行为一致。
- 建立环境组件空壳和 Story/Test fixture。

验收：截图与交互基线无实质变化，现有测试通过。

### Phase 2：真实等待状态机（1–1.5 天）

交付：

- 新增 `ResponsePhase` 和生命周期计时。
- 替换简单 `thinking/typing` 为真实阶段。
- 增加长等待文案、输入已保存提示、延迟补偿策略。
- 安全回复和 reduced-motion 使用独立节奏。

验收：模拟 300ms、3s、8s、20s、失败五类请求，状态不闪烁、不虚报进度。

### Phase 3：静态关系环境与纯渲染器（1.5–2 天）

交付：

- `ConversationEnvironment`、CSS 变量和 3–5 层环境图层。
- 固定 code → visual state 映射。
- 惯性、混色、低运动模式、手机降级。
- 体验模式/评审模式的界面信息重排。

验收：使用固定 fixture 可重放至少 6 种状态，正文对比度通过，动画稳定。

### Phase 4：环境观察 Agent 后端旁路（2–2.5 天）

交付：

- `/api/atmosphere-observation`。
- `submit_environment_observation` 工具和 prompt 合同。
- code/evidence/status/closure claim 校验器。
- 模型配置第四角色与旧本地配置迁移。
- 独立调试记录，不修改现有三个 Agent 的状态结构。

验收：非法编码、编造原话、任意 hex、诊断文本、超时全部被正确降级；主链结果不受影响。

### Phase 5：前后端事件接入（1.5–2 天）

交付：

- 普通轮并行旁路请求。
- stale/abort/conversation isolation。
- `applyAtmosphereEvent`、v12 存储迁移和事件回放。
- “为何变化”评审抽屉。

验收：快速切换两个对话、连续发送、环境超时、咨询师先返回、观察先返回均无串线。

### Phase 6：结束环境回声（1–1.5 天）

交付：

- closure 聚合观察。
- 结束反馈卡、依据展开、贴近/不贴近/删除记录。
- 环境纠正历史与导出字段。

验收：结束反馈不阻塞正式总结，不修改画布，不把控制指令当证据。

### Phase 7：QA、性能与招聘演示（1.5–2 天）

交付：

- 无障碍、性能、视觉回归和长对话测试。
- 评委演示脚本和固定 Harness 环境事件。
- 架构页增加主链/旁路图。
- README、后端系统手册和变更记录同步。

总量预估：**10–14 个开发日**。如果只做可演示 MVP，可在 Phase 0–5 后形成约 **7–10 个开发日**的版本；环境回声和完整 QA 进入下一轮。

---

## 16. 文件级改造清单

### 新增

- `app/api/atmosphere-observation/route.ts`
- `app/components/environment/ConversationEnvironment.tsx`
- `app/components/environment/AmbientField.tsx`
- `app/components/environment/EnvironmentFeedbackCard.tsx`
- `app/components/environment/EnvironmentInspector.tsx`
- `app/components/conversation/ResponsePresence.tsx`
- `lib/atmosphere-ui.ts`
- `lib/environment-visual-state.ts`
- `lib/environment-reducer.ts`
- `lib/environment-feedback.ts`
- `tests/atmosphere-ui.test.ts`
- `tests/environment-reducer.test.mjs`
- `tests/environment-runtime-isolation.test.mjs`
- `docs/backend-systems/06-environment-observer-agent-system.md`

### 修改

- `app/page.tsx`：组件提取、环境状态和旁路调用；不改变咨询师请求体。
- `app/globals.css`：环境层、等待状态、reduced-motion、响应式样式。
- `lib/model-gateway.ts`：增加 `environment` 角色。
- `lib/local-model-gateway-store.ts`：旧配置补空环境角色。
- `app/api/model-gateway/route.ts`：第四角色的读取、检测和保存。
- `app/settings/api/page.tsx`：四 Agent 配置页。
- `.env.example`：环境 Agent 独立变量。
- `scripts/package-demo.mjs`：确认新文档与源码进入包，密钥和本地事件不进入包。
- `app/architecture/workbench.tsx`：增加环境旁路节点。
- `docs/backend-systems/README.md`：更新当前 Harness 说明。
- `docs/architecture-change-log.md`：记录改造和验证结果。

### 原则上不修改

- `app/api/chat/route.ts`
- `app/api/worksheet/route.ts`
- `app/api/supervision/route.ts`
- 咨询师工具定义、督察调度、完成工具链和六层正式编码规则

如实施中发现必须修改上述文件，应先停止并单独评审，因为这意味着旁路设计可能已越过边界。

---

## 17. 测试与验收用例

### 17.1 架构隔离

1. 环境 Agent 返回 500，咨询师正常回复。
2. 环境 Agent 超时，调查工作表和咨询师仍按原顺序完成。
3. 环境 Agent 返回恶意 prompt/HTML/CSS，不进入 DOM 样式和对话消息。
4. 环境 Agent 不能改变下一轮 supervision directive。
5. 环境 Agent 不能增加 `/api/chat` messages 或工具调用。

### 17.2 证据边界

1. 伪造 evidenceQuote 被删除。
2. 不存在的 code 被删除。
3. rejected/superseded 证据不能驱动环境。
4. 只有 candidate 的编码不能获得 confirmed 权重。
5. 用户纠正后，旧 signal 不再继续加权。
6. 无足够证据时环境保持中性或上一稳定态。

### 17.3 并发与隔离

1. A 对话环境请求未返回时切到 B，A 的结果不能写入 B。
2. 同一对话下一轮开始后，上一轮迟到结果被丢弃。
3. 咨询师先返回与观察先返回两种顺序都能稳定展示。
4. 页面刷新后仅恢复当前线程自己的环境。
5. 删除线程时环境历史一起删除。

### 17.4 等待体验

1. 极快请求不闪烁多个阶段。
2. 8 秒等待出现一次明确说明，但没有假百分比。
3. 20 秒等待时动画降频，输入内容仍可见。
4. 回复返回后第一段尽快显示，不叠加不必要人工延迟。
5. 安全督察回复不使用慢节奏和情绪化动画。

### 17.5 视觉与无障碍

1. 宽屏、手机、760px 以下均不遮挡消息和输入。
2. reduced-motion 下所有持续运动停止或缩短。
3. 环境颜色不使正文对比度低于 AA。
4. 200% 缩放仍可发送、纠正和关闭环境反馈。
5. 键盘可以访问环境开关与“为何变化”。

### 17.6 完成定义

必须同时满足：

- `npm run lint` 通过；
- 环境新增单测通过；
- 完整 `npm test` 通过；
- `npm run build` 通过；
- 本地主页和 `/demo` HTTP 200；
- 环境 Agent 关闭时产品仍完整可用；
- 现有咨询师、工作表、督察回归行为不变；
- 招聘演示脚本可以离线使用固定环境事件回放。

---

## 18. 风险与应对

| 风险 | 表现 | 应对 |
|---|---|---|
| 环境过度解读 | 用户觉得被监测或诊断 | 原话校验、低置信度低权重、允许否认、未知时留白 |
| 动画抢走对话注意力 | 用户看背景多于看内容 | 环境只在外围、限制运动节点、静态核心高对比 |
| 新 Agent 与主模型争抢限额 | 咨询师回复变慢 | 独立配置、低预算、短超时、可完全关闭、测量 P95 |
| 异步结果串线 | A 对话颜色进入 B | conversationId + turnId + abort + stale reducer 四重校验 |
| 等待文案拟人欺骗 | 用户以为 AI 正在“感受” | 只描述真实处理阶段，不描述 AI 内心活动 |
| 颜色与文化经验冲突 | 固定色不贴近个体 | 颜色是手册编码的界面语言，不宣称普遍心理事实；允许关闭/纠正 |
| 结束反馈重复正式总结 | 页面出现两套结论 | 环境回声只讲变化和留白，限制 2–3 个观察 |
| 首页工程信息过多 | 环境主张仍不突出 | 体验模式默认收起工程入口，评审模式按需展开 |

---

## 19. 招聘评审演示脚本

建议总时长 5–6 分钟：

### 第一幕：稳定空间（40 秒）

- 进入体验模式。
- 强调聊天容器不随情绪变形，用户始终拥有输入、纠正和关闭动态的权利。

### 第二幕：等待也是交互（60 秒）

- 用户发送一句有真实情绪含量的话。
- 页面先确认输入已保存，再显示真实处理阶段。
- 环境保持低速在场，不显示虚假百分比。

### 第三幕：证据约束的环境变化（90 秒）

- 环境观察到达，颜色和空间缓慢变化。
- 打开“为何变化”：展示用户原话、固定 code、固定 hex、certainty。
- 强调这不是咨询师的决策，也没有进入回复 prompt。

### 第四幕：主链与旁路（60 秒）

- 切换评审模式架构图。
- 展示调查工作表 → 咨询师 → 异步督察仍是原链。
- 手动关闭或模拟环境 Agent 失败，咨询师仍然正常回复。

### 第五幕：结束与纠正权（60 秒）

- 生成正式六层画布并结束。
- 环境回声稍后异步出现，不阻塞正式结果。
- 点击“不太贴近”，演示用户可以纠正界面，而不是被 AI 定义。

最终对评委表达：

> MoodLens 没有把情感连接理解为更像人的话术，而是理解为一种持续的环境责任：用户说出的话被保存、等待被照料、变化有证据、理解可纠正、AI 的内部协作不会越过用户边界。

---

## 20. 推荐实施优先级

### P0：必须完成

- 真实等待状态机。
- 静态对话核心 + 外围环境场。
- 固定编码颜色的纯渲染器。
- 环境 Agent 旁路、证据校验、失败隔离。
- stale/conversation isolation。
- reduced-motion 和环境关闭。

### P1：强烈建议

- 体验模式/评审模式。
- “为何变化”抽屉。
- 结束环境回声与用户纠正。
- 固定 Harness 环境事件，保证面试现场不受 API 波动影响。

### P2：后续增强

- AI 处理时的本地草稿区。
- 环境历史时间轴。
- 用户自定义环境敏感度。
- 更细的性能自适应。
- 语音模式下将停顿和轮替纳入处理动态，但不直接作为情绪事实。

---

## 21. 最终产品判断

这次改造的成功标准不是“页面变得更漂亮”，而是建立一套一致的产品语言：

- 后端多 Agent 构成 AI 的内部工作环境；
- 前端环境构成人与 AI 共同停留的外部关系空间；
- 环境观察 Agent 是二者之间受约束的转译层；
- 等待时间是关系体验的一部分；
- 用户对任何情绪观察都拥有最终解释权。

因此，建议产品内部统一使用“关系环境”“环境观察”“环境回声”三个概念，避免使用“情绪皮肤”“AI 心情”“情绪识别动画”等表述。
