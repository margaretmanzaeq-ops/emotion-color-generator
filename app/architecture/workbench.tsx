"use client";

import { useEffect, useMemo, useState } from "react";
import { listDebugTurnRecords } from "@/lib/debug-log-client";

type ArchitectureView = "roles" | "system" | "loop" | "stack" | "refinement";
type Health = "stable" | "attention" | "risk";

type ArchitectureNode = {
  id: string;
  index: string;
  lane: "体验层" | "编排层" | "模型层" | "知识层" | "基础设施";
  title: string;
  subtitle: string;
  health: Health;
  responsibility: string;
  input: string[];
  output: string[];
  technologies: string[];
  code: string[];
  upstream: string[];
  downstream: string[];
  risks: string[];
  refinements: string[];
};

type RuntimeMetrics = {
  consultantCalls: number;
  consultantLatencyMs: number;
  consultantFailures: number;
  consultantTokens: number;
  consultantModelCalls: number;
  supervisorCalls: number;
  supervisorLatencyMs: number;
  supervisorFailures: number;
  supervisorEnabled: boolean;
  everyNTurns: number;
  routeCounts: Record<string, number>;
  safetyFlags: number;
};

const healthLabels: Record<Health, string> = {
  stable: "稳定",
  attention: "需观察",
  risk: "优先精修",
};

const nodes: ArchitectureNode[] = [
  {
    id: "charter",
    index: "02A",
    lane: "编排层",
    title: "目标与价值宪章",
    subtitle: "自我理解、主体性与非讨好边界",
    health: "stable",
    responsibility: "固定产品目标和关系伦理：确认体验但不站队，不替用户决策，不客体化用户或他者，并让安全优先于普通探索。",
    input: ["产品目标", "安全边界", "表达基线"],
    output: ["CharterPrompt", "ConsultantStyleProfile"],
    technologies: ["不可覆盖策略", "四人格锁定快照", "稳定轮次节奏"],
    code: ["lib/agent-charter.ts", "lib/consultant-style.ts"],
    upstream: ["client"],
    downstream: ["api", "supervisor", "response"],
    risks: ["价值边界需要持续人工评估"],
    refinements: ["建立价值冲突案例集", "审查语言是否把确认误写成赞同"],
  },
  {
    id: "router",
    index: "02B",
    lane: "编排层",
    title: "材料分流器",
    subtitle: "情绪、关系、事务与产品内容分开",
    health: "stable",
    responsibility: "在咨询师调用前判断材料是否有情绪编码资格；产品反馈、系统错误和普通事务默认不写入画布。用户提出虚构扮演要求时仍留在普通咨询师边界内，不切换产品模式。",
    input: ["最新用户消息", "安全预检"],
    output: ["TurnMaterialRoute", "codingEligible", "routeDiagnostics"],
    technologies: ["确定性预检", "证据门槛"],
    code: ["lib/material-routing.ts", "app/api/chat/route.ts"],
    upstream: ["intent", "safety"],
    downstream: ["observer", "response", "debug-log"],
    risks: ["隐喻表达需要模型进一步判断"],
    refinements: ["补充多入口路由盲评", "统计误分流和拒绝编码率"],
  },
  {
    id: "safety",
    index: "02C",
    lane: "编排层",
    title: "同步安全状态机",
    subtitle: "即时风险先于编码和后台督查",
    health: "risk",
    responsibility: "按 none、monitor、elevated、imminent 分级；即时危险在当前轮暂停普通编码并询问现实安全，不等待异步督查。",
    input: ["最新用户消息", "历史安全检查点", "地区信息"],
    output: ["SafetyState", "安全询问", "专业评估提示"],
    technologies: ["确定性信号预检", "危机资源路由"],
    code: ["lib/safety-state.ts", "app/api/chat/route.ts"],
    upstream: ["client"],
    downstream: ["router", "api", "supervisor", "debug-log"],
    risks: ["关键词不能替代人工危机处置", "地区资源需要核验"],
    refinements: ["按地区维护官方资源", "建立误报与漏报评测集"],
  },
  {
    id: "relationship",
    index: "02D",
    lane: "编排层",
    title: "关系过程状态",
    subtitle: "可撤回假设与 responsePull",
    health: "attention",
    responsibility: "记录移情样互动、投射压力、客体化风险及咨询师可能被拉向讨好、营救、争辩或退缩的互动压力；不把它伪装成 AI 的真实情绪。",
    input: ["用户原话证据", "咨询师回复", "督察检查"],
    output: ["RelationalProcessState", "可撤回审计观察"],
    technologies: ["可撤回假设", "轮次过期"],
    code: ["lib/relationship-process.ts", "lib/supervision.ts"],
    upstream: ["supervisor", "api"],
    downstream: ["api", "response", "debug-log"],
    risks: ["关系解释容易过度推断", "不可直接使用专业标签"],
    refinements: ["增加关系过程反例", "人工盲评试探性表达"],
  },
  {
    id: "client",
    index: "01",
    lane: "体验层",
    title: "对话客户端",
    subtitle: "稳定对话核心与关系环境场",
    health: "attention",
    responsibility: "保持消息、输入和六层画布稳定，在外围渲染经过本地色册校验的关系环境；真实等待阶段与氛围变化彼此独立。",
    input: ["用户消息", "锁定人格", "本地会话快照"],
    output: ["RuntimeInput", "画布修正", "交流偏好", "AtmosphereObservationPacket"],
    technologies: ["React 19", "Next.js App Router", "CSS variables", "localStorage v12"],
    code: ["app/page.tsx", "app/components/environment/", "lib/atmosphere-ui.ts", "app/globals.css"],
    upstream: ["storage"],
    downstream: ["runtime", "atmosphere"],
    risks: ["页面组件体积较大", "状态与视图耦合", "未来新增聊天页可能绕过统一运行时"],
    refinements: ["拆分会话 Hook 与画布组件", "建立聊天页运行时接入测试", "补充超时与重试状态"],
  },
  {
    id: "atmosphere",
    index: "01B",
    lane: "模型层",
    title: "独立氛围观察旁路",
    subtitle: "只读观察，不进入咨询师协作链",
    health: "stable",
    responsibility: "读取当前人机对话、已更新工作表、正式画布和最近氛围事件，输出有原话证据边界的氛围事件；失败、超时或弃权时不阻塞主链。",
    input: ["当前用户原话", "对话窗口", "工作表快照", "最近 12 条氛围事件"],
    output: ["AtmosphereEvent | null", "degraded", "latency diagnostics"],
    technologies: ["独立 OpenAI-compatible gateway", "7s 前端超时", "本地编码白名单", "fire-and-forget"],
    code: ["app/api/atmosphere-observation/route.ts", "lib/atmosphere-observer-core.ts", "lib/atmosphere-ui.ts"],
    upstream: ["client", "worksheet"],
    downstream: ["client"],
    risks: ["模型可能拒绝判断或返回非法编码", "并发请求需要严格线程隔离"],
    refinements: ["持续评测证据归因", "记录降级率和误映射率", "保持与主咨询链的部署隔离"],
  },
  {
    id: "api",
    index: "02",
    lane: "编排层",
    title: "咨询师 API",
    subtitle: "唯一面向用户的自主对话与画布交接入口",
    health: "risk",
    responsibility: "接收单对话上下文、锁定人格和内化的六层技能包，自主组织自然表达、推进、停止和画布交接；只接收仍有效的督察反思或白名单边界。",
    input: ["ContextPacket", "ConsultantSkillBundle", "ConsultantStyleSnapshot", "有效 SupervisorDecision"],
    output: ["replyMessages", "speaker", "风格诊断", "新状态与工具轨迹"],
    technologies: ["Next.js Route Handler", "Cloudflare Workers", "Fetch API"],
    code: ["app/api/chat/route.ts"],
    upstream: ["runtime"],
    downstream: ["context", "intent", "response", "summary", "llm"],
    risks: ["单文件承担较多咨询师内部职责", "公开部署缺少认证与限流", "多次工具调用会增加延迟"],
    refinements: ["拆出自治契约与画布交接服务", "增加调用配额与访问控制", "把技能包版本加入请求追踪"],
  },
  {
    id: "context",
    index: "03",
    lane: "编排层",
    title: "单对话上下文管理器",
    subtitle: "线程隔离、窗口压缩、证据索引与预算",
    health: "attention",
    responsibility: "以 conversationId 隔离每个对话，保留最近原文并压缩较早片段；同时保存锁定人格和版本化督察检查点，新对话不会读取其他线程。",
    input: ["conversationId", "turnId", "当前线程消息", "是否需要完整历史审计"],
    output: ["ContextPacket", "recentMessages", "archivedUserEvidence", "semanticThread", "contextVersion"],
    technologies: ["TypeScript", "thread/checkpoint 模式", "SupervisionCheckpointStore", "localStorage v12"],
    code: ["lib/conversation-context.ts", "app/page.tsx", "app/api/chat/route.ts"],
    upstream: ["runtime", "storage"],
    downstream: ["api", "supervisor", "state", "summary"],
    risks: ["较早片段仍是提取式索引", "当前预算基于字符而非模型 tokenizer", "检查点仍保存在当前设备"],
    refinements: ["建立语义线程保真度评测", "加入 token 级预算器", "为话题切换增加可视化审计"],
  },
  {
    id: "intent",
    index: "04",
    lane: "编排层",
    title: "意图与边界路由",
    subtitle: "区分继续、跳题、暂停、整理与结束",
    health: "stable",
    responsibility: "先用确定性规则识别高价值控制意图，避免把暂停或拒绝错误交给模型决定。",
    input: ["最新用户消息", "sessionCommand"],
    output: ["ConversationIntent", "边界范围", "是否进入确定性分支"],
    technologies: ["TypeScript 规则", "有限状态分支"],
    code: ["app/api/chat/route.ts", "lib/conversation-agenda.ts"],
    upstream: ["context"],
    downstream: ["state", "observer", "agenda"],
    risks: ["纯关键词规则可能误解语境", "简短回答需要结合上一轮行为"],
    refinements: ["记录 lastAssistantAct", "为每种确认对象建立显式 ID", "增加否定与部分同意测试"],
  },
  {
    id: "observer",
    index: "05",
    lane: "模型层",
    title: "咨询师证据观察器",
    subtitle: "服务编码的证据、过程信号与暂时假设",
    health: "attention",
    responsibility: "仅在结束整理路径中作为证据审计器使用；普通对话不启动独立观察调用，咨询师直接运用内化理论形成暂时理解。",
    input: ["系统协议", "ContextPacket", "当前画布"],
    output: ["TurnObservation", "待检索线索", "编码修订建议"],
    technologies: ["OpenAI-compatible tool calling", "JSON Schema", "证据过滤器", "材料路由"],
    code: ["app/api/chat/route.ts", "lib/dialogue-policy.ts"],
    upstream: ["intent", "context", "llm"],
    downstream: ["retrieval", "state"],
    risks: ["复杂轮次仍需要模型审计，存在延迟", "模型可能重复抽取旧线索"],
    refinements: ["区分新证据与历史证据", "对无新事实的控制消息跳过审计", "记录观察结果版本"],
  },
  {
    id: "retrieval",
    index: "06",
    lane: "知识层",
    title: "理论候选检索",
    subtitle: "在同层本体中缩小候选范围",
    health: "stable",
    responsibility: "按信息域、观察文本和搜索词召回多个本体候选，不把召回排名直接当结论。",
    input: ["layer", "observation", "searchTerms"],
    output: ["TheoryCandidate[]", "definition", "boundary", "layerRule"],
    technologies: ["本地 JSON 本体", "确定性检索", "173 项白名单"],
    code: ["lib/emotion-canvas.ts", "app/emotion-ontology.json"],
    upstream: ["observer", "knowledge"],
    downstream: ["selector"],
    risks: ["词面检索对隐喻表达敏感", "候选解释可能过长"],
    refinements: ["建立检索召回评测集", "记录候选命中与弃权原因", "按用户语言增加同义词层"],
  },
  {
    id: "selector",
    index: "07",
    lane: "模型层",
    title: "理论编码选择器",
    subtitle: "选择、替换、移除或暂缓",
    health: "stable",
    responsibility: "对照候选定义和边界，只允许写入已召回的代码；证据不足时提出区分性问题。",
    input: ["候选编码", "用户证据", "当前画布"],
    output: ["CanvasChange", "abstention", "clarificationQuestion"],
    technologies: ["OpenAI-compatible tool calling", "白名单校验", "有限尝试次数"],
    code: ["app/api/chat/route.ts:2506"],
    upstream: ["retrieval", "llm"],
    downstream: ["state", "canvas"],
    risks: ["同一轮可能产生多次模型调用", "置信度仍由模型自报"],
    refinements: ["按层统计弃权率", "增加候选边界对比测试", "把高风险层设为用户确认后写入"],
  },
  {
    id: "state",
    index: "08",
    lane: "编排层",
    title: "编码状态机",
    subtitle: "维护阶段、假设、覆盖度与收敛",
    health: "attention",
    responsibility: "维护会话暂停、结束、错误和画布交接等生命周期状态；六层覆盖不再是普通对话的顶层流程状态。",
    input: ["ConversationIntent", "用户边界", "画布交接结果", "contextVersion"],
    output: ["ConversationLifecycle", "CanvasHandoff", "RecoverableError"],
    technologies: ["TypeScript", "确定性生命周期规则"],
    code: ["lib/emotion-canvas.ts", "app/api/chat/route.ts"],
    upstream: ["intent", "response", "summary"],
    downstream: ["response", "summary"],
    risks: ["检查点目前仍由客户端设备保存", "跨很长对话的禁复述列表有长度上限", "命题提取仍依赖最终回复中的陈述句"],
    refinements: ["加入状态迁移日志", "将检查点适配到可选服务端存储", "为命题增加可视化审计时间线"],
  },
  {
    id: "agenda",
    index: "09",
    lane: "编排层",
    title: "话题入口队列与主动权",
    subtitle: "候选排序、局部停止、暂存恢复与下一轮方向",
    health: "stable",
    responsibility: "保留为可选的轻量话题记录，不再自动排序、切换或关闭咨询师当前入口；方向由咨询师在技能边界内自主决定。",
    input: ["ConversationState", "semanticThread", "ConversationIntent", "turnId"],
    output: ["TopicEntry[]", "activeEntryId", "AgendaDecision", "TopicClosure", "initiative"],
    technologies: ["TypeScript", "会话内临时笔记", "幂等 turnId"],
    code: ["lib/conversation-agenda.ts", "lib/emotion-canvas.ts", "app/api/chat/route.ts"],
    upstream: ["supervisor", "context"],
    downstream: ["supervisor", "api"],
    risks: ["入口优先级仍需更多真实对话校准", "连续两轮低增量阈值需要长期评测", "当前最多保留 12 个入口"],
    refinements: ["压缩为临时话题笔记", "记录咨询师主动切换理由", "以用户负担评估停止判断"],
  },
  {
    id: "planner",
    index: "10",
    lane: "编排层",
    title: "咨询师言语行为工具箱",
    subtitle: "一个主要意图，可组合多种自然行为",
    health: "attention",
    responsibility: "将反映、澄清、区分、暂时理解、挑战、低负担陪伴和整理作为咨询师可自主选择的表达能力，不指定每轮主要动作。",
    input: ["ConsultantSkillBundle", "当前上下文", "用户边界"],
    output: ["可自主组合的表达空间", "画布交接建议"],
    technologies: ["技能包", "咨询师自主选择", "边界契约"],
    code: ["lib/dialogue-policy.ts", "app/dialogue-knowledge.json"],
    upstream: ["api"],
    downstream: ["response"],
    risks: ["议程正确不等于自然表达一定正确", "targetDirection 可能过于抽象", "动作成功指标仍需真实对话校准"],
    refinements: ["为 advance 与 suggest 建立成功指标", "校验目标方向是否真的区别于原焦点", "扩充主动推进口语评测"],
  },
  {
    id: "response",
    index: "11",
    lane: "模型层",
    title: "自主咨询师与硬护栏",
    subtitle: "自然表达，只拦截证据、边界与协议风险",
    health: "attention",
    responsibility: "咨询师自主组织一至三个连贯短段落；只在安全、职能、证据和权限边界上接受确定性校验，普通质量问题交给后台审计。",
    input: ["ConsultantSkillBundle", "ContextPacket", "模型自由文本"],
    output: ["自然短气泡", "边界诊断", "咨询师回复", "CanvasHandoff"],
    technologies: ["hy3", "内化理论提示", "边界校验"],
    code: ["lib/consultant-skill.ts", "app/api/chat/route.ts"],
    upstream: ["api", "llm"],
    downstream: ["runtime"],
    risks: ["模型自由表达仍可能笼统", "自由表达可能暴露系统措辞"],
    refinements: ["建立自然度与推进性盲评", "扩充领域越界评测", "为未来风格选择器保留输入契约"],
  },
  {
    id: "summary",
    index: "12",
    lane: "模型层",
    title: "结构化总结器",
    subtitle: "生成受证据约束的阶段或最终描述",
    health: "stable",
    responsibility: "逐句提交情景、体验、意义、需要、回应和边界，并由服务端核验证据、关系与编码域；失败时从核心模式、入口证据、画布和已确认命题恢复，不读取最后一个短确认作为主题。",
    input: ["完整对话", "当前画布", "summary protocol v3"],
    output: ["NarrativeUnit[]", "EmotionSummary", "安全降级描述"],
    technologies: ["结构化工具调用", "逐句证据校验", "画布交接后最多两次尝试"],
    code: ["app/api/chat/route.ts:1084", "app/api/chat/route.ts:1453"],
    upstream: ["api", "llm"],
    downstream: ["client"],
    risks: ["协议复杂，提示词和校验仍有成本", "结构化 fallback 仍需人工盲评"],
    refinements: ["建立总结评分量表", "跟踪降级率", "抽离独立 summary service"],
  },
  {
    id: "knowledge",
    index: "13",
    lane: "知识层",
    title: "专业知识治理",
    subtitle: "来源卡片、案例评估与发布门槛",
    health: "attention",
    responsibility: "把专业材料转成可追溯规则和三路案例，并通过审核状态控制是否进入运行时。",
    input: ["论文与手册", "来源元数据", "案例变体"],
    output: ["dialogue-knowledge.json", "审核报告", "运行时规则"],
    technologies: ["JSON Schema", "Node.js 编译脚本", "审核状态机"],
    code: ["knowledge/dialogue", "scripts/compile-dialogue-knowledge.mjs"],
    upstream: [],
    downstream: ["observer", "retrieval", "planner"],
    risks: ["当前 83 张卡片仍未发布为运行时规则", "来源核验与产品验证状态容易混淆"],
    refinements: ["明确 source_verified 与 approved 差异", "按来源分批盲评", "发布前记录版本与回滚点"],
  },
  {
    id: "llm",
    index: "14",
    lane: "基础设施",
    title: "双模型服务配置",
    subtitle: "咨询师与督查各自独立、兼容同一供应商协议",
    health: "attention",
    responsibility: "分别为咨询师与督查读取独立 API_KEY、BASE_URL、MODEL；普通非情绪轮最多一次，情绪轮最多两次，总结最多三次，并逐阶段记录 token。",
    input: ["system prompt", "messages", "tools", "tool_choice"],
    output: ["assistant message", "tool_calls", "token usage"],
    technologies: ["CONSULTANT_*", "SUPERVISOR_*", "OpenAI-compatible Chat Completions", "45 秒超时"],
    code: ["app/api/chat/route.ts", "app/api/supervision/route.ts", ".env.example"],
    upstream: ["api", "supervisor"],
    downstream: ["observer", "selector", "response", "summary", "supervisor"],
    risks: ["复杂编码轮仍可能多次调用", "供应商波动", "对话内容会发送至外部 API"],
    refinements: ["按真实日志继续压缩观察器提示", "设置模型降级策略", "增加供应商级错误监控"],
  },
  {
    id: "storage",
    index: "15",
    lane: "基础设施",
    title: "v11 线程检查点与部署",
    subtitle: "组合状态、设备内按对话保存，Cloudflare Worker 提供服务",
    health: "attention",
    responsibility: "按 conversationId 将消息、画布、状态、偏好和上下文检查点保存在当前浏览器；不同对话严格隔离。",
    input: ["ConversationThread", "ContextCheckpoint", "SupervisionCheckpoint", "环境变量", "静态资源"],
    output: ["按线程恢复的工作区", "Worker 响应", "本地构建产物"],
    technologies: ["localStorage v11", "旧工作区隔离迁移", "vinext", "Vite 8", "Cloudflare Workers"],
    code: ["app/page.tsx", "vite.config.ts", "worker/index.ts"],
    upstream: ["client", "state", "canvas"],
    downstream: ["client", "context", "supervisor"],
    risks: ["换设备无法恢复", "清理浏览器会丢失检查点", "部署接口需要认证与限流"],
    refinements: ["提供单线程导出与恢复", "增加数据保留说明", "上线前启用访问控制"],
  },
  {
    id: "canvas",
    index: "16",
    lane: "体验层",
    title: "六层颜色画布",
    subtitle: "可检查、可修改的暂时理解",
    health: "stable",
    responsibility: "展示整体状态、身体信号、情绪、意义、需要与行动，并保留每次变化的用户证据。",
    input: ["CanvasChange", "本体颜色", "用户手动修正"],
    output: ["EmotionCanvas", "更新历史", "结构化导出"],
    technologies: ["React", "本地 JSON 色表", "白名单编码"],
    code: ["app/page.tsx", "app/color-codebook.json", "lib/emotion-canvas.ts"],
    upstream: ["selector"],
    downstream: ["client", "api", "summary"],
    risks: ["编码专业含义对普通用户可能过重", "颜色可能被误读为强度或诊断"],
    refinements: ["把证据放在标签之前", "增加非诊断边界提示", "验证颜色在无障碍模式下的区分度"],
  },
  {
    id: "runtime",
    index: "17",
    lane: "编排层",
    title: "统一对话运行时",
    subtitle: "跨页面调用、日志与异步督查",
    health: "stable",
    responsibility: "作为聊天页面唯一调用入口，先登记调试轮次，再调用自主咨询师；回复后按风险事件或每三轮审阅，并只把未迟到的一次性 directive 交给紧接下一轮。",
    input: ["页面路径", "conversationId", "ContextPacket", "锁定人格", "有效检查点"],
    output: ["咨询师响应", "后台督察任务", "ready/stale 检查点", "DebugTurnRecord"],
    technologies: ["TypeScript", "Fetch API", "幂等 turnId", "版本化一次性 directive"],
    code: ["lib/conversation-runtime.ts"],
    upstream: ["client"],
    downstream: ["api", "supervisor", "debug-log"],
    risks: ["未来聊天页面必须统一接入运行时", "页面关闭可能中断尚未完成的后台督查"],
    refinements: ["建立运行时接入规范", "增加页面关闭前的后台任务状态提示"],
  },
  {
    id: "worksheet",
    index: "17A",
    lane: "模型层",
    title: "调查工作表电脑 Agent",
    subtitle: "每轮更新、双轮供咨询师读取",
    health: "stable",
    responsibility: "独立保存用户原话、六层证据锚点及其向另外五层的联系状态；只输出结构化工作表，不生成咨询建议或用户话术。",
    input: ["当前用户原话", "上一版 InvestigationWorksheet", "共享六层理论快照", "当前画布"],
    output: ["证据事件", "径向跨层联系", "手册候选", "正式编码镜像"],
    technologies: ["独立 Route Handler", "默认可共用 SUPERVISOR_*；本地文件可单独配置", "radial_evidence_graph", "localStorage v11"],
    code: ["app/api/worksheet/route.ts", "lib/investigation-worksheet.ts", "lib/emotion-theory.ts"],
    upstream: ["client", "context"],
    downstream: ["api", "summary", "storage"],
    risks: ["模型分类失败时只能保存原话", "长对话工作表需要持续控制体积"],
    refinements: ["评测跨层证据召回率", "建立候选编码准确率与弃权率指标"],
  },
  {
    id: "supervisor",
    index: "18",
    lane: "模型层",
    title: "后台督查 API",
    subtitle: "独立调用、边界审核与质量审计",
    health: "stable",
    responsibility: "承担同轮边界请示、事后反思和最高预警接管；普通建议保持 advisory，只有白名单约束能绑定紧接下一轮，不得改写编码、议程或人格。",
    input: ["边界含混请求", "未审成功轮次", "上一检查点", "ContextPacket", "风险事件"],
    output: ["SupervisorDecision", "SupervisionCheckpoint", "安全接管状态"],
    technologies: ["独立模型配置", "结构化工具调用", "每三轮加风险事件", "确定性安全降级"],
    code: ["app/api/supervision/route.ts", "lib/supervision.ts"],
    upstream: ["runtime", "context"],
    downstream: ["runtime", "debug-log"],
    risks: ["模型审阅仍可能误判", "检查点只在当前浏览器保存"],
    refinements: ["建立督查准确率评测集", "记录软建议被采用与忽略的原因"],
  },
  {
    id: "debug-log",
    index: "19",
    lane: "基础设施",
    title: "统一调试日志",
    subtitle: "IndexedDB 轮次账本与管理台",
    health: "stable",
    responsibility: "记录各页面完整轮次、调用、状态和错误，提供本机检索、还原、导出与保留策略，且不进入模型上下文。",
    input: ["咨询师与督查生命周期", "状态前后快照", "工具轨迹", "pagePath"],
    output: ["DebugTurnRecord", "/debug 管理台", "JSON/JSONL 导出"],
    technologies: ["IndexedDB", "90 天保留", "最多 5000 轮"],
    code: ["lib/debug-log-client.ts", "app/debug/debug-workbench.tsx"],
    upstream: ["runtime"],
    downstream: [],
    risks: ["站点数据清理会删除日志", "完整谈话日志包含敏感信息"],
    refinements: ["增加可选脱敏导出", "建立日志模式的兼容迁移测试"],
  },
];

const stack = [
  ["界面", "React 19 + Next.js 16", "对话、画布、架构工具台", "运行中"],
  ["语言", "TypeScript 5.9", "前后端类型与状态模型", "运行中"],
  ["模型", "自主咨询师 + 风险分层督察", "同轮边界请示、事后反思、最高预警接管", "运行中"],
  ["部署", "Cloudflare Workers + vinext", "服务端 API 与静态页面", "运行中"],
  ["知识", "JSON 本体 + Node 编译脚本", "173 项编码与专业规则治理", "运行中"],
  ["上下文", "Conversation Context Manager", "对话隔离、窗口压缩、证据索引和语义线程", "运行中"],
  ["整理服务", "Evidence + Canvas Toolchain", "只在整理、结束或主动交接时审计编码", "运行中"],
  ["持久化", "localStorage v11 + IndexedDB", "线程工作区、督察检查点与调试日志", "运行中"],
  ["督察频率", "每三轮 + 风险事件", "纠正、拒绝、低投入、边界、收束和质量告警即时审阅", "运行中"],
  ["云端状态", "D1 / Queue", "后续可替换本地仓储的演进方向", "未实现"],
  ["质量", "Node Test + ESLint", "回归测试、构建与静态检查", "由 npm test 实时核验"],
];

const refinementItems = nodes.flatMap((node) =>
  node.refinements.map((text, index) => ({
    id: `${node.id}-${index}`,
    nodeId: node.id,
    node: node.title,
    text,
    priority: node.health === "risk" ? "P0" : node.health === "attention" ? "P1" : "P2",
  })),
);

const viewLabels: Array<[ArchitectureView, string]> = [
  ["roles", "角色视图"],
  ["system", "系统全景"],
  ["loop", "循环修复"],
  ["stack", "技术栈"],
  ["refinement", "精修清单"],
];

const storageKey = "moodlens-architecture-refinements-v1";

export default function ArchitectureWorkbench() {
  const [view, setView] = useState<ArchitectureView>("roles");
  const [activeId, setActiveId] = useState("runtime");
  const [completed, setCompleted] = useState<string[]>([]);
  const [copyState, setCopyState] = useState("复制精修简报");
  const [runtimeMetrics, setRuntimeMetrics] = useState<RuntimeMetrics>({
    consultantCalls: 0,
    consultantLatencyMs: 0,
    consultantFailures: 0,
    consultantTokens: 0,
    consultantModelCalls: 0,
    supervisorCalls: 0,
    supervisorLatencyMs: 0,
    supervisorFailures: 0,
    supervisorEnabled: true,
    everyNTurns: 3,
    routeCounts: {},
    safetyFlags: 0,
  });

  const activeNode = useMemo(
    () => nodes.find((node) => node.id === activeId) ?? nodes[0],
    [activeId],
  );

  useEffect(() => {
    const saved = window.localStorage.getItem(storageKey);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((item): item is string => typeof item === "string");
        queueMicrotask(() => setCompleted(valid));
      }
    } catch {
      window.localStorage.removeItem(storageKey);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      listDebugTurnRecords().catch(() => []),
      fetch("/api/supervision", { cache: "no-store" })
        .then((response) => response.json())
        .catch(() => ({ schedule: { enabled: true, everyNTurns: 3 } })),
    ]).then(([records, status]) => {
      if (cancelled) return;
      const consultantCalls = records.filter((record) => record.consultant.status !== "pending");
      const supervisorCalls = records.filter((record) => record.supervision.scheduled && record.supervision.status !== "skipped");
      const average = (values: Array<number | undefined>) => {
        const valid = values.filter((value): value is number => typeof value === "number");
        return valid.length ? Math.round(valid.reduce((total, value) => total + value, 0) / valid.length) : 0;
      };
      const schedule = status && typeof status === "object" && "schedule" in status
        ? status.schedule as { enabled?: unknown; everyNTurns?: unknown }
        : {};
      setRuntimeMetrics({
        consultantCalls: consultantCalls.length,
        consultantLatencyMs: average(consultantCalls.map((record) => record.consultant.latencyMs)),
        consultantFailures: consultantCalls.filter((record) => record.consultant.status === "failed").length,
        consultantTokens: average(consultantCalls.map((record) => record.consultant.usage?.totalTokens)),
        consultantModelCalls: average(consultantCalls.map((record) => {
          const calls = record.consultant.diagnostics?.modelCalls;
          return Array.isArray(calls) ? calls.length : undefined;
        })),
        supervisorCalls: supervisorCalls.length,
        supervisorLatencyMs: average(supervisorCalls.map((record) => record.supervision.latencyMs)),
        supervisorFailures: supervisorCalls.filter((record) => record.supervision.status === "failed").length,
        supervisorEnabled: schedule.enabled !== false,
        everyNTurns: typeof schedule.everyNTurns === "number" ? schedule.everyNTurns : 3,
        routeCounts: consultantCalls.reduce<Record<string, number>>((counts, record) => {
          const route = record.consultant.diagnostics?.materialRoute;
          const primary = route && typeof route === "object" && typeof (route as Record<string, unknown>).primary === "string"
            ? (route as Record<string, unknown>).primary as string
            : "unknown";
          counts[primary] = (counts[primary] ?? 0) + 1;
          return counts;
        }, {}),
        safetyFlags: consultantCalls.filter((record) => {
          const level = record.consultant.diagnostics?.safetyLevel;
          return level === "monitor" || level === "elevated" || level === "imminent";
        }).length,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function selectNode(id: string) {
    setActiveId(id);
    setView("system");
  }

  function toggleRefinement(id: string) {
    setCompleted((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    });
  }

  async function copyRefinementBrief() {
    const brief = [
      `节点：${activeNode.title}`,
      `职责：${activeNode.responsibility}`,
      `输入：${activeNode.input.join("；")}`,
      `输出：${activeNode.output.join("；")}`,
      `风险：${activeNode.risks.join("；")}`,
      `精修：${activeNode.refinements.join("；")}`,
      `代码：${activeNode.code.join("；")}`,
    ].join("\n");
    await navigator.clipboard.writeText(brief);
    setCopyState("已复制");
    window.setTimeout(() => setCopyState("复制精修简报"), 1400);
  }

  return (
    <section className="architectureWorkbench" aria-label="后端架构工具台">
      <header className="workbenchTopbar">
        <div>
          <span>Architecture Workbench</span>
          <h2>后端架构工具台</h2>
        </div>
        <div className="workbenchMetrics" aria-label="系统概况">
          <div><strong>{nodes.length}</strong><span>系统节点</span></div>
          <div><strong>173</strong><span>本体编码</span></div>
          <div><strong>npm</strong><span>回归测试</span></div>
          <div><strong>83</strong><span>来源卡待专业审核 · 运行时 0</span></div>
        </div>
      </header>

      <nav className="workbenchTabs" aria-label="架构视图">
        {viewLabels.map(([id, label]) => (
          <button key={id} className={view === id ? "active" : ""} type="button" onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </nav>

      {view === "roles" && (
        <div className="roleWorkbench">
          <section className="roleFlow" aria-label="自我理解助手运行流程">
            <div className="roleUser"><span>01 · USER</span><h3>用户与任意聊天页面</h3><p>每个 conversationId 独立，不读取其他对话。</p></div>
            <i>→</i>
            <div className="roleRuntime"><span>02 · RUNTIME</span><h3>统一对话运行时</h3><p>记录轮次，注入锁定人格，并按风险事件或每三轮调度督察。</p></div>
            <i>→</i>
            <div className="roleRuntime"><span>03 · WORKSHEET</span><h3>调查工作表电脑</h3><p>每轮独立更新；咨询师每两轮读取一次，整理时读取最新版。</p></div>
            <i>→</i>
            <div className="roleConsultant"><span>04 · CONSULTANT</span><h3>自主咨询师 API</h3><p>唯一面向用户；使用共享六层理论，自主回应、推进、喊停并交接画布。</p></div>
            <i>→</i>
            <div className="roleSupervisor"><span>05 · SUPERVISOR</span><h3>反思、边界与安全兜底</h3><p>保持原有独立调度；电脑工作表不会提高调用频率或替代督察。</p></div>
          </section>
          <section className="roleOwnership">
            <div><span>咨询师所有权</span><p>自然表达 · 理论运用 · 话题推进 · 提问 · 停止判断 · 画布交接</p></div>
            <div><span>审计所有权</span><p>安全与职能边界 · 证据越界 · 强迫性互动 · 质量评分 · 降级信号</p></div>
            <div><span>共享理论</span><p>咨询师与电脑使用同一版本、同一哈希的完整六层手册；督察保持独立职责</p></div>
            <div><span>诊断旁路</span><p>IndexedDB 完整轮次日志只供 /debug 检查，永不注入模型上下文</p></div>
          </section>
          <section className="roleRuntimeMetrics" aria-label="本机双 API 运行指标">
            <div>
              <span>CONSULTANT</span>
              <strong>{runtimeMetrics.consultantCalls} 次调用</strong>
              <p>平均 {runtimeMetrics.consultantLatencyMs} ms · {runtimeMetrics.consultantTokens.toLocaleString()} tokens · {runtimeMetrics.consultantModelCalls} 次模型阶段 · {runtimeMetrics.consultantFailures} 次失败</p>
              <small>材料路由：{Object.entries(runtimeMetrics.routeCounts).map(([key, value]) => `${key} ${value}`).join(" · ") || "暂无记录"} · 风险标记 {runtimeMetrics.safetyFlags}</small>
            </div>
            <div>
              <span>SUPERVISOR</span>
              <strong>{runtimeMetrics.supervisorCalls} 次调用</strong>
              <p>平均 {runtimeMetrics.supervisorLatencyMs} ms · {runtimeMetrics.supervisorFailures} 次失败</p>
            </div>
            <div>
              <span>SCHEDULE</span>
              <strong>{runtimeMetrics.supervisorEnabled ? `每 ${runtimeMetrics.everyNTurns} 轮` : "已停用"}</strong>
              <p>阶段检查点与最终总结按协议强制审阅</p>
            </div>
          </section>
        </div>
      )}

      {view === "system" && (
        <div className="systemWorkbench">
          <div className="architectureMap" aria-label="系统节点图">
            {["体验层", "编排层", "模型层", "知识层", "基础设施"].map((lane) => (
              <section className="architectureLane" key={lane}>
                <h3>{lane}</h3>
                <div>
                  {nodes.filter((node) => node.lane === lane).map((node) => (
                    <button
                      className={`architectureNode health-${node.health} ${activeNode.id === node.id ? "selected" : ""}`}
                      key={node.id}
                      type="button"
                      onClick={() => setActiveId(node.id)}
                      aria-pressed={activeNode.id === node.id}
                    >
                      <span>{node.index}</span>
                      <strong>{node.title}</strong>
                      <small>{node.subtitle}</small>
                      <i>{healthLabels[node.health]}</i>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <aside className="nodeInspector" aria-live="polite">
            <header>
              <div><span>{activeNode.index} · {activeNode.lane}</span><h3>{activeNode.title}</h3></div>
              <b className={`healthBadge health-${activeNode.health}`}>{healthLabels[activeNode.health]}</b>
            </header>
            <p className="nodeResponsibility">{activeNode.responsibility}</p>

            <div className="nodeIO">
              <section><h4>输入</h4><ul>{activeNode.input.map((item) => <li key={item}>{item}</li>)}</ul></section>
              <section><h4>输出</h4><ul>{activeNode.output.map((item) => <li key={item}>{item}</li>)}</ul></section>
            </div>

            <section className="nodeSection">
              <h4>上下游</h4>
              <div className="nodeLinks">
                {[...activeNode.upstream, ...activeNode.downstream].map((id) => {
                  const linked = nodes.find((node) => node.id === id);
                  return linked ? <button type="button" key={id} onClick={() => selectNode(id)}>{linked.title}</button> : null;
                })}
              </div>
            </section>

            <section className="nodeSection">
              <h4>技术与代码</h4>
              <div className="technologyTags">{activeNode.technologies.map((item) => <span key={item}>{item}</span>)}</div>
              <div className="codeLocations">{activeNode.code.map((item) => <code key={item}>{item}</code>)}</div>
            </section>

            <section className="nodeSection nodeRisks">
              <h4>当前风险</h4>
              <ul>{activeNode.risks.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>

            <section className="nodeSection nodeRefinements">
              <h4>精修方向</h4>
              <ol>{activeNode.refinements.map((item) => <li key={item}>{item}</li>)}</ol>
            </section>
            <button className="copyBriefButton" type="button" onClick={() => void copyRefinementBrief()}>{copyState}</button>
          </aside>
        </div>
      )}

      {view === "loop" && (
        <div className="loopWorkbench">
          <section className="loopColumn loopBefore">
            <header><span>Boundary</span><h3>即时硬约束</h3></header>
            <ol>
              <li><b>01</b><div><strong>暂停与结束优先</strong><p>用户明确停下时不再索取信息。</p></div></li>
              <li><b>02</b><div><strong>证据范围校验</strong><p>编码证据必须来自当前单对话上下文。</p></div></li>
              <li><b>03</b><div><strong>边界与安全校验</strong><p>不诊断、不跨话题强行推断。</p></div></li>
              <li><b>04</b><div><strong>普通结果先返回</strong><p>事后反思不阻塞回复；同轮边界请示只在真正含混时发生。</p></div></li>
              <li><b>05</b><div><strong>日志不回流</strong><p>诊断账本只用于排查，不进入模型上下文。</p></div></li>
            </ol>
          </section>
          <section className="loopColumn loopAfter">
            <header><span>Current</span><h3>新链路：咨询师自主，督察分层承接</h3></header>
            <ol>
              <li><b>01</b><div><strong>统一运行时记 pending</strong><p>记录页面、对话、状态和上下文预算。</p></div></li>
              <li><b>02</b><div><strong>咨询师 API 自主生成</strong><p>可以组合共情、观点、推进和问题，不被单动作规则重写。</p></div></li>
              <li><b>03</b><div><strong>回复立即显示</strong><p>用户体验不等待后台督查。</p></div></li>
              <li><b>04</b><div><strong>督察按事件或三轮审阅</strong><p>检查连续性、主动权、风格、边界、证据与安全风险。</p></div></li>
              <li><b>05</b><div><strong>一次性反思进入紧接下一轮</strong><p>软建议由咨询师取舍，白名单边界必须执行；迟到结果标记 stale。</p></div></li>
            </ol>
          </section>
          <aside className="loopContract">
            <span>Runtime Contract</span>
            <strong>咨询师保持普通自主，督察只承接边界歧义、一次性反思和即时安全</strong>
            <code>schedule: everyNTurns = 3 + risk events</code><code>status: advisory / binding / critical</code><code>store: local workspace v11 · stale aware</code>
            <dl className="harnessContractGrid">
              <div><dt>输入信封</dt><dd>conversationId、turnId、上下文包、锁定人格、本轮命令</dd></div>
              <div><dt>状态所有权</dt><dd>页面持有会话与画布；工作表和督察各持有独立检查点</dd></div>
              <div><dt>工具权限</dt><dd>普通轮有限交接；整理链路才开放证据、检索、选择和总结</dd></div>
              <div><dt>调用预算</dt><dd>有限模型轮次、每轮最多一次表达重写、工具失败禁止无限循环</dd></div>
              <div><dt>证据校验</dt><dd>画布写入必须绑定当前对话的用户原话与理论白名单</dd></div>
              <div><dt>过期丢弃</dt><dd>督察检查点只对紧接且尚未开始的一轮有效，迟到即 stale</dd></div>
              <div><dt>安全接管</dt><dd>即时现实危险公开切换安全督察，关闭后不恢复普通咨询</dd></div>
              <div><dt>可观测 Trace</dt><dd>IndexedDB 保存模型阶段、工具轨迹、质量诊断和失败恢复</dd></div>
            </dl>
          </aside>
        </div>
      )}

      {view === "stack" && (
        <div className="stackWorkbench">
          <header className="stackHeader"><span>层面</span><span>技术</span><span>实际职责</span><span>状态</span></header>
          {stack.map(([area, technology, role, status]) => (
            <div className="stackRow" key={area}>
              <strong>{area}</strong><code>{technology}</code><p>{role}</p><span>{status}</span>
            </div>
          ))}
          <aside className="stackBoundary">
            <strong>技术边界</strong>
            <p>当前源码不包含 D1/Drizzle 运行脚手架。会话工作区保存在浏览器，调试账本保存在 IndexedDB；云端状态、队列和重试属于后续演进。专业来源卡片已经进入治理流程，但运行时发布数仍为 0。</p>
          </aside>
        </div>
      )}

      {view === "refinement" && (
        <div className="refinementWorkbench">
          <header>
            <div><span>Refinement Queue</span><h3>点对点精修清单</h3></div>
            <strong>{completed.length}/{refinementItems.length}</strong>
          </header>
          <div className="refinementTable">
            {refinementItems
              .sort((left, right) => left.priority.localeCompare(right.priority))
              .map((item) => (
                <label className={completed.includes(item.id) ? "completed" : ""} key={item.id}>
                  <input type="checkbox" checked={completed.includes(item.id)} onChange={() => toggleRefinement(item.id)} />
                  <b>{item.priority}</b>
                  <button type="button" onClick={(event) => { event.preventDefault(); selectNode(item.nodeId); }}>{item.node}</button>
                  <span>{item.text}</span>
                </label>
              ))}
          </div>
        </div>
      )}
    </section>
  );
}
