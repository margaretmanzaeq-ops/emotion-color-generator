# MoodLens 多模态实施策划 v1.0

> 状态：待评审
> 策划日期：2026-08-20
> 用途：指导开发者在现有 MoodLens Agent 管道上新增图片输入和语音交互能力
> 前置文档：`moodlens-ai-agent-prd-v1.md`、`prd-ai-agent-tool-audit.md`
> 核心约束：**不修改现有 Agent 管道的监督、理论编码、证据校验、督查架构**

---

## 0. 执行摘要

MoodLens 当前是一个纯文本的受限工具型 Agent。本策划在不更换核心模型（DeepSeek）和不修改 Agent 循环逻辑的前提下，新增两个模态入口：

- **图片输入**：用户上传图片 → 视觉模型描述 → 文本注入对话 → 咨询师可按需调用 `inspect_image` 工具深入追问。
- **语音交互**：用户语音输入（STT）→ 文本进管道 → 咨询师回复文本 → 语音输出（TTS）→ 流式轮替对话。

核心设计原则：**多模态只动入口和出口，中间管道一行不改。** 图片和语音在前端被翻译成结构化文本后，再喂进现有的 Agent 循环。监督模型、理论编码、证据白名单、回复护栏全部保持原样运行。

---

## 1. 架构原则

### 1.1 转译层在前

图片和语音不直接穿透进核心 Agent。它们在前端或转译层被转换为文本后，才进入现有的 `userMessage: string` 管道。

```
用户语音/图片 → [转译层] → 文本 → 现有 Agent 管道（不变） → 回复文本 → [转译层] → 语音/显示
```

### 1.2 视觉即工具

图片上传后不是固定模板"看图说话"，而是存为引用。咨询师在 Agent 循环中按需调用 `inspect_image` 工具，带一个自然语言问题去问视觉模型（如"截图里对方最后那句话的原话是什么"或"这张画的色调给人什么感觉"）。

这与现有的 `consult_supervisor` 工具完全同模式：工具调用 → 服务端执行 → 结果以 `role: "tool"` 回填 → 模型再决策。

`inspect_image` 的结果受 evidence 白名单约束——视觉模型"看见"的内容不能直接当用户原话，只能作为线索候选。

### 1.3 语音是流式轮替，不是全双工电话

DeepSeek 是文本模型，物理上不可能做到全双工实时对话。语音链路本质是**流式轮替**：

```
麦克风 → VAD 检测说完 → 流式 STT → 文本进核心 → 核心回复 → 按句流式 TTS → 边生成边播
```

这在心理咨询场景下是**安全特性而非缺陷**——AI 不应抢话打断，轮替是自然边界。

---

## 2. 技术栈选型

### 2.1 统一供应商：SiliconFlow

所有多模态能力通过 SiliconFlow 一个 API Key 实现，OpenAI 兼容格式：

| 能力 | 模型 | 端点 | 格式 |
|------|------|------|------|
| 视觉理解 | `Qwen/Qwen2.5-VL-72B-Instruct` | `POST /v1/chat/completions` | OpenAI Vision 格式 |
| 语音转文字 | `FunAudioLLM/SenseVoiceSmall` | `POST /v1/audio/transcriptions` | multipart/form-data |
| 文字转语音 | `FunAudioLLM/CosyVoice2-0.5B` | `POST /v1/audio/speech` | JSON → 二进制音频流 |

**Base URL**：`https://api.siliconflow.cn/v1`

选择 SiliconFlow 的理由：
- 项目已有账号和 API Key
- 三个能力全部 OpenAI 兼容格式，无需额外 SDK
- TTS 支持流式输出（`stream: true`）
- 8 种预置音色可选
- 已有 DeepSeek 模型也在 SiliconFlow 托管，统一管理

### 2.2 前端浏览器原生能力

| 能力 | 技术 | 备注 |
|------|------|------|
| 麦克风采集 | `MediaRecorder API` | 采集 WebM/Opus 音频 |
| 语音识别（P2 降级方案） | `Web Speech API` (SpeechRecognition) | 零成本，但仅 Chrome 支持，非流式 |
| 音频播放 | `AudioContext` + `HTMLAudioElement` | 支持流式 chunk 播放 |
| VAD（语音活动检测） | `@ricky0123/vad-web` 或自研静音段检测 | 判断用户说完 |
| 图片上传 | `FileReader` + `Canvas` 压缩 | 前端压缩到 <1MB |

### 2.3 不选型的东西

- **不选 LiveKit / WebRTC**：P4 阶段如果真需要全双工再考虑，当前流式轮替已够用
- **不选 OpenAI Whisper**：SiliconFlow 的 SenseVoiceSmall 中文识别质量足够，且不用额外注册
- **不换 DeepSeek 为 GPT-4o**：会丢掉整套监督+理论+证据体系

---

## 3. 新增 API 路由规范

### 3.1 `/api/vision` — 视觉理解

**方法**：`POST`

**请求**：`multipart/form-data`

```
file: <图片文件，JPEG/PNG/WebP，<1MB>
question: <自然语言问题，如"截图里对方最后那句话的原话是什么">
```

**处理逻辑**：
1. 接收图片文件，校验格式和大小
2. 将图片转为 base64 data URL
3. 调用 SiliconFlow `POST /v1/chat/completions`，模型 `Qwen/Qwen2.5-VL-72B-Instruct`
4. 请求体：

```json
{
  "model": "Qwen/Qwen2.5-VL-72B-Instruct",
  "messages": [
    {
      "role": "user",
      "content": [
        {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,{BASE64_DATA}"}},
        {"type": "text", "text": "{QUESTION}"}
      ]
    }
  ],
  "temperature": 0.3,
  "max_tokens": 1024,
  "stream": false
}
```

5. 提取 `choices[0].message.content` 作为视觉描述文本

**响应**：

```json
{
  "description": "视觉模型返回的描述文本",
  "imageRef": "img_{timestamp}_{random}",
  "model": "Qwen/Qwen2.5-VL-72B-Instruct"
}
```

**错误处理**：
- 图片格式不支持 → `400 {error: "unsupported_image_format"}`
- 图片过大 → `400 {error: "image_too_large"}`
- SiliconFlow API 错误 → `502 {error: "vision_api_error", detail: "..."}`
- SiliconFlow 配额耗尽 → `429 {error: "quota_exceeded"}`

**Cloudflare Workers 注意**：
- Workers 请求体大小有限制（免费版 100MB），base64 编码会增大 33%
- 图片必须在前端压缩到 <1MB 再上传
- 如果用 R2 存储图片，可以在 Workers 中直接读 R2 对象

### 3.2 `/api/stt` — 语音转文字

**方法**：`POST`

**请求**：`multipart/form-data`

```
file: <音频文件，WebM/WAV/MP3，<50MB，<1小时>
```

**处理逻辑**：
1. 接收音频文件
2. 调用 SiliconFlow `POST /v1/audio/transcriptions`
3. 请求体（multipart）：

```
file: <音频文件>
model: FunAudioLLM/SenseVoiceSmall
```

4. 提取 `text` 字段

**响应**：

```json
{
  "text": "识别出的文字",
  "model": "FunAudioLLM/SenseVoiceSmall"
}
```

**错误处理**：
- 音频格式不支持 → `400 {error: "unsupported_audio_format"}`
- 音频过长 → `400 {error: "audio_too_long"}`
- SiliconFlow API 错误 → `502 {error: "stt_api_error", detail: "..."}`
- 空识别结果 → `422 {error: "empty_transcription"}`

### 3.3 `/api/tts` — 文字转语音

**方法**：`POST`

**请求**：`application/json`

```json
{
  "text": "要转语音的文本",
  "voice": "FunAudioLLM/CosyVoice2-0.5B:anna"
}
```

**处理逻辑**：
1. 调用 SiliconFlow `POST /v1/audio/speech`
2. 请求体：

```json
{
  "model": "FunAudioLLM/CosyVoice2-0.5B",
  "input": "{TEXT}",
  "voice": "{VOICE}",
  "response_format": "mp3",
  "stream": true,
  "speed": 0.95
}
```

3. 将二进制音频流直接透传给前端（Streaming Response）

**响应**：`audio/mpeg` 二进制流

**流式说明**：
- `stream: true` 使 SiliconFlow 边生成边返回音频 chunk
- Workers 路由应使用 `ReadableStream` 将 chunk 透传给前端
- 前端用 `MediaSource Extensions` 或 `AudioContext` 逐 chunk 播放

**预置音色**：

| 音色名 | 描述 | 适合场景 |
|--------|------|----------|
| `anna` | 平稳女声 | 默认咨询师音色 |
| `claire` | 温柔女声 | 情绪低落时切换 |
| `bella` | 热情女声 | 不推荐（心理咨询不宜太热情） |
| `diana` | 开朗女声 | 不推荐 |
| `alex` | 平稳男声 | 备选 |
| `benjamin` | 低沉男声 | 备选 |
| `charles` | 磁性男声 | 备选 |
| `david` | 开朗男声 | 不推荐 |

**建议**：默认 `anna`（平稳女声），用户可在设置中切换。

**错误处理**：
- 文本为空 → `400 {error: "empty_text"}`
- 文本过长（>128000字符）→ `400 {error: "text_too_long"}`
- SiliconFlow API 错误 → `502 {error: "tts_api_error", detail: "..."}`

---

## 4. `inspect_image` 工具定义

这是新增的第 7 个 function tool，给咨询师 Agent 使用。

### 4.1 工具 Schema

```json
{
  "type": "function",
  "function": {
    "name": "inspect_image",
    "description": "当用户上传了图片且你需要了解图片内容时调用。带一个具体的自然语言问题去问视觉模型。不要无目的地'看看这张图'——每次调用必须有一个明确的观察目的。视觉模型的回答只能作为线索候选，不能直接当作用户原话写入证据。",
    "parameters": {
      "type": "object",
      "properties": {
        "imageRef": {
          "type": "string",
          "description": "用户上传图片的引用ID，来自用户消息中的 [image:img_xxx] 标记"
        },
        "question": {
          "type": "string",
          "description": "要问视觉模型的具体问题。例如：'截图里对方最后那句话的原话是什么'、'这张画的色调给人什么感觉'、'图片中有哪些文字内容'"
        }
      },
      "required": ["imageRef", "question"]
    }
  }
}
```

### 4.2 服务端处理逻辑

```
1. 从 imageRef 查找已存储的图片（或 base64 data URL）
2. 调用 /api/vision 逻辑（SiliconFlow Qwen2.5-VL）
3. 返回结果作为 tool message 回填：
   {role: "tool", tool_call_id: xxx, content: JSON.stringify({description: "..."})}
4. 在 trace 中记录：tool: "inspect_image", label: "视觉检查", detail: question
```

### 4.3 证据约束规则

`inspect_image` 返回的视觉描述**不能**：
- 直接写入 `record_emotion_clues` 的 `evidence` 字段（原话白名单）
- 直接作为 `select_theory_codes` 的依据
- 在 `compose_emotion_summary` 中以"用户说"的口径引用

视觉描述**可以**：
- 作为线索候选进入 `pendingTheoryClues`
- 帮助咨询师理解上下文（如用户上传了聊天截图，咨询师可以据此提问）
- 在咨询师回复中以"你提到的那张截图里…"的口径引用，但必须标注为视觉理解而非用户原话

### 4.4 工具循环预算调整

当前 `maxModelRounds` 逻辑：

```typescript
const maxModelRounds = summaryRequested
  ? 6
  : controlNeedsObservation || materialRoute.codingEligible ? 3 : 1;
```

新增 `inspect_image` 后，当用户消息包含 `[image:img_xxx]` 标记时，`maxModelRounds` 至少为 3（给咨询师机会调 inspect_image → 看结果 → 回复）。

修改建议：

```typescript
const hasImage = /\[image:img_\w+\]/.test(input.userMessage);
const maxModelRounds = summaryRequested
  ? 6
  : controlNeedsObservation || materialRoute.codingEligible || hasImage ? 3 : 1;
```

---

## 5. 数据结构变更

### 5.1 ChatMessage 扩展

现有：

```typescript
type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sentAt?: string;
  kind?: "text" | "canvas";
  canvasSnapshot?: EmotionCanvas;
  canvasStatus?: "ready" | "empty";
  speaker?: "consultant" | "safety_supervisor";
};
```

新增字段：

```typescript
type ChatMessage = {
  // ...现有字段
  attachments?: ChatAttachment[];  // 用户消息可能带图片
  audioUrl?: string;               // TTS 生成的音频 URL（assistant 消息）
  inputMode?: "text" | "voice";    // 标记这条消息是打字还是语音输入的
};

type ChatAttachment = {
  id: string;          // img_{timestamp}_{random}
  type: "image";
  thumbnailUrl: string; // 前端压缩后的缩略图 data URL
  originalName: string;
  size: number;
};
```

### 5.2 用户消息文本格式

当用户上传图片并发送文字时，`userMessage` 字符串格式：

```
这是我和他的聊天记录 [image:img_1692523200_abc123]
你帮我看看他最后那句话是什么意思
```

`[image:img_xxx]` 是图片引用标记，咨询师模型能看到它并知道可以调 `inspect_image` 工具。

### 5.3 RuntimeInput 扩展

现有 `conversation-runtime.ts` 中的 `RuntimeInput.userMessage: string` 不变。

新增可选字段：

```typescript
type RuntimeInput = {
  // ...现有字段
  attachments?: ChatAttachment[];  // 传递图片引用
  inputMode?: "text" | "voice";    // 标记输入方式
};
```

在 `requestBody` 中透传：

```json
{
  ...existingFields,
  "attachments": [...],
  "inputMode": "voice"
}
```

---

## 6. 前端 UI 变更

### 6.1 输入区扩展

现有输入区是一个文本框 + 发送按钮。需要新增：

**图片上传按钮**（P1）：
- 位置：输入框左侧
- 图标：图片图标
- 交互：点击 → 文件选择 / 粘贴 / 拖拽
- 前端处理：
  1. `FileReader` 读取文件
  2. `Canvas` 压缩到长边 1024px、JPEG 0.8 质量、<1MB
  3. 生成缩略图 data URL 显示在输入框上方
  4. 用户可删除（点 x）
  5. 发送时在文本末尾附加 `[image:img_xxx]`

**语音输入按钮**（P2）：
- 位置：输入框右侧（替换或并列发送按钮）
- 图标：麦克风图标
- 交互：按住说话（push-to-talk）或点击切换录音模式
- 前端处理：
  1. `MediaRecorder` 采集音频（WebM/Opus）
  2. 录音中显示波形动画 / 计时器
  3. 停止录音 → 发送到 `/api/stt` → 获取文本
  4. 文本填入输入框，用户可编辑后发送
  5. 标记 `inputMode: "voice"`

**语音对话模式切换**（P4）：
- 位置：顶部工具栏或设置
- 交互：切换到"语音对话"模式
- 行为：隐藏文本输入框，显示大麦克风按钮 + 状态指示

### 6.2 消息气泡扩展

**用户消息带图片**：
- 在文字气泡上方显示缩略图
- 点击可放大查看

**AI 回复带音频**（P3+）：
- 在文字气泡下方显示播放按钮
- 点击播放 TTS 音频
- P4 模式下自动播放

### 6.3 设置面板新增

- TTS 开关（默认关）
- TTS 音色选择（默认 anna）
- 语音输入开关（默认关）
- 语音对话模式开关（默认关）

---

## 7. 四阶段实施计划

### P1：图片上传（预计 3-5 天）

**目标**：用户能上传图片，咨询师能看到图片引用并在对话中按需调用 `inspect_image` 工具查看图片内容。

**任务清单**：

| # | 任务 | 负责 | 依赖 |
|---|------|------|------|
| 1.1 | 创建 `/api/vision` 路由（Cloudflare Workers） | 后端 | SiliconFlow API Key |
| 1.2 | 前端图片上传组件（选择/粘贴/拖拽 + Canvas 压缩） | 前端 | 无 |
| 1.3 | ChatMessage 扩展 `attachments` 字段 | 前端 | 无 |
| 1.4 | 用户消息文本格式注入 `[image:img_xxx]` | 前端 | 1.2, 1.3 |
| 1.5 | `inspect_image` 工具 Schema 定义 + 注册到 tools 数组 | 后端 | 无 |
| 1.6 | `inspect_image` 服务端处理逻辑（调 /api/vision） | 后端 | 1.1, 1.5 |
| 1.7 | `maxModelRounds` 预算调整（hasImage 时至少 3） | 后端 | 1.5 |
| 1.8 | 前端消息气泡显示缩略图 | 前端 | 1.3 |
| 1.9 | 图片存储方案（base64 内存 或 Cloudflare R2） | 后端 | 无 |
| 1.10 | 端到端测试：上传截图 → 咨询师调 inspect_image → 回复引用图片内容 | 全栈 | 1.1-1.9 |

**验收标准**：
- 用户上传一张聊天截图 + 输入"帮我看看他什么意思"
- 咨询师在 Agent 循环中调用 `inspect_image`，带问题如"截图里的对话内容是什么"
- 咨询师回复中正确引用了截图内容
- `inspect_image` 结果不出现在 evidence 白名单中
- trace 中记录了 `inspect_image` 调用

### P2：语音输入（预计 2-3 天）

**目标**：用户能按住/点击麦克风说话，语音转文字后填入输入框，用户可编辑后发送。

**任务清单**：

| # | 任务 | 负责 | 依赖 |
|---|------|------|------|
| 2.1 | 创建 `/api/stt` 路由（Cloudflare Workers） | 后端 | SiliconFlow API Key |
| 2.2 | 前端麦克风采集组件（MediaRecorder） | 前端 | 无 |
| 2.3 | 录音 UI（波形动画 / 计时器 / 停止按钮） | 前端 | 2.2 |
| 2.4 | 发送音频到 /api/stt → 获取文本 → 填入输入框 | 前端 | 2.1, 2.2 |
| 2.5 | 标记 `inputMode: "voice"` | 前端 | 2.4 |
| 2.6 | 空识别结果处理（提示"没听清，请再说一次"） | 前端 | 2.4 |
| 2.7 | 端到端测试：语音输入 → 文字出现 → 编辑 → 发送 → 正常对话 | 全栈 | 2.1-2.6 |

**验收标准**：
- 用户按住麦克风说一段话（10-30秒），松开后文字出现在输入框
- 文字准确率 >85%（中文日常口语）
- 用户可以编辑识别结果后发送
- 发送后对话流程与纯文本输入完全一致
- 空识别结果有友好提示

### P3：语音输出 TTS（预计 3-5 天）

**目标**：咨询师回复文本能转为语音播放，用户可在设置中开启。

**任务清单**：

| # | 任务 | 负责 | 依赖 |
|---|------|------|------|
| 3.1 | 创建 `/api/tts` 路由（Cloudflare Workers，流式透传） | 后端 | SiliconFlow API Key |
| 3.2 | 前端音频播放组件（AudioContext / HTMLAudioElement） | 前端 | 无 |
| 3.3 | 回复消息气泡增加播放按钮 | 前端 | 3.2 |
| 3.4 | 设置面板：TTS 开关 + 音色选择 | 前端 | 无 |
| 3.5 | ChatMessage 扩展 `audioUrl` 字段 | 前端 | 无 |
| 3.6 | 按句切分文本（先用句号/问号/感叹号分句） | 后端 | 3.1 |
| 3.7 | 流式 TTS：首句到声即播，后续句排队 | 前端 | 3.1, 3.2, 3.6 |
| 3.8 | 端到端测试：发送消息 → 回复文字 + 语音 → 播放正常 | 全栈 | 3.1-3.7 |

**验收标准**：
- 开启 TTS 后，咨询师回复自动播放语音
- 音质清晰，语速适中（speed: 0.95）
- 长回复按句播放，首句到声 <2s
- 关闭 TTS 后回退纯文本模式
- 播放中可暂停/停止

### P4：流式轮替语音对话（预计 5-8 天）

**目标**：用户切换到"语音对话"模式后，可以像打电话一样与咨询师对话（流式轮替，非全双工）。

**任务清单**：

| # | 任务 | 负责 | 依赖 |
|---|------|------|------|
| 4.1 | VAD 集成（`@ricky0123/vad-web` 或自研静音检测） | 前端 | P2 |
| 4.2 | VAD 参数调优（静音阈值 300-500ms，最小语音时长 500ms） | 前端 | 4.1 |
| 4.3 | 语音对话模式 UI（大麦克风 + 状态指示：听/想/说） | 前端 | 无 |
| 4.4 | 自动流程：VAD 检测说完 → 自动 STT → 自动发送 → 自动 TTS | 前端 | P2, P3, 4.1 |
| 4.5 | 流式 STT（部分结果先回填，减少等待感） | 后端+前端 | 4.4 |
| 4.6 | Barge-in（抢话打断）：用户说话时立即停 TTS 播放 | 前端 | 4.4 |
| 4.7 | 对话状态机：idle → listening → thinking → speaking → listening | 前端 | 4.4 |
| 4.8 | 错误恢复：网络断开 / API 超时 / 空识别 自动回退到 idle | 前端 | 4.4 |
| 4.9 | 端到端测试：语音对话 5 轮以上，体感流畅 | 全栈 | 4.1-4.8 |

**验收标准**：
- 切换到语音对话模式后，UI 变为大麦克风 + 状态指示
- 用户说完一段话后，1s 内状态切换到"思考中"
- 咨询师回复首句到声 <3s（从用户说完到听到声音）
- 用户在 AI 说话时开口 → AI 立即停止，进入"听"状态
- 连续对话 5 轮以上不崩溃
- 网络异常时自动回退到文本模式并提示

---

## 8. 风险与约束

### 8.1 SiliconFlow 配额

**风险**：SiliconFlow 配额可能耗尽（之前 embedding 配额已耗尽过）。

**缓解**：
- 在 `/api/vision`、`/api/stt`、`/api/tts` 中增加配额检查和友好降级
- 视觉理解可降级为"图片已收到，但我暂时无法查看，请用文字描述一下"
- STT 可降级为浏览器原生 Web Speech API
- TTS 可降级为纯文本模式
- 监控 SiliconFlow 用量，设置阈值告警

### 8.2 Cloudflare Workers 限制

**风险**：
- Workers CPU 时间限制（免费版 10ms，付费版 30s）
- Workers 请求体大小限制（100MB）
- Workers 子请求数限制（50/请求）

**缓解**：
- 图片必须前端压缩到 <1MB 再上传
- 长音频 STT 分片发送（每片 <30s）
- TTS 流式透传用 `ReadableStream`，不缓冲完整音频
- 如 Workers 限制不够，迁移到 Cloudflare Pages Functions 或独立后端

### 8.3 延迟

**风险**：语音对话模式延迟过高，影响体验。

**延迟拆解**（乐观估计）：

| 环节 | 耗时 |
|------|------|
| VAD 检测说完 | 300-500ms |
| STT 识别 | 500-1500ms（取决于音频长度） |
| 核心 Agent 回复 | 1000-3000ms（取决于轮次） |
| TTS 首句生成 | 500-1000ms |
| **总延迟** | **2.3-6s** |

**缓解**：
- VAD 静音阈值调短（300ms）
- STT 用流式（部分结果先回填）
- TTS 按句切片，首句到声即播
- 核心 Agent 回复首句先提取，不等完整回复就触发 TTS

### 8.4 隐私

**风险**：用户上传的聊天截图可能包含他人隐私信息。

**缓解**：
- 图片不持久化存储，仅在当前对话内存中持有
- 对话结束后图片引用失效
- 在上传前提示用户"请注意不要上传包含他人敏感信息的图片"
- 在隐私政策中声明图片仅用于当前对话的视觉理解

### 8.5 安全边界

**风险**：语音模式可能被用于绕过安全检测（如用语音说出关键词）。

**缓解**：
- STT 转出的文本与手打文本走完全相同的安全检测管道
- 不因 `inputMode: "voice"` 而放松任何安全约束
- `inspect_image` 结果受 evidence 白名单约束

---

## 9. 环境变量新增

在 Cloudflare Workers 配置中新增：

```
SILICONFLOW_API_KEY=sk-xxx          # SiliconFlow API Key（可能已有）
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1

# 可选：视觉模型覆盖
VISION_MODEL=Qwen/Qwen2.5-VL-72B-Instruct    # 或 Pro/Qwen/Qwen2.5-VL-7B-Instruct（更便宜）

# 可选：STT 模型覆盖
STT_MODEL=FunAudioLLM/SenseVoiceSmall

# 可选：TTS 模型和音色覆盖
TTS_MODEL=FunAudioLLM/CosyVoice2-0.5B
TTS_VOICE=FunAudioLLM/CosyVoice2-0.5B:anna
TTS_SPEED=0.95

# 可选：图片存储（如果用 R2）
R2_BUCKET=moodlens-images
```

---

## 10. 文件结构新增

```
app/api/
├── chat/route.ts           # 现有，新增 inspect_image 工具注册
├── supervision/route.ts    # 不改
├── worksheet/route.ts      # 不改
├── vision/route.ts         # 新增：POST 图片+问题 → 视觉描述
├── stt/route.ts            # 新增：POST 音频 → 文本
└── tts/route.ts            # 新增：POST 文本 → 音频流

lib/
├── vision-tool.ts          # 新增：inspect_image 工具的 Schema + 处理逻辑
├── conversation-runtime.ts # 现有，RuntimeInput 扩展 attachments/inputMode
└── ...                     # 其他 lib 文件不改

components/                  # 新建目录（如果还没有）
├── ImageUpload.tsx          # 图片上传组件
├── VoiceInput.tsx          # 语音输入组件（P2）
├── VoicePlayer.tsx          # TTS 播放组件（P3）
└── VoiceConversation.tsx    # 语音对话模式组件（P4）
```

---

## 11. 分工建议

### 角色与职责

| 角色 | 人数 | 职责 |
|------|------|------|
| 产品负责人 | 1（用户本人） | 需求决策、验收标准、prompt 调优、理论边界 |
| 后端开发 | 1 | API 路由、工具逻辑、Workers 部署 |
| 前端开发 | 1 | UI 组件、状态管理、音频流处理 |
| 测试 | 兼职 | 端到端测试、延迟测量 |

### 里程碑

| 里程碑 | 内容 | 交付物 |
|--------|------|--------|
| M1（P1完成） | 图片上传 + inspect_image | 可演示：上传截图 → 咨询师引用图片内容回复 |
| M2（P2完成） | 语音输入 | 可演示：按住说话 → 文字出现 → 正常对话 |
| M3（P3完成） | 语音输出 | 可演示：咨询师回复有语音播放 |
| M4（P4完成） | 流式轮替 | 可演示：语音对话 5 轮以上 |

**建议执行顺序**：P1 → P2 → P3 → P4，每个阶段完成后演示验收再进入下一阶段。

---

## 12. 不做的事情

明确排除以下内容，避免范围蔓延：

- **不做全双工实时语音**：不引入 LiveKit / WebRTC，不换 GPT-4o realtime API
- **不做视频输入**：不支持视频帧分析
- **不做跨对话图片记忆**：图片仅在当前对话有效
- **不做 OCR 独立模块**：OCR 由视觉模型一体完成（Qwen2.5-VL 自带 OCR 能力）
- **不做声纹克隆**：不上传用户语音样本做声音克隆，只用预置音色
- **不做多语言语音**：STT 以中文为主，不优先支持其他语种
- **不修改督查系统**：督查 Agent 不新增视觉审查能力（保持纯文本审查）
- **不修改理论本体**：173 项情绪本体不新增图片相关编码

---

## 附录 A：SiliconFlow API 调用示例

### 视觉理解（curl）

```bash
curl -X POST https://api.siliconflow.cn/v1/chat/completions \
  -H "Authorization: Bearer $SILICONFLOW_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "Qwen/Qwen2.5-VL-72B-Instruct",
    "messages": [
      {
        "role": "user",
        "content": [
          {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,{BASE64}"}},
          {"type": "text", "text": "截图里对方最后那句话的原话是什么"}
        ]
      }
    ],
    "temperature": 0.3,
    "max_tokens": 1024,
    "stream": false
  }'
```

### 语音转文字（curl）

```bash
curl -X POST https://api.siliconflow.cn/v1/audio/transcriptions \
  -H "Authorization: Bearer $SILICONFLOW_API_KEY" \
  -F "file=@audio.webm" \
  -F "model=FunAudioLLM/SenseVoiceSmall"
```

响应：

```json
{"text": "识别出的文字内容"}
```

### 文字转语音（curl）

```bash
curl -X POST https://api.siliconflow.cn/v1/audio/speech \
  -H "Authorization: Bearer $SILICONFLOW_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "FunAudioLLM/CosyVoice2-0.5B",
    "input": "你好，我在这里陪你。",
    "voice": "FunAudioLLM/CosyVoice2-0.5B:anna",
    "response_format": "mp3",
    "stream": true,
    "speed": 0.95
  }' \
  -o output.mp3
```

---

## 附录 B：inspect_image 工具调用流程时序

```
用户消息: "帮我看看这个截图 [image:img_123]"
    |
    v
轮前代码: 检测到 [image:img_123] -> hasImage=true -> maxModelRounds=3
    |
    v
Agent 循环 Round 0:
    咨询师模型 -> tool_call: inspect_image(imageRef="img_123", question="截图中的对话内容是什么")
    |
    v
服务端执行 inspect_image:
    查找 img_123 -> 调用 SiliconFlow Qwen2.5-VL -> 返回描述文本
    |
    v
tool 结果回填: {role: "tool", content: "{description: '截图显示一段微信对话，对方最后说：那随便你吧'}"}
    |
    v
Agent 循环 Round 1:
    咨询师模型 -> tool_call: record_emotion_clues（正常提取线索）
    |
    v
Agent 循环 Round 2:
    咨询师模型 -> 纯文本回复: "我看到了你发的截图。对方说'那随便你吧'，这句话听起来有些..."
    |
    v
轮后代码: 硬约束校验 -> 证据校验 -> 回复护栏 -> 返回前端
```

---

> 本策划文档基于 MoodLens 截至 2026-08-20 的代码现状编写。实施过程中如发现与实际代码不符，以代码为准并更新本文档。
