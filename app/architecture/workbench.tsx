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
    technologies: ["不可覆盖策略", "未来风格接口"],
    code: ["lib/agent-charter.ts"],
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
    subtitle: "情绪、关系、事务、产品与角色内容分开",
    health: "stable",
    responsibility: "在咨询师调用前判断材料是否有情绪编码资格；产品反馈、系统错误、普通事务和角色虚构默认不写入画布。",
    input: ["最新用户消息", "体验模式", "安全预检"],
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
    output: ["RelationalProcessState", "下一轮软/硬约束"],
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
    subtitle: "记录、评估与角色扮演入口",
    health: "attention",
    responsibility: "呈现微信式对话、六层画布和会话进度，并把页面、对话与本轮状态统一交给 ConversationRuntime。",
    input: ["用户消息", "模式与角色设定", "本地会话快照"],
    output: ["RuntimeInput", "画布修正", "交流偏好"],
    technologies: ["React 19", "Next.js App Router", "TypeScript", "localStorage v5"],
    code: ["app/page.tsx", "app/globals.css"],
    upstream: ["storage"],
    downstream: ["runtime"],
    risks: ["页面组件体积较大", "状态与视图耦合", "未来新增聊天页可能绕过统一运行时"],
    refinements: ["拆分会话 Hook 与画布组件", "建立聊天页运行时接入测试", "补充超时与重试状态"],
  },
  {
    id: "api",
    index: "02",
    lane: "编排层",
    title: "咨询师 API",
    subtitle: "唯一面向用户的自主对话与编码入口",
    health: "risk",
    responsibility: "接收单对话上下文、尚未过期的督查警告与编码状态，组织咨询师的自然表达、理论检索、编码和总结；当前回复不等待同轮复审，下一轮行为受督查控制。",
    input: ["ContextPacket", "CodingState", "EmotionCanvas", "上一督查检查点"],
    output: ["replyMessages", "新状态", "工具轨迹与诊断信息"],
    technologies: ["Next.js Route Handler", "Cloudflare Workers", "Fetch API"],
    code: ["app/api/chat/route.ts"],
    upstream: ["runtime"],
    downstream: ["context", "intent", "observer", "retrieval", "selector", "state", "response", "summary", "llm"],
    risks: ["单文件承担较多咨询师内部职责", "公开部署缺少认证与限流", "多次工具调用会增加延迟"],
    refinements: ["拆出 orchestrator 服务", "增加调用配额与访问控制", "把上下文诊断加入请求追踪"],
  },
  {
    id: "context",
    index: "03",
    lane: "编排层",
    title: "单对话上下文管理器",
    subtitle: "线程隔离、窗口压缩、证据索引与预算",
    health: "attention",
    responsibility: "以 conversationId 隔离每个对话，保留最近原文并将较早片段压缩为提取式索引；语义线程由督查检查点提供，新对话不会读取其他线程。",
    input: ["conversationId", "turnId", "当前线程消息", "是否需要完整历史审计"],
    output: ["ContextPacket", "recentMessages", "archivedUserEvidence", "semanticThread", "contextVersion"],
    technologies: ["TypeScript", "thread/checkpoint 模式", "字符与 token 预算", "localStorage v5"],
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
    responsibility: "作为咨询师内部工具审计当前上下文包，只提交用户原话证据、候选编码线索和可撤回的心理结构建议；不再拥有议程与主动权。",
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
    responsibility: "把咨询师的观察和编码变化转成 CodingState，记录每层证据、连续停留、低增量和饱和状态；六层覆盖越完整越好，但只由话题完成度、核心理解和关键缺口决定收敛。",
    input: ["TurnObservation", "上一轮状态", "画布变化量", "contextVersion"],
    output: ["CodingState", "LayerExploration", "TopicClosure", "DialogueProposition", "总结准备度"],
    technologies: ["TypeScript FSM", "确定性收敛规则"],
    code: ["lib/emotion-canvas.ts", "lib/dialogue-policy.ts", "app/api/chat/route.ts"],
    upstream: ["intent", "observer", "selector", "supervisor"],
    downstream: ["planner", "response", "summary"],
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
    responsibility: "把同一回答中的多个入口分别保存为 candidate、active、parked、resolved 或 declined，按用户强调、目标相关性、信息增益和回答负担排序；连续低增量时关闭或切换当前入口。",
    input: ["ConversationState", "semanticThread", "ConversationIntent", "turnId"],
    output: ["TopicEntry[]", "activeEntryId", "AgendaDecision", "TopicClosure", "initiative"],
    technologies: ["TypeScript 状态机", "多线程议程", "幂等 turnId", "确定性迁移"],
    code: ["lib/conversation-agenda.ts", "lib/emotion-canvas.ts", "app/api/chat/route.ts"],
    upstream: ["supervisor", "context"],
    downstream: ["supervisor", "api"],
    risks: ["入口优先级仍需更多真实对话校准", "连续两轮低增量阈值需要长期评测", "当前最多保留 12 个入口"],
    refinements: ["建立入口排序盲评集", "记录 parked 入口恢复准确率", "按用户负担校准停止阈值"],
  },
  {
    id: "planner",
    index: "10",
    lane: "编排层",
    title: "咨询师言语行为工具箱",
    subtitle: "一个主要意图，可组合多种自然行为",
    health: "attention",
    responsibility: "为咨询师提供反映、澄清、深化、观点、挑战和总结等可组合行为；现实问题只澄清选择，不替用户给执行方案。",
    input: ["DialogueControlPacket", "督查软建议", "CodingState", "TurnObservation", "用户边界"],
    output: ["可组合行为提示", "主要意图", "领域准入矩阵"],
    technologies: ["动作库", "咨询师自主选择", "阶段前置条件"],
    code: ["lib/dialogue-policy.ts", "app/dialogue-knowledge.json"],
    upstream: ["state", "api"],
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
    responsibility: "咨询师自主组织一至三个连贯短段落，可组合体验确认、观察、观点和一个自然问题；输出后只校验证据、边界、协议与安全约束。",
    input: ["DialoguePlan", "AgendaDecision", "TurnObservation", "模型自由文本"],
    output: ["自然短气泡", "硬护栏诊断", "咨询师回复"],
    technologies: ["hy3", "多言语行为生成", "guardDialogueHard"],
    code: ["lib/dialogue-policy.ts", "app/api/chat/route.ts"],
    upstream: ["planner", "api", "llm", "state"],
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
    technologies: ["结构化工具调用", "逐句证据校验", "最多两次尝试"],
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
    title: "v5 线程检查点与部署",
    subtitle: "组合状态、设备内按对话保存，Cloudflare Worker 提供服务",
    health: "attention",
    responsibility: "按 conversationId 将消息、画布、状态、偏好和上下文检查点保存在当前浏览器；不同对话严格隔离。",
    input: ["ConversationThread", "ContextCheckpoint", "SupervisionCheckpoint", "环境变量", "静态资源"],
    output: ["按线程恢复的工作区", "Worker 响应", "本地构建产物"],
    technologies: ["localStorage v5", "v4 无损迁移", "vinext", "Vite 8", "Cloudflare Workers"],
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
    responsibility: "作为所有聊天页面唯一调用入口，先登记调试轮次，再调用咨询师，并在回复返回后异步调度督查。",
    input: ["页面路径", "conversationId", "ContextPacket", "本轮状态快照"],
    output: ["咨询师响应", "未审轮次集合", "后台督查任务", "DebugTurnRecord"],
    technologies: ["TypeScript", "Fetch API", "幂等 turnId", "单调检查点合并", "迟到警告重定向"],
    code: ["lib/conversation-runtime.ts"],
    upstream: ["client"],
    downstream: ["api", "supervisor", "debug-log"],
    risks: ["未来聊天页面必须统一接入运行时", "页面关闭可能中断尚未完成的后台督查"],
    refinements: ["建立运行时接入规范", "增加页面关闭前的后台任务状态提示"],
  },
  {
    id: "supervisor",
    index: "18",
    lane: "模型层",
    title: "后台督查 API",
    subtitle: "独立调用、运行强耦合与下一轮警告",
    health: "stable",
    responsibility: "审阅已经发生的交流，复核多入口优先级、当前入口完成度、六层饱和、边界和主动权；必要时输出一次性 warn_next_turn，下一轮咨询师必须执行，但督查不代写或回改已发回复。",
    input: ["上个检查点后的全部成功轮次", "上一检查点", "ContextPacket", "编码变化"],
    output: ["SupervisionCheckpoint", "warn_next_turn", "入口与收敛评估", "硬约束"],
    technologies: ["独立 DeepSeek 配置", "结构化工具调用", "后台异步请求"],
    code: ["app/api/supervision/route.ts", "lib/supervision.ts"],
    upstream: ["runtime", "context"],
    downstream: ["runtime", "agenda", "api", "debug-log"],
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
  ["模型", "hy3 咨询师 + 独立督查调用", "角色职责分开，下一轮运行控制强耦合", "运行中"],
  ["部署", "Cloudflare Workers + vinext", "服务端 API 与静态页面", "运行中"],
  ["知识", "JSON 本体 + Node 编译脚本", "173 项编码与专业规则治理", "运行中"],
  ["上下文", "Conversation Context Manager", "对话隔离、窗口压缩、证据索引和语义线程", "运行中"],
  ["议程", "Topic Entry Queue", "同轮多入口排序、局部停止、暂存与恢复", "运行中"],
  ["持久化", "localStorage v5 + IndexedDB", "组合状态、会话检查点与调试日志分离保存", "运行中"],
  ["督查频率", "每轮一次（后台可配置）", "1-20 轮间隔，阶段整理强制审阅", "运行中"],
  ["数据库", "Drizzle + D1", "未来云端状态预留", "未启用"],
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
    everyNTurns: 1,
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
        .catch(() => ({ schedule: { enabled: true, everyNTurns: 1 } })),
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
        everyNTurns: typeof schedule.everyNTurns === "number" ? schedule.everyNTurns : 1,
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
          <div><strong>0</strong><span>已发布专业规则</span></div>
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
          <section className="roleFlow" aria-label="督查咨询师运行流程">
            <div className="roleUser"><span>01 · USER</span><h3>用户与任意聊天页面</h3><p>每个 conversationId 独立，不读取其他对话。</p></div>
            <i>→</i>
            <div className="roleRuntime"><span>02 · RUNTIME</span><h3>统一对话运行时</h3><p>记录 pending 日志，调用咨询师，回复后异步调度督查。</p></div>
            <i>→</i>
            <div className="roleConsultant"><span>03 · CONSULTANT</span><h3>自主咨询师 API</h3><p>唯一面向用户；组合共情、观点、问题及编码工具，不受逐句督查。</p></div>
            <i>→</i>
            <div className="roleSupervisor"><span>04 · SUPERVISOR</span><h3>后台督查 API</h3><p>审阅实际交流并生成一次性下一轮警告；默认每轮一次，不改写已发回复。</p></div>
          </section>
          <section className="roleOwnership">
            <div><span>咨询师所有权</span><p>自然表达 · 编码工具 · 理论选择 · 阶段/最终总结 · 未来风格接口</p></div>
            <div><span>督查所有权</span><p>语义线程 · 多话题议程 · 边界 · 主动权 · 连续性 · 停滞诊断</p></div>
            <div><span>共享工具</span><p>上下文预算 · 用户证据校验 · 情绪本体 · 画布 · 同步安全门</p></div>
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
              <li><b>04</b><div><strong>结果先返回</strong><p>督查不能阻塞已经生成的咨询师回复。</p></div></li>
              <li><b>05</b><div><strong>日志不回流</strong><p>诊断账本只用于排查，不进入模型上下文。</p></div></li>
            </ol>
          </section>
          <section className="loopColumn loopAfter">
            <header><span>Current</span><h3>新链路：咨询师先答，督查后台跟进</h3></header>
            <ol>
              <li><b>01</b><div><strong>统一运行时记 pending</strong><p>记录页面、对话、状态和上下文预算。</p></div></li>
              <li><b>02</b><div><strong>咨询师 API 自主生成</strong><p>可以组合共情、观点、推进和问题，不被单动作规则重写。</p></div></li>
              <li><b>03</b><div><strong>回复立即显示</strong><p>用户体验不等待后台督查。</p></div></li>
              <li><b>04</b><div><strong>督查 API 每轮审阅</strong><p>检查连续性、主动性、边界和证据风险。</p></div></li>
              <li><b>05</b><div><strong>一次性警告进入下一轮</strong><p>普通质量问题不重写上一轮；下一轮必须执行警告，过期自动失效并记录日志。</p></div></li>
            </ol>
          </section>
          <aside className="loopContract">
            <span>Runtime Contract</span>
            <strong>咨询师先完成当前回复，督查的一次性警告强制约束下一轮</strong>
            <code>schedule: everyNTurns = 1</code><code>status: response-first / supervision-background</code><code>store: IndexedDB · no context replay</code>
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
            <p>Drizzle 与 D1 目前只是脚手架预留，不属于已经落地的产品能力。专业来源卡片已经进入治理流程，但运行时发布数仍为 0。</p>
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
