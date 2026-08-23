export type ArchitectureCategory =
  | "agents"
  | "orchestration"
  | "toolchains"
  | "knowledge"
  | "state"
  | "infrastructure";

export type ArchitectureNodeStatus = "live" | "conditional" | "local_only" | "governance";
export type CouplingMode = "sync" | "async" | "read_only" | "state" | "validation" | "deployment";

export type ArchitectureNode = {
  id: string;
  index: string;
  category: ArchitectureCategory;
  name: string;
  shortName: string;
  kind: string;
  status: ArchitectureNodeStatus;
  execution: string;
  api: string;
  summary: string;
  responsibility: string[];
  boundaries: string[];
  inputs: string[];
  outputs: string[];
  tools: string[];
  evidence: string[];
};

export type ArchitectureEdge = {
  from: string;
  to: string;
  mode: CouplingMode;
  contract: string;
};

export const architectureCategories: Array<{
  id: ArchitectureCategory;
  label: string;
  eyebrow: string;
  description: string;
}> = [
  { id: "agents", label: "逻辑 Agent 角色", eyebrow: "Role-bound model workers", description: "由角色、提示合同、工具权限、输出 Schema 与状态边界定义；API 只是模型调用接口。" },
  { id: "orchestration", label: "Agent Harness", eyebrow: "Deterministic control plane", description: "由确定性代码决定调用顺序、上下文、同步/异步路径、检查点与状态写入。" },
  { id: "toolchains", label: "工具与模型服务", eyebrow: "Bounded capabilities", description: "提供受限函数合同或专用模型能力；工具执行本身多为确定性代码。" },
  { id: "knowledge", label: "规则与知识", eyebrow: "Deterministic guardrails", description: "本体、技能、证据门和语言护栏，不需要额外模型 API 也能执行。" },
  { id: "state", label: "状态与存储", eyebrow: "State ownership", description: "保存对话、画布、旁路结果与可观测记录；明确谁拥有正式状态。" },
  { id: "infrastructure", label: "基础设施与质量", eyebrow: "Runtime & assurance", description: "模型网关、Worker、部署与测试验证，支撑整个 Demo 的可运行性。" },
];

export const architectureNodes: ArchitectureNode[] = [
  {
    id: "consultant_agent", index: "A1", category: "agents", name: "咨询师 Agent", shortName: "咨询师", kind: "主对话 Agent · bounded tool loop", status: "live",
    execution: "服务端 /api/chat", api: "OpenAI-compatible Chat Completions · function calling",
    summary: "拥有自然语言回应权，结合单对话上下文、锁定人格、六层技能与一次性督察约束完成当前轮。",
    responsibility: ["理解当前用户表达并保持语义连续", "自主组合观察、观点、澄清和推进", "按条件请求画布、边界督察或词条共识标记", "整理轮中执行证据受限的画布工具链"],
    boundaries: ["普通轮不动态写入正式画布", "不得把工作表空白转成强制议程", "不得诊断、替用户下动机结论或替代决策", "只有它能直接生成普通用户可见回复"],
    inputs: ["Conversation Context Packet", "当前画布与词条质疑", "每两轮/整理轮工作表快照", "仅对当前轮有效的督察 directive"],
    outputs: ["1–4 个对话气泡", "受限工具调用", "对话状态增量", "可选画布展示"],
    tools: ["request_emotion_canvas", "request_supervision_consult", "mark_canvas_inquiry_ready", "整理轮四段画布工具链"],
    evidence: ["app/api/chat/route.ts", "lib/consultant-skill.ts", "lib/agent-charter.ts"],
  },
  {
    id: "worksheet_agent", index: "A2", category: "agents", name: "调查工作表 Agent", shortName: "记录表", kind: "结构化 Worker Agent · single-shot", status: "live",
    execution: "服务端 /api/worksheet", api: "OpenAI-compatible Chat Completions · forced tool",
    summary: "在主 Agent 之前把最新用户原话整理成证据、修正、拒绝、层级锚点和候选，但不直接回复用户。",
    responsibility: ["记录最新一轮证据增量", "区分新增、确认、纠正、拒绝和边界", "检索理论候选并维护工作表版本", "模型失败时使用确定性追加降级"],
    boundaries: ["不得写建议、问题或面向用户的话术", "候选编码不等于正式画布编码", "不读取其他 conversationId", "咨询师只按偶数轮或整理轮读取它"],
    inputs: ["当前用户原话", "上一版 Investigation Worksheet", "当前正式画布", "六层理论手册"],
    outputs: ["结构化工作表增量", "候选编码", "证据状态与版本号"],
    tools: ["submit_worksheet_update"],
    evidence: ["app/api/worksheet/route.ts", "lib/investigation-worksheet.ts"],
  },
  {
    id: "supervisor_agent", index: "A3", category: "agents", name: "督察 Agent", shortName: "督察", kind: "Evaluator Agent · single-shot", status: "live",
    execution: "服务端 /api/supervision + /api/chat 内同步边界请示", api: "OpenAI-compatible Chat Completions · forced tool",
    summary: "同一模型角色有两种调用模式：边界含混时同步给出约束；普通质量审阅在主回复后异步生成下一轮检查点。",
    responsibility: ["审阅连续性、主动权、证据、边界与安全", "对含混职能边界给出同步决定", "按轮次或风险事件生成事后检查点", "只向下一轮发送白名单约束"],
    boundaries: ["不直接改写已经发给用户的普通回复", "不能修改画布、人格和议程所有权", "迟到检查点必须标记 stale", "只有明确即时现实危险才由确定性安全督察接管"],
    inputs: ["已完成轮次集合", "版本化上下文", "事件触发原因", "同步边界 concern 与证据"],
    outputs: ["Supervision Checkpoint", "Next-turn directive", "同步边界决定", "质量告警"],
    tools: ["submit_supervision_review", "submit_supervisor_decision"],
    evidence: ["app/api/supervision/route.ts", "app/api/chat/route.ts", "lib/supervision.ts"],
  },
  {
    id: "atmosphere_agent", index: "A4", category: "agents", name: "氛围观察 Agent", shortName: "氛围观察", kind: "只读 Sidecar Agent · bounded tool loop", status: "live",
    execution: "服务端 /api/atmosphere-observation", api: "OpenAI-compatible Chat Completions · bounded tool loop",
    summary: "异步观察用户证据与已验证画布，把结果映射为界面色彩、亮度、动势和密度，不参与正式心理编码。",
    responsibility: ["查询独立氛围码本", "输出 change、hold、abstain、repair 或 settle", "为每条信号保留证据引用与不确定性", "驱动前端环境状态"],
    boundaries: ["不阻塞咨询师回复", "不能修改正式画布或工作表", "不能把助手话术当作用户证据", "控制指令轮会确定性 abstain"],
    inputs: ["当前用户原话", "有限对话窗口", "工作表与画布只读快照", "近期氛围事件"],
    outputs: ["Atmosphere Event", "视觉参数", "降级诊断"],
    tools: ["lookup_atmosphere_codebook", "emit_atmosphere_event"],
    evidence: ["app/api/atmosphere-observation/route.ts", "lib/atmosphere-observer.ts", "lib/atmosphere-observer-core.ts"],
  },
  {
    id: "turn_runtime", index: "O1", category: "orchestration", name: "确定性 Multi-Agent Harness", shortName: "Harness", kind: "跨端确定性控制平面", status: "live",
    execution: "React 客户端 + /api/chat", api: "顺序调用多个站内 API",
    summary: "一轮对话的真实总控：以代码决定执行图、同步与异步边界和局部 Tool Loop；工作表、轮次负担与对话稳定信号共同达到门槛时，统一交接为 closure_offer。",
    responsibility: ["生成 conversationId、turnId 与 turnNumber", "控制同步/异步调用顺序与局部 Tool Loop 上限", "把三类稳定信号收敛为同一 closure_offer", "合并版本化状态并处理失败、重试与画布展示"],
    boundaries: ["这是 MVP 的客户端编排，不是持久化工作流引擎", "页面刷新依赖本地状态恢复", "不能把异步旁路结果写回已开始的旧轮次"],
    inputs: ["用户操作", "当前 Thread 状态", "本地检查点", "Agent API 返回"],
    outputs: ["完整 Turn Envelope", "UI 状态", "运行事件", "下一轮输入"],
    tools: [], evidence: ["app/page.tsx", "lib/conversation-runtime.ts"],
  },
  {
    id: "context_manager", index: "O2", category: "orchestration", name: "单对话上下文管理器", shortName: "上下文", kind: "确定性上下文预算与隔离", status: "live",
    execution: "浏览器本地代码", api: "无额外模型 API",
    summary: "按 conversationId 组装最近消息、历史证据、语义线程与检查点，并在字符/Token 预算内压缩。",
    responsibility: ["隔离不同对话", "构建 Context Packet", "维护版本号与历史证据", "为整理轮提供完整历史"],
    boundaries: ["不跨对话读取", "画布、图片和控制消息不冒充普通对话证据", "压缩不改变正式画布"],
    inputs: ["当前线程消息", "Semantic Thread", "历史 checkpoint"], outputs: ["Conversation Context Packet", "Context Prelude", "Context Checkpoint"],
    tools: [], evidence: ["lib/conversation-context.ts", "app/page.tsx"],
  },
  {
    id: "semantic_agenda", index: "O3", category: "orchestration", name: "语义线程与议程控制器", shortName: "语义议程", kind: "确定性状态机", status: "conditional",
    execution: "服务端与浏览器共享状态", api: "无额外模型 API",
    summary: "维护当前话题、开放线索、用户主动权、暂停/跳过/交接意图和阶段状态；在整理路径中参与更深审计。",
    responsibility: ["区分新话题、回答、纠正和交接", "维护话题入口队列", "避免短肯定词强制切换议程", "记录阶段、边界与参与度"],
    boundaries: ["普通显式上下文路径不允许旧式观察器替咨询师决定回复", "状态机提供上下文，不生成用户可见结论"],
    inputs: ["用户意图", "上一语义线程", "对话观察结果"], outputs: ["Semantic Thread", "Conversation Agenda", "Conversation State"],
    tools: [], evidence: ["lib/conversation-agenda.ts", "lib/dialogue-policy.ts", "lib/emotion-canvas.ts"],
  },
  {
    id: "supervision_scheduler", index: "O4", category: "orchestration", name: "督察调度与时效控制", shortName: "督察调度", kind: "异步调度器", status: "live",
    execution: "浏览器运行时", api: "GET/POST /api/supervision",
    summary: "按固定间隔和纠正、拒绝、低投入、边界变化、收束或质量告警调度督察，并验证检查点是否仍适用于下一轮。",
    responsibility: ["判断是否需要审阅", "收集未审阅的已完成轮次", "异步提交督察", "拒绝迟到或旧版本结果"],
    boundaries: ["不阻塞当前主回复", "检查点只约束紧接且未开始的一轮", "失败不撤销咨询师结果"],
    inputs: ["已完成轮次", "风险事件", "上一检查点", "最新已开始轮次"], outputs: ["scheduled/skipped", "ready/stale/failed checkpoint"],
    tools: [], evidence: ["lib/conversation-runtime.ts", "lib/supervision-turns.ts", "lib/supervision-checkpoint-policy.ts"],
  },
  {
    id: "canvas_inquiry", index: "O5", category: "orchestration", name: "词条质疑与自动更新协调器", shortName: "词条协调", kind: "交互状态机", status: "live",
    execution: "浏览器 + /api/chat", api: "隐藏 checkpoint 控制轮",
    summary: "把对某个画布词条的质疑锁定为独立焦点；经原话验证达成一致或用户结束讨论后，在旧画布基础上自动重新审计。",
    responsibility: ["保存被质疑词条与原证据", "限制咨询师可用工具", "校验共识处理方向与用户引文", "触发隐藏整理轮并保留旧画布版本"],
    boundaries: ["文本上看似同意但没有有效工具信号时不自动改画布", "证据不足时保留或留空，不强行改码", "隐藏控制指令不显示为用户气泡"],
    inputs: ["Canvas Item", "用户质疑", "共识工具结果"], outputs: ["Inquiry State", "隐藏 checkpoint", "新版画布"],
    tools: ["mark_canvas_inquiry_ready"], evidence: ["lib/canvas-inquiry.ts", "app/page.tsx", "app/api/chat/route.ts"],
  },
  {
    id: "consultant_controls", index: "T1", category: "toolchains", name: "咨询师控制工具", shortName: "对话工具", kind: "模型函数合同", status: "live",
    execution: "/api/chat 内本地执行", api: "由咨询师 Agent function calling 触发",
    summary: "普通轮只开放少量控制型工具，让咨询师申请整理、请求同步督察或标记词条共识，而不是直接改状态。",
    responsibility: ["请求画布整理", "请求边界督察", "提交词条共识处理方向"], boundaries: ["工具调用只是申请或信号", "服务端验证后才改变交互状态"],
    inputs: ["模型工具参数", "当前上下文与 Inquiry"], outputs: ["Closure/Inquiry Interaction", "Supervisor Decision", "后续控制流"],
    tools: ["request_emotion_canvas", "request_supervision_consult", "mark_canvas_inquiry_ready"], evidence: ["app/api/chat/route.ts"],
  },
  {
    id: "canvas_toolchain", index: "T2", category: "toolchains", name: "正式画布四段工具链", shortName: "画布工具链", kind: "检索 + 选择 + 总结协议", status: "conditional",
    execution: "/api/chat 整理/结束路径", api: "模型 function calling + 本地工具执行",
    summary: "只有 checkpoint、finish 或词条更新轮才完整运行：记录线索、检索候选、选择/弃权、组合总结；选择协议依次使用精简函数合同、低随机性重试和纯 JSON 兼容通道。",
    responsibility: ["从完整用户证据审计线索", "按层检索 173 项理论本体", "逐 clue 选择、移除或 abstain", "协议失败时仅保留唯一原词匹配与安全留空", "生成证据受限的结构化总结"],
    boundaries: ["候选集合外编码不能写入", "每个 clue 必须有明确决定", "兼容通道失败后禁止猜测落码", "无法区分必须 abstain", "总结不得发明因果、动机或用户未说的事实"],
    inputs: ["完整对话证据", "旧画布与 tombstones", "工作表快照", "六层本体"], outputs: ["Canvas Changes", "Emotion Summary", "Canvas Presentation"],
    tools: ["record_emotion_clues", "search_emotion_codebook", "select_theory_codes", "compose_emotion_summary"], evidence: ["app/api/chat/route.ts", "lib/emotion-canvas.ts", "lib/emotion-theory.ts"],
  },
  {
    id: "worksheet_tool", index: "T3", category: "toolchains", name: "记录表提交工具", shortName: "记录表工具", kind: "强制结构化函数", status: "live",
    execution: "/api/worksheet", api: "forced function calling",
    summary: "把记录 Agent 的自由生成空间压缩成一个严格的数据增量合同，服务端再清洗、验证并合并。",
    responsibility: ["约束证据类型与层级", "提交候选和不确定项", "同步正式编码引用"], boundaries: ["没有自然语言回复字段", "无效工具参数回退到确定性追加"],
    inputs: ["Worksheet Agent 输出"], outputs: ["Sanitized Worksheet Update"], tools: ["submit_worksheet_update"], evidence: ["app/api/worksheet/route.ts", "lib/investigation-worksheet.ts"],
  },
  {
    id: "supervision_tools", index: "T4", category: "toolchains", name: "督察决策工具", shortName: "督察工具", kind: "白名单决策合同", status: "live",
    execution: "/api/supervision 与 /api/chat", api: "forced function calling",
    summary: "分别承载事后完整审阅与同步边界决策；所有 constraint、outcome 和时效字段都由服务端白名单清洗。",
    responsibility: ["提交监督审阅", "提交同步边界决定", "生成下一轮 warning 与 directive"], boundaries: ["不接受任意提示注入约束", "过期 directive 不应用"],
    inputs: ["Supervisor Agent 工具参数"], outputs: ["Sanitized Review/Decision"], tools: ["submit_supervision_review", "submit_supervisor_decision"], evidence: ["app/api/supervision/route.ts", "lib/supervisor-decision.ts"],
  },
  {
    id: "atmosphere_tools", index: "T5", category: "toolchains", name: "氛围查询与事件工具", shortName: "氛围工具", kind: "两步受限工具循环", status: "live",
    execution: "/api/atmosphere-observation", api: "最多三轮、查询预算 2 次",
    summary: "先查询码本获得允许编码，再提交氛围事件；服务端重验用户引文、编码、颜色和事件版本。",
    responsibility: ["查询候选", "发出 change/hold/abstain/repair/settle", "确定性填充视觉元数据"], boundaries: ["未查询到的编码不能发出", "颜色值由服务端码本决定", "证据不足必须 abstain"],
    inputs: ["Atmosphere Agent 工具参数"], outputs: ["Verified Atmosphere Event"], tools: ["lookup_atmosphere_codebook", "emit_atmosphere_event"], evidence: ["lib/atmosphere-observer-core.ts", "app/api/atmosphere-observation/route.ts"],
  },
  {
    id: "image_service", index: "T6", category: "toolchains", name: "混元意象图服务", shortName: "生图服务", kind: "专用模型能力（不是 Agent）", status: "local_only",
    execution: "/api/image-generation", api: "Tencent TokenHub Hunyuan Image v3 direct endpoint",
    summary: "只接收 1–12 条已选择的正式画布编码与三种视觉风格，由服务端本体生成 Prompt，再下载并验证腾讯临时图片。",
    responsibility: ["从编码构造受控 Prompt", "调用 hy-image-v3", "校验临时域名、文件签名与 15MB 上限", "记录每日次数和未知结果"],
    boundaries: ["不是会话 Agent", "不接受用户自由 Prompt", "当前 POST 路由只允许 localhost，公共站点未开放生成", "无服务器持久化额度账本"],
    inputs: ["conversationId", "正式 Canvas code selections", "abstract/still_life/landscape"], outputs: ["PNG/JPEG base64", "生成元数据", "本地 Image Asset"],
    tools: [], evidence: ["app/api/image-generation/route.ts", "lib/generated-image.ts", "lib/local-image-generation-store.ts"],
  },
  {
    id: "safety_gate", index: "K1", category: "knowledge", name: "即时安全门与安全状态机", shortName: "安全门", kind: "确定性硬护栏", status: "live",
    execution: "/api/chat 内模型调用之前", api: "无额外模型 API",
    summary: "只在明确伤害信号与紧迫性同时出现时切换到 safety supervisor 说话人，并暂停普通六层咨询。",
    responsibility: ["检测明确风险", "维护 assess/connect/close 阶段", "生成本地安全回应", "控制普通流暂停与恢复"], boundaries: ["不靠模糊情绪词触发", "不是第五个模型 Agent", "不做医疗诊断"],
    inputs: ["最新用户原话", "Safety State"], outputs: ["Safety Route", "安全回应", "普通流暂停"], tools: [], evidence: ["lib/safety-state.ts", "app/api/chat/route.ts"],
  },
  {
    id: "boundary_router", index: "K2", category: "knowledge", name: "职能边界与材料路由器", shortName: "边界路由", kind: "确定性分类器", status: "live",
    execution: "/api/chat 内模型调用之前", api: "无额外模型 API",
    summary: "先区分安全、情绪/关系材料、事务问题、产品问题和越界请求；可直接拒绝或把材料留在普通咨询路径。",
    responsibility: ["职能边界判断", "材料类型分流", "暂停/拒绝最小作用域", "为 Prompt 提供 route contract"], boundaries: ["不把普通产品或事务内容编码成情绪", "不把虚构角色请求误当作本人证据"],
    inputs: ["最新用户原话", "显式安全结果"], outputs: ["Material Route", "Boundary Decision"], tools: [], evidence: ["lib/consultant-boundary.ts", "lib/material-routing.ts"],
  },
  {
    id: "evidence_guard", index: "K3", category: "knowledge", name: "证据与画布写入守卫", shortName: "证据守卫", kind: "确定性校验层", status: "live",
    execution: "/api/chat 工具执行器", api: "无额外模型 API",
    summary: "验证引文是否来自当前 conversationId 的用户消息、编码是否属于候选、关系状态是否有证据，并在应用变更前清洗。",
    responsibility: ["用户引文白名单", "候选 code 白名单", "关系证据验证", "画布变更与 tombstone 管理"], boundaries: ["助手文本没有证据权威", "未知 code、重复 code、无支持选择全部拒绝"],
    inputs: ["模型工具参数", "Evidence Messages", "Theory Candidates", "旧画布"], outputs: ["Validated Changes", "Protocol Diagnostics"], tools: [], evidence: ["app/api/chat/route.ts", "lib/emotion-canvas.ts", "lib/model-tool-arguments.ts"],
  },
  {
    id: "response_guard", index: "K4", category: "knowledge", name: "表达、风格与协议守卫", shortName: "回复守卫", kind: "确定性质量门 + 有限重写", status: "live",
    execution: "/api/chat 输出阶段", api: "必要时有限模型重写",
    summary: "检查机械模板、二元分类、问句预算、理论泄露、语义漂移和工具协议；优先确定性修复，必要时一次上下文重写。",
    responsibility: ["语言问题检查", "人格风格锁定", "语义保持验证", "截断/工具协议恢复"], boundaries: ["不能为追求风格改掉用户证据", "恢复与重写都有单轮上限"],
    inputs: ["候选回复", "对话上下文", "锁定 Style Snapshot"], outputs: ["安全可见回复", "Style Diagnostics", "Quality Warning"], tools: [], evidence: ["lib/consultant-style.ts", "lib/consultant-language-policy.ts", "app/api/chat/route.ts"],
  },
  {
    id: "ontology", index: "K5", category: "knowledge", name: "六层情绪理论本体", shortName: "六层本体", kind: "版本化 JSON 知识资产", status: "live",
    execution: "服务端本地检索", api: "不依赖外部检索 API",
    summary: "包含 6 层规则、173 个理论条目、元含义、边界、颜色与参考来源，是画布、记录表、氛围码本和生图 Prompt 的共同语义源。",
    responsibility: ["统一 code 与 layer", "提供相近项边界", "固定颜色与理论引用", "支持候选检索"], boundaries: ["本体是候选空间，不直接替用户下结论", "模型不能修改它"],
    inputs: ["版本化手册与生成脚本"], outputs: ["Theory Entry", "Layer Rules", "Color Mapping"], tools: [], evidence: ["app/emotion-ontology.json", "lib/emotion-theory.ts", "lib/emotion-canvas.ts"],
  },
  {
    id: "skill_charter", index: "K6", category: "knowledge", name: "Agent Charter 与咨询技能包", shortName: "技能合同", kind: "稳定 Prompt 能力包", status: "live",
    execution: "/api/chat 系统提示", api: "随咨询师调用发送",
    summary: "定义身份、职能、证据等级、可组合言语行为、文化谦逊、非医疗边界和人格样式，不充当逐句脚本。",
    responsibility: ["约束咨询师角色", "提供十类对话动作", "内化六层理论边界", "锁定本轮风格"], boundaries: ["技能建议不能覆盖硬护栏", "专业知识未通过发布门时不进入 runtime"],
    inputs: ["Agent Charter", "Dialogue Knowledge", "Style Snapshot"], outputs: ["System Prompt Contract"], tools: [], evidence: ["lib/agent-charter.ts", "lib/consultant-skill.ts", "app/dialogue-knowledge.json"],
  },
  {
    id: "knowledge_gate", index: "K7", category: "knowledge", name: "专业知识审核与发布门", shortName: "知识发布门", kind: "离线治理流水线", status: "governance",
    execution: "Node 脚本 / 人工评审", api: "不进入线上实时调用",
    summary: "7 个来源、83 张来源卡和 72 个评估案例先校验来源、适用范围与反例；只有审核通过的规则才编译到运行时。",
    responsibility: ["来源卡校验", "三向案例评估", "人工 review gate", "runtime/test-only 渠道隔离"], boundaries: ["原始资料不直接塞进 Prompt", "当前专业卡未批准时运行时规则保持 0"],
    inputs: ["论文/手册 OCR", "Source Cards", "Review Decisions"], outputs: ["Approved Runtime Rules", "Evaluation Report"], tools: [], evidence: ["knowledge/dialogue/", "scripts/validate-dialogue-knowledge.mjs", "scripts/compile-dialogue-knowledge.mjs"],
  },
  {
    id: "workspace_store", index: "S1", category: "state", name: "对话工作区存储", shortName: "工作区", kind: "浏览器 localStorage", status: "live",
    execution: "用户浏览器", api: "无后端数据库",
    summary: "按 conversationId 保存消息、画布、工作表、对话状态、词条质疑和版本；每个浏览器彼此隔离。",
    responsibility: ["多对话线程切换", "刷新后恢复", "状态迁移", "用户主动删除"], boundaries: ["不跨设备同步", "清除浏览器数据后不可恢复", "当前 .openai/hosting.json 未绑定 D1/R2"],
    inputs: ["Thread Snapshot"], outputs: ["Restored Workspace"], tools: [], evidence: ["app/page.tsx", ".openai/hosting.json"],
  },
  {
    id: "worksheet_store", index: "S2", category: "state", name: "调查工作表状态", shortName: "工作表状态", kind: "版本化结构化状态", status: "live",
    execution: "线程内 localStorage", api: "随 /api/worksheet 请求往返",
    summary: "保存用户证据、锚点、候选、不确定项和正式编码引用，是记录 Agent 与咨询师之间的受控数据合同。",
    responsibility: ["证据修订与 superseded/rejected 状态", "候选与正式编码分离", "revision 管理"], boundaries: ["不是用户可见结论", "不能替代正式画布"],
    inputs: ["Worksheet Update", "Canvas Commit"], outputs: ["Investigation Worksheet Snapshot"], tools: [], evidence: ["lib/investigation-worksheet.ts", "app/page.tsx"],
  },
  {
    id: "canvas_store", index: "S3", category: "state", name: "正式画布与版本状态", shortName: "画布状态", kind: "正式产品状态", status: "live",
    execution: "线程内 localStorage + 聊天气泡快照", api: "由 /api/chat 返回版本化更新",
    summary: "保存六层正式编码、关系、置信度、用户原话、rationale、tombstone 与可见历史版本。",
    responsibility: ["正式编码所有权", "旧版本标记 outdated", "修正与撤下记录", "长图和意象图选择来源"], boundaries: ["只有证据守卫后的工具链能写入", "旁路 Agent 不能修改"],
    inputs: ["Validated Canvas Changes"], outputs: ["Emotion Canvas", "Canvas Presentation", "Historical Snapshot"], tools: [], evidence: ["lib/emotion-canvas.ts", "app/page.tsx"],
  },
  {
    id: "supervision_store", index: "S4", category: "state", name: "督察检查点状态", shortName: "督察检查点", kind: "版本化短期状态", status: "live",
    execution: "线程内 localStorage", api: "由异步 /api/supervision 返回",
    summary: "保存 ready、stale、failed 等检查点状态；只有比当前更新且目标轮尚未开始的 directive 才能进入下一轮。",
    responsibility: ["检查点新旧比较", "一次性 directive", "迟到丢弃", "失败可观测"], boundaries: ["不重定向到更晚轮次", "不永久改变人格或议程"],
    inputs: ["Supervision Checkpoint", "Latest Started Turn"], outputs: ["Applicable Next-turn Directive"], tools: [], evidence: ["lib/supervision-checkpoint-store.ts", "lib/supervision-checkpoint-policy.ts"],
  },
  {
    id: "atmosphere_store", index: "S5", category: "state", name: "对话氛围状态", shortName: "氛围状态", kind: "独立视觉状态", status: "live",
    execution: "线程内 localStorage", api: "由 /api/atmosphere-observation 返回",
    summary: "保存验证过的氛围事件、当前视觉参数、用户接受/拒绝反馈与降级诊断。",
    responsibility: ["事件去重与新旧判断", "淡入/保留/撤下", "反馈与诊断"], boundaries: ["不写回正式画布", "旧事件不能覆盖新事件"],
    inputs: ["Verified Atmosphere Event"], outputs: ["CSS Visual State", "Atmosphere Inspector"], tools: [], evidence: ["lib/atmosphere-ui.ts", "app/page.tsx"],
  },
  {
    id: "runtime_ledger", index: "S6", category: "state", name: "系统运行账本", shortName: "运行账本", kind: "浏览器 IndexedDB", status: "live",
    execution: "用户浏览器", api: "无模型读取权限",
    summary: "按架构节点记录每轮 Agent、确定性装置、工具、状态前后、错误与耗时，为迭代复现和后续 Agent 评估提供证据。",
    responsibility: ["Architecture-linked runtime trace", "失败阶段定位", "Agent 协同证据", "评估指标原始事件", "保留与导出策略"], boundaries: ["不记录模型隐藏思维过程", "不进入任何 Agent 上下文", "只在当前浏览器可见", "当前不是后端监控或绩效评分系统"],
    inputs: ["Runtime Events", "Tool Traces", "State Diffs", "Diagnostics"], outputs: ["Runtime Turn Records"], tools: [], evidence: ["lib/debug-log-client.ts", "lib/debug-log.ts", "app/runtime-log/"],
  },
  {
    id: "image_assets", index: "S7", category: "state", name: "本地意象图资产库", shortName: "图片资产", kind: "浏览器 IndexedDB", status: "local_only",
    execution: "用户浏览器", api: "由本地生图响应写入",
    summary: "保存已经下载并验证的 PNG/JPEG Blob，消息中只保存 assetId 与脱敏元数据。",
    responsibility: ["图片 Blob 持久化", "随对话删除关联资产", "文件类型转换"], boundaries: ["不上传到 R2", "只存在生成它的浏览器"],
    inputs: ["Validated Image Bytes"], outputs: ["Generated Image Asset"], tools: [], evidence: ["lib/generated-image-assets.ts", "app/page.tsx"],
  },
  {
    id: "model_gateway", index: "I1", category: "infrastructure", name: "模型网关与协议适配器", shortName: "模型网关", kind: "服务端连接层", status: "live",
    execution: "Cloudflare Worker", api: "OpenAI-compatible HTTPS",
    summary: "为三个主模型角色和氛围 Agent 解析服务端配置、隐藏密钥、统一请求头，并适配 TokenHub、DeepSeek 与 Dots 工具协议差异及原生 Tool codec 波动。",
    responsibility: ["服务端密钥隔离", "provider/model/baseUrl 解析", "thinking 控制", "精简强制工具 Schema", "原生 Tool 与纯 JSON 兼容通道切换", "Dots 工具参数适配"], boundaries: ["浏览器只看到脱敏状态", "显式覆盖配置不能继承服务器密钥", "兼容通道仍执行同一参数与证据校验"],
    inputs: ["Environment Bindings", "Agent Request"], outputs: ["Provider-compatible Request"], tools: [], evidence: ["lib/model-gateway.ts", "lib/dots-tool-adapter.ts", "lib/model-tool-arguments.ts"],
  },
  {
    id: "worker_api", index: "I2", category: "infrastructure", name: "Server API / BFF 边界", shortName: "API 边界", kind: "Next App Router Route Handlers", status: "live",
    execution: "Cloudflare Worker ESM", api: "9 个站内 HTTP 路由",
    summary: "承载四个 Agent、模型状态、氛围、生图与运行架构状态；对请求体大小、超时、工具协议和错误消息做统一边界控制。",
    responsibility: ["密钥只在服务端", "请求清洗与超时", "错误码与脱敏诊断", "Provider fetch"], boundaries: ["没有 D1/R2 绑定", "客户端仍拥有会话编排与正式状态"],
    inputs: ["Browser HTTPS Requests"], outputs: ["Sanitized JSON Responses"], tools: [], evidence: ["app/api/", "vite.config.ts"],
  },
  {
    id: "sites_runtime", index: "I3", category: "infrastructure", name: "Web 运行与发布平台", shortName: "部署平台", kind: "Vinext + Vite + Cloudflare Workers", status: "live",
    execution: "OpenAI Sites 生产部署", api: "Cloudflare Worker + 静态资产",
    summary: "Next.js App Router 经 Vinext/Vite 构建为 Worker-compatible ESM，静态资源与服务端路由同站发布。",
    responsibility: ["SSR/RSC 与前端静态资产", "Worker 部署", "生产环境变量", "公开评审 URL"], boundaries: ["当前无账户认证", "没有服务器数据库或对象存储"],
    inputs: ["Validated Git Commit", "Production Env"], outputs: ["Public Demo Site"], tools: [], evidence: ["package.json", "vite.config.ts", ".openai/hosting.json"],
  },
  {
    id: "qa_pipeline", index: "I4", category: "infrastructure", name: "测试、知识校验与评估流水线", shortName: "质量流水线", kind: "Node Test + ESLint + Build Gates", status: "governance",
    execution: "本地/CI 可执行", api: "不进入用户运行时",
    summary: "构建前校验来源卡和知识编译；测试覆盖 22 项界面/纯函数与 141 项服务端/产品行为，共 163 项，并验证生产构建。",
    responsibility: ["回归测试", "协议失败与降级测试", "知识渠道校验", "架构消融与模型评估脚本"], boundaries: ["通过测试不等同于临床有效性", "专业知识发布仍需要人工审核"],
    inputs: ["Source", "Fixtures", "Knowledge Cards"], outputs: ["Build Artifact", "Test Report", "Evaluation Results"], tools: [], evidence: ["tests/", "scripts/", "package.json"],
  },
];

export const architectureEdges: ArchitectureEdge[] = [
  { from: "workspace_store", to: "turn_runtime", mode: "state", contract: "恢复当前 conversationId 的完整线程快照" },
  { from: "turn_runtime", to: "context_manager", mode: "sync", contract: "每轮先生成版本化 Context Packet" },
  { from: "context_manager", to: "consultant_agent", mode: "read_only", contract: "提供最近消息、历史证据与语义线程" },
  { from: "turn_runtime", to: "worksheet_agent", mode: "sync", contract: "主 Agent 前等待最新工作表增量" },
  { from: "worksheet_agent", to: "worksheet_tool", mode: "validation", contract: "forced tool 输出纯结构化更新" },
  { from: "worksheet_tool", to: "worksheet_store", mode: "state", contract: "清洗后提升 revision 并保存" },
  { from: "worksheet_store", to: "consultant_agent", mode: "read_only", contract: "偶数轮或整理轮提供受控快照" },
  { from: "turn_runtime", to: "atmosphere_agent", mode: "async", contract: "发出旁路观察，不等待其返回" },
  { from: "atmosphere_agent", to: "atmosphere_tools", mode: "validation", contract: "查询后才能发出允许编码" },
  { from: "ontology", to: "atmosphere_tools", mode: "read_only", contract: "提供本地码本与固定颜色" },
  { from: "atmosphere_tools", to: "atmosphere_store", mode: "state", contract: "只写独立视觉事件" },
  { from: "atmosphere_store", to: "turn_runtime", mode: "async", contract: "异步更新界面环境，不改主回复" },
  { from: "turn_runtime", to: "safety_gate", mode: "sync", contract: "模型调用前检查明确即时风险" },
  { from: "turn_runtime", to: "boundary_router", mode: "sync", contract: "模型调用前完成材料与职能分流" },
  { from: "safety_gate", to: "consultant_agent", mode: "validation", contract: "必要时旁路并暂停普通咨询" },
  { from: "boundary_router", to: "consultant_agent", mode: "validation", contract: "只把允许材料送入咨询师" },
  { from: "turn_runtime", to: "semantic_agenda", mode: "state", contract: "维护用户意图与话题连续性" },
  { from: "semantic_agenda", to: "consultant_agent", mode: "read_only", contract: "作为状态上下文而非强制脚本" },
  { from: "skill_charter", to: "consultant_agent", mode: "read_only", contract: "提供稳定角色、能力与表达边界" },
  { from: "turn_runtime", to: "consultant_agent", mode: "sync", contract: "主链请求；用户回复等待它完成" },
  { from: "consultant_agent", to: "consultant_controls", mode: "sync", contract: "普通轮只开放受限控制工具" },
  { from: "consultant_controls", to: "supervisor_agent", mode: "sync", contract: "边界含混时同轮请示" },
  { from: "consultant_controls", to: "canvas_inquiry", mode: "validation", contract: "经原话验证后建立整理信号" },
  { from: "canvas_inquiry", to: "consultant_agent", mode: "state", contract: "锁定质疑焦点并限制工具" },
  { from: "canvas_inquiry", to: "canvas_toolchain", mode: "sync", contract: "共识或用户结束后触发隐藏 checkpoint" },
  { from: "turn_runtime", to: "canvas_toolchain", mode: "sync", contract: "整理/结束轮执行完整审计" },
  { from: "ontology", to: "canvas_toolchain", mode: "read_only", contract: "提供候选、边界和理论规则" },
  { from: "canvas_toolchain", to: "evidence_guard", mode: "validation", contract: "所有选择与总结先做证据校验" },
  { from: "evidence_guard", to: "canvas_store", mode: "state", contract: "只有验证后的 changes 可以应用" },
  { from: "canvas_store", to: "context_manager", mode: "read_only", contract: "当前画布作为上下文快照" },
  { from: "consultant_agent", to: "response_guard", mode: "validation", contract: "用户可见前检查风格、语义与协议" },
  { from: "response_guard", to: "turn_runtime", mode: "sync", contract: "返回最终回复与质量诊断" },
  { from: "turn_runtime", to: "supervision_scheduler", mode: "async", contract: "主回复完成后判断是否调度" },
  { from: "supervision_scheduler", to: "supervisor_agent", mode: "async", contract: "提交未审阅已完成轮次" },
  { from: "supervisor_agent", to: "supervision_tools", mode: "validation", contract: "强制提交白名单审阅/决定" },
  { from: "supervision_tools", to: "supervision_store", mode: "state", contract: "只保存可验证的版本化检查点" },
  { from: "supervision_store", to: "consultant_agent", mode: "read_only", contract: "只对紧接下一轮提供一次性 directive" },
  { from: "canvas_store", to: "image_service", mode: "read_only", contract: "只交接用户选择的正式 code" },
  { from: "ontology", to: "image_service", mode: "read_only", contract: "服务端重建标签、颜色与 Prompt" },
  { from: "image_service", to: "image_assets", mode: "state", contract: "本地验证后保存图片 Blob" },
  { from: "turn_runtime", to: "runtime_ledger", mode: "async", contract: "按同一 turnId 汇集 Agent、装置、状态前后、轨迹与错误" },
  { from: "consultant_agent", to: "model_gateway", mode: "sync", contract: "服务端模型请求与工具调用" },
  { from: "worksheet_agent", to: "model_gateway", mode: "sync", contract: "服务端模型请求与 forced tool" },
  { from: "supervisor_agent", to: "model_gateway", mode: "sync", contract: "服务端模型请求与决策工具" },
  { from: "atmosphere_agent", to: "model_gateway", mode: "sync", contract: "服务端模型请求与工具循环" },
  { from: "worker_api", to: "model_gateway", mode: "deployment", contract: "密钥和 Provider fetch 保持在 Worker 内" },
  { from: "worker_api", to: "sites_runtime", mode: "deployment", contract: "Route Handlers 与静态资产同站部署" },
  { from: "qa_pipeline", to: "worker_api", mode: "validation", contract: "测试、构建和协议门验证发布物" },
  { from: "knowledge_gate", to: "skill_charter", mode: "validation", contract: "仅批准规则进入运行技能包" },
  { from: "knowledge_gate", to: "qa_pipeline", mode: "validation", contract: "来源卡与案例先通过离线校验" },
];

export const collaborationScenarios = [
  {
    id: "ordinary",
    label: "普通对话轮",
    description: "追求低延迟：记录表同步完成，氛围与事后督察走旁路，用户只等待咨询师主链。",
    steps: [
      ["01", "轮次编排", "建立 turnId、上下文版本与用户消息", "同步"],
      ["02", "记录表 Agent", "先更新结构化证据；失败时确定性降级", "等待"],
      ["03", "氛围观察 Agent", "启动独立观察；不阻塞主回复", "异步"],
      ["04", "安全门 + 边界路由", "模型前完成即时风险和职能分流", "本地"],
      ["05", "咨询师 Agent", "读取上下文；偶数轮可读工作表；生成回应或控制工具", "等待"],
      ["06", "表达与协议守卫", "检查问句、风格、语义漂移和工具协议", "本地/有限重写"],
      ["07", "用户看到回复", "气泡渐进展示，主链本轮完成", "可见"],
      ["08", "事后督察 + 运行账本", "按事件/间隔异步审阅；结果和时效证据回写同一 turnId", "异步"],
    ],
  },
  {
    id: "checkpoint",
    label: "画布整理轮",
    description: "追求可审计：使用完整历史和旧画布，四段工具链逐项决定 select/remove/abstain。",
    steps: [
      ["01", "上下文管理器", "切换 fullHistory，排除图片与控制消息的证据权威", "同步"],
      ["02", "记录表快照", "交接所有 active 用户引文、候选与修订", "等待"],
      ["03", "record_emotion_clues", "拆分情境、线索、修正与证据范围", "工具"],
      ["04", "search_emotion_codebook", "从 173 项本体检索官方候选和相近项边界", "本地检索"],
      ["05", "select_theory_codes", "精简 Schema、低随机性重试；必要时切换纯 JSON 参数通道", "工具/兼容"],
      ["06", "证据写入守卫", "验证引文与候选；协议仍失败时只接受唯一原词匹配，其余留空", "本地"],
      ["07", "compose_emotion_summary", "生成受证据约束的结构化总结", "工具"],
      ["08", "画布版本提交", "旧画布标记 outdated，新画布进入聊天与线程状态", "状态"],
      ["09", "画布氛围观察 + 督察", "对提交结果做独立视觉观察和事后审阅", "异步"],
    ],
  },
  {
    id: "correction",
    label: "词条修正轮",
    description: "追求可纠正：先锁定单一词条达成证据化共识，再自动重跑完整画布审计。",
    steps: [
      ["01", "用户点击词条", "建立 Canvas Inquiry，保留原 code、rationale 与引文", "交互"],
      ["02", "咨询师 Agent", "只讨论该词条；可用工具收缩为共识标记/边界请示", "等待"],
      ["03", "mark_canvas_inquiry_ready", "提交 retain/remove/replace/supplement 与用户原话", "工具"],
      ["04", "服务端共识验证", "处理方向有效且引文确实来自用户时才接受", "本地"],
      ["05", "双触发协调器", "有效共识自动更新；用户点结束也可主动触发", "状态"],
      ["06", "隐藏 checkpoint", "不显示伪用户气泡、不污染工作表证据", "同步"],
      ["07", "正式画布四段工具链", "在旧画布基础上重审；不足则保留或留空", "工具"],
      ["08", "版本化展示", "旧版本保留，新版本成为 current，Inquiry 关闭", "状态"],
    ],
  },
] as const;

export const technologyStack = [
  { layer: "产品界面", current: "Next.js 16 App Router · React 19 · TypeScript 5.9", purpose: "一个公开 Demo 同时承载对话、画布、架构、PRD 和运行证据台。", boundary: "当前没有账户体系；评审访问为公开只读产品入口。" },
  { layer: "构建与运行", current: "Vinext 0.0.50 · Vite 8 · Cloudflare Workers ESM", purpose: "把 Next/RSC 与 Route Handlers 构建成边缘 Worker 可运行产物。", boundary: "这是 Worker Runtime，不依赖长连接进程或本地 Node 服务器。" },
  { layer: "Agent 模型连接", current: "OpenAI-compatible Chat Completions · Tencent TokenHub hy3 · Function Calling", purpose: "四个 Agent 共享协议但隔离职责、Prompt、工具和输出合同。", boundary: "多 Agent 不等于多模型；当前均接入 hy3，后续可按评测结果做模型路由。" },
  { layer: "模型协议适配", current: "服务端 Gateway · TokenHub/DeepSeek/Dots 兼容 · Forced Tool/JSON 双通道", purpose: "隐藏密钥，并用精简 Schema、低随机性重试和同轮兼容通道吸收 Provider 协议波动。", boundary: "只有服务端环境持有密钥；双通道共享同一参数、候选白名单与证据校验。" },
  { layer: "知识与确定性能力", current: "JSON 六层本体 173 项 · 本地检索 · Charter/Skill · Evidence Guards", purpose: "把知识、证据与写入规则放在模型之外，降低幻觉直接落库的风险。", boundary: "83 张专业来源卡仍受审核门控制，未批准内容不进入 runtime。" },
  { layer: "状态与存储", current: "localStorage 对话工作区 · IndexedDB 运行日志/图片资产", purpose: "适合无登录、强调本机隔离的招聘 Demo，部署成本低且隐私边界清晰。", boundary: "没有后端会话数据库、跨设备同步、D1 或 R2；这是已知 MVP 边界。" },
  { layer: "图像能力", current: "Tencent Hunyuan Image v3 · 受控 Prompt Builder · 文件签名/域名校验", purpose: "从用户选择的正式编码生成意象图，不开放自由 Prompt。", boundary: "当前代码只允许 localhost POST；公共评审站未开放生成，只展示设计与状态。" },
  { layer: "可观测与质量", current: "IndexedDB Turn Ledger · Node Test · ESLint · Knowledge Compile · Production Build", purpose: "让每轮模型、工具、状态、错误和异步督察可追踪，并在发布前回归。", boundary: "自动测试验证软件合同，不替代临床、安全或真实用户有效性研究。" },
] as const;

export const productionEvolution = [
  ["当前 MVP", "浏览器拥有流程与状态", "最快验证多 Agent 交互和可纠正画布", "公开 Demo 已实现"],
  ["Beta", "服务端会话存储 + 身份隔离", "跨设备恢复、权限、审计与数据生命周期", "优先补 D1/Postgres、Auth、加密"],
  ["Workflow", "服务端持久化编排 + Queue", "异步督察/氛围可重试、幂等和故障恢复", "将客户端总控迁至 Durable Workflow"],
  ["Production", "模型路由 + 评测与灰度", "按任务选择模型、成本/时延/质量可度量", "接入离线评测、在线指标和版本回滚"],
] as const;
