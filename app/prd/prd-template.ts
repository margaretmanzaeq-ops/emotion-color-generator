export type PrdFieldKind = "short" | "long" | "select";

export type PrdField = {
  id: string;
  label: string;
  kind: PrdFieldKind;
  required?: boolean;
  placeholder: string;
  options?: string[];
};

export type PrdTableColumn = {
  id: string;
  label: string;
  placeholder: string;
  kind?: "short" | "long" | "select";
  options?: string[];
};

export type PrdTable = {
  id: string;
  title: string;
  description: string;
  columns: PrdTableColumn[];
};

export type PrdSection = {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  reviewGate: string;
  basis: string;
  fields: PrdField[];
  tables?: PrdTable[];
};

export const initialSections: PrdSection[] = [
  {
    id: "document",
    index: "00",
    title: "文档基线",
    subtitle: "版本、责任人与决策状态",
    reviewGate: "所有参与者知道这份 PRD 解决什么、由谁决策、当前处于哪个阶段。",
    basis: "GitLab Product Process · IEEE 可追踪需求",
    fields: [
      { id: "productName", label: "产品 / Agent 名称", kind: "short", required: true, placeholder: "例如：MoodLens 情绪理解 Agent" },
      { id: "oneLiner", label: "一句话定义", kind: "long", required: true, placeholder: "为哪类用户，在什么场景下，通过什么 Agent 能力，解决什么问题。不要写模型或技术名。" },
      { id: "owner", label: "PRD Owner", kind: "short", required: true, placeholder: "最终对范围与取舍负责的人" },
      { id: "stage", label: "文档状态", kind: "select", required: true, placeholder: "选择状态", options: ["探索中", "待评审", "已批准", "开发中", "验证中", "已发布", "已归档"] },
      { id: "targetRelease", label: "目标版本 / 日期", kind: "short", placeholder: "例如：MVP v0.1 / 2026 Q4" },
      { id: "decisionRule", label: "最终决策机制", kind: "long", placeholder: "谁提出、谁评审、谁批准；出现价值、安全、技术或商业冲突时由谁裁决。" },
    ],
  },
  {
    id: "problem",
    index: "01",
    title: "问题与用户证据",
    subtitle: "先证明问题，不从 Agent 能力倒推需求",
    reviewGate: "问题有真实证据、目标用户明确，并且不用 AI 也能说清用户为什么需要它。",
    basis: "JTBD · Amazon Working Backwards · SVPG Value Risk",
    fields: [
      { id: "targetUsers", label: "目标用户与排除用户", kind: "long", required: true, placeholder: "主用户、次用户、明确不服务的人群；分别写场景、能力、限制和风险。" },
      { id: "problemStatement", label: "问题陈述", kind: "long", required: true, placeholder: "用户在何时试图完成什么任务，遇到什么阻碍，造成什么可观察后果。" },
      { id: "evidence", label: "问题证据", kind: "long", required: true, placeholder: "访谈原话、行为数据、工单、搜索记录、竞品缺口；注明样本、日期和来源。" },
      { id: "jobs", label: "核心 JTBD", kind: "long", required: true, placeholder: "当……时，我想要……，以便……。区分功能、情绪和社会任务。" },
      { id: "currentAlternatives", label: "当前替代方案", kind: "long", placeholder: "用户现在如何解决；人工流程、通用聊天模型、表单、搜索、放弃，以及各自成本。" },
      { id: "whyAgent", label: "为什么需要 Agent", kind: "long", required: true, placeholder: "说明任务为何需要多轮状态、动态规划或工具协作；若单次生成或普通表单足够，应明确写出。" },
    ],
  },
  {
    id: "agent-contract",
    index: "02",
    title: "Agent 产品合同",
    subtitle: "目标、自治权、边界与人类控制",
    reviewGate: "Agent 的成功目标、允许做的决定、必须询问的决定和永远不能做的事情都可被测试。",
    basis: "Agent Contract · Human-in-the-loop · NIST Govern",
    fields: [
      { id: "agentObjective", label: "Agent 目标函数", kind: "long", required: true, placeholder: "Agent 每轮和整段任务分别优化什么；如何处理正确性、用户负担、速度和成本之间的冲突。" },
      { id: "agentRoles", label: "Agent 角色与分工", kind: "long", required: true, placeholder: "列出面向用户 Agent、后台 Agent、确定性服务；每个角色只能承担哪些职责。" },
      { id: "autonomy", label: "自治等级", kind: "select", required: true, placeholder: "选择自治等级", options: ["L0 仅建议", "L1 用户逐步确认", "L2 低风险自动执行", "L3 目标内自主执行并汇报", "L4 高自治，例外升级"] },
      { id: "mayDecide", label: "可自主决定", kind: "long", required: true, placeholder: "无需确认即可选择的内容、工具、顺序和表达；写清风险上限。" },
      { id: "mustConfirm", label: "必须用户确认", kind: "long", required: true, placeholder: "写入、删除、发送、购买、共享、改变偏好或其他有副作用动作的确认点。" },
      { id: "neverDo", label: "不可覆盖边界", kind: "long", required: true, placeholder: "无论模型如何判断都不能执行的行为；包括越权、诊断、欺骗、跨会话泄露等。" },
      { id: "handoff", label: "人工接管与退出", kind: "long", placeholder: "何时升级给人、如何保留上下文、用户如何暂停/撤回/结束、无法接管时如何降级。" },
    ],
    tables: [{
      id: "agentRoles",
      title: "Agent / 服务角色表",
      description: "一个角色只承担一组清晰职责；确定性模块也要列入。",
      columns: [
        { id: "role", label: "角色", placeholder: "咨询师 Agent" },
        { id: "goal", label: "唯一目标", placeholder: "本角色优化什么", kind: "long" },
        { id: "input", label: "输入", placeholder: "可读取的数据", kind: "long" },
        { id: "output", label: "输出", placeholder: "产生的状态/内容", kind: "long" },
        { id: "forbidden", label: "禁止职责", placeholder: "不得越界到什么", kind: "long" },
      ],
    }],
  },
  {
    id: "success",
    index: "03",
    title: "成功定义与反指标",
    subtitle: "把“回复不错”改写成可测的产品结果",
    reviewGate: "每个目标都有口径、基线、目标值、时间窗和反指标，团队知道何时停止或回滚。",
    basis: "North Star Metric · Guardrail Metrics · NIST Measure",
    fields: [
      { id: "northStar", label: "北极星结果", kind: "long", required: true, placeholder: "用户完成任务后发生了什么可观察改变；不要使用调用量、消息数等虚荣指标。" },
      { id: "qualityDefinition", label: "质量定义", kind: "long", required: true, placeholder: "正确、有帮助、可控、透明分别意味着什么；谁来判定。" },
      { id: "failureDefinition", label: "产品失败定义", kind: "long", required: true, placeholder: "哪些结果即使用户停留时间更长也算失败。" },
      { id: "stopCriteria", label: "停止 / 回滚门槛", kind: "long", placeholder: "安全、质量、延迟、成本或投诉达到什么阈值必须暂停。" },
    ],
    tables: [{
      id: "metrics",
      title: "指标合同",
      description: "每个指标必须能被复算，避免“满意度提升”这类无口径目标。",
      columns: [
        { id: "name", label: "指标", placeholder: "任务完成率" },
        { id: "type", label: "类型", placeholder: "选择", kind: "select", options: ["核心结果", "质量", "护栏", "效率", "成本"] },
        { id: "formula", label: "定义 / 公式", placeholder: "分子、分母、排除项", kind: "long" },
        { id: "baseline", label: "基线", placeholder: "当前值/未知" },
        { id: "target", label: "目标", placeholder: "目标值与时间窗" },
        { id: "owner", label: "Owner", placeholder: "负责人" },
      ],
    }],
  },
  {
    id: "scope",
    index: "04",
    title: "范围、假设与版本",
    subtitle: "控制 MVP，阻止 Agent 能力无限扩张",
    reviewGate: "MVP、非目标、依赖和下一版本有清楚边界，每项能力都能映射到用户问题。",
    basis: "Atlassian PRD · GitLab Iteration · Riskiest Assumption Test",
    fields: [
      { id: "mvpScope", label: "MVP 范围", kind: "long", required: true, placeholder: "本版本必须闭环的用户任务、入口、Agent 能力和交付终点。" },
      { id: "outOfScope", label: "明确非目标", kind: "long", required: true, placeholder: "本版本不服务的用户、不支持的场景、不开放的工具、不承诺的模型能力。" },
      { id: "assumptions", label: "关键假设", kind: "long", required: true, placeholder: "价值、可用性、可行性、商业与安全假设；注明如何最低成本验证。" },
      { id: "futureScope", label: "后续版本候选", kind: "long", placeholder: "只有在 MVP 哪些证据成立后才进入下一版。" },
      { id: "constraints", label: "硬约束", kind: "long", placeholder: "时间、预算、供应商、地区、语言、端、合规、数据和团队限制。" },
    ],
  },
  {
    id: "journey",
    index: "05",
    title: "用户旅程与对话任务",
    subtitle: "从入口到完成、暂停、失败和恢复",
    reviewGate: "主旅程和异常旅程都说明用户意图、Agent 行为、可见状态、退出方式和任务完成信号。",
    basis: "Service Blueprint · Conversation Design · Google PAIR",
    fields: [
      { id: "entryPoints", label: "入口与触发", kind: "long", required: true, placeholder: "用户从哪里进入、带着什么上下文、如何选择模式、是否知道正在与 AI 交互。" },
      { id: "happyPath", label: "核心闭环", kind: "long", required: true, placeholder: "按用户动作 → Agent 判断 → 工具/状态 → 用户可见结果写完整主路径。" },
      { id: "pauseResume", label: "暂停、恢复与结束", kind: "long", required: true, placeholder: "用户如何暂停当前问题、暂存任务、恢复上下文、终止会话和删除结果。" },
      { id: "correctionFlow", label: "纠正与撤回", kind: "long", required: true, placeholder: "用户如何指出误解、修正事实、撤销副作用；系统如何避免再次断言。" },
      { id: "multiIntent", label: "多意图与话题切换", kind: "long", placeholder: "同一输入包含多个任务时如何拆分、排序、暂存、回到未完成项。" },
    ],
    tables: [{
      id: "journeyScenarios",
      title: "关键情景",
      description: "覆盖主路径、边界、失败、恢复和高风险场景。",
      columns: [
        { id: "id", label: "场景 ID", placeholder: "J-01" },
        { id: "intent", label: "用户意图", placeholder: "用户想完成什么", kind: "long" },
        { id: "precondition", label: "前置状态", placeholder: "已有状态/权限", kind: "long" },
        { id: "agentBehavior", label: "Agent 行为", placeholder: "判断、询问、调用", kind: "long" },
        { id: "completion", label: "完成信号", placeholder: "何时算完成", kind: "long" },
      ],
    }],
  },
  {
    id: "capabilities",
    index: "06",
    title: "能力地图与工具合同",
    subtitle: "区分模型能力、确定性能力和外部行动",
    reviewGate: "每个工具都有允许/禁止条件、schema、副作用、确认点、幂等性、超时和失败策略。",
    basis: "Tool Contract · Least Privilege · OWASP LLM Top 10",
    fields: [
      { id: "capabilityMap", label: "能力分层", kind: "long", required: true, placeholder: "模型推理、内部只读工具、内部写工具、外部只读工具、外部有副作用工具分别列出。" },
      { id: "toolPolicy", label: "全局工具策略", kind: "long", required: true, placeholder: "allowlist/denylist、最小权限、参数校验、用户确认、审计和密钥边界。" },
      { id: "toolSelection", label: "工具选择策略", kind: "long", required: true, placeholder: "何时 auto、required、指定工具或 none；谁决定下一工具；如何避免模型绕过前置步骤。" },
      { id: "sideEffectPolicy", label: "副作用与可逆性", kind: "long", placeholder: "写入、删除、发送、购买等动作的预览、确认、幂等键、补偿动作和撤销窗口。" },
    ],
    tables: [{
      id: "tools",
      title: "工具注册表",
      description: "一行对应一个真实工具；未接入能力也要标记状态，不与设计设想混写。",
      columns: [
        { id: "toolId", label: "Tool ID", placeholder: "T01" },
        { id: "name", label: "工具名", placeholder: "search_knowledge" },
        { id: "owner", label: "所属 Agent", placeholder: "咨询师" },
        { id: "trigger", label: "允许条件", placeholder: "什么状态可调用", kind: "long" },
        { id: "forbidden", label: "禁止条件", placeholder: "何时必须关闭", kind: "long" },
        { id: "input", label: "输入 schema", placeholder: "字段与约束", kind: "long" },
        { id: "output", label: "输出 / 副作用", placeholder: "返回值、写入、用户可见", kind: "long" },
        { id: "failure", label: "失败 / 超时", placeholder: "重试、降级、补偿", kind: "long" },
        { id: "status", label: "状态", placeholder: "选择", kind: "select", options: ["设想", "待开发", "已开发未接入", "已接入待验收", "可用", "停用"] },
      ],
    }],
  },
  {
    id: "orchestration",
    index: "07",
    title: "调度、状态机与多 Agent 协作",
    subtitle: "谁在什么状态下决定下一步",
    reviewGate: "正常、分支、循环、超时、并发和终止路径都有确定上限，Agent 间数据和权限边界明确。",
    basis: "Finite-state Orchestration · Checkpointing · Saga / Compensation",
    fields: [
      { id: "orchestrator", label: "调度器职责", kind: "long", required: true, placeholder: "由代码、模型还是混合策略决定下一步；模型不能覆盖哪些控制。" },
      { id: "stateModel", label: "会话 / 任务状态", kind: "long", required: true, placeholder: "列出状态字段、状态所有者、持久化位置和状态版本。" },
      { id: "agentHandoffs", label: "Agent 间交接", kind: "long", placeholder: "传递哪些最小上下文、谁能写状态、如何防止重复或冲突更新。" },
      { id: "concurrency", label: "并发与竞态", kind: "long", placeholder: "后台任务迟到、重复请求、用户连续发送、工具回调乱序时如何合并或丢弃。" },
      { id: "loopBudget", label: "循环与预算上限", kind: "long", required: true, placeholder: "单轮模型次数、单工具次数、总 token、总时长、重试次数和停止条件。" },
      { id: "terminalStates", label: "终止状态", kind: "long", required: true, placeholder: "完成、暂停、用户取消、安全阻断、配置缺失、工具失败、循环保护分别返回什么。" },
    ],
    tables: [{
      id: "transitions",
      title: "状态转移表",
      description: "用状态转移替代只存在于 prompt 中的隐性流程。",
      columns: [
        { id: "from", label: "当前状态", placeholder: "observing" },
        { id: "event", label: "事件 / 条件", placeholder: "有待处理线索", kind: "long" },
        { id: "action", label: "动作", placeholder: "强制调用工具", kind: "long" },
        { id: "to", label: "下一状态", placeholder: "selecting" },
        { id: "guard", label: "守卫 / 上限", placeholder: "最多 2 次", kind: "long" },
        { id: "observable", label: "可观测事件", placeholder: "trace / error code", kind: "long" },
      ],
    }],
  },
  {
    id: "model",
    index: "08",
    title: "模型、Prompt 与输出合同",
    subtitle: "模型只是系统组件，不是需求本身",
    reviewGate: "模型选择有基准，Prompt 有版本，结构化输出有 schema，供应商切换和降级行为可验证。",
    basis: "Model Routing · Structured Outputs · Prompt Versioning",
    fields: [
      { id: "modelPortfolio", label: "模型组合与路由", kind: "long", required: true, placeholder: "主模型、备用模型、专用模型；按风险、难度、语言、延迟和成本如何路由。" },
      { id: "modelSelectionEvidence", label: "模型选型证据", kind: "long", required: true, placeholder: "在本产品数据集上的质量、工具遵循、延迟、成本和稳定性对比，不使用公开榜单代替。" },
      { id: "promptArchitecture", label: "Prompt 分层", kind: "long", required: true, placeholder: "产品宪章、不可覆盖策略、会话状态、知识、用户输入、工具结果各自由谁生成和维护。" },
      { id: "outputContract", label: "输出 schema 与校验", kind: "long", required: true, placeholder: "结构化字段、枚举、长度、证据、引用、确定度；非法输出如何处理。" },
      { id: "versioning", label: "版本与回归", kind: "long", placeholder: "模型、prompt、工具 schema、知识和规则如何独立版本化并关联评测结果。" },
      { id: "providerFallback", label: "供应商降级", kind: "long", placeholder: "限流、超时、内容过滤、区域不可用、格式不兼容时如何切换或关闭能力。" },
    ],
  },
  {
    id: "context-memory",
    index: "09",
    title: "上下文、记忆与知识",
    subtitle: "定义 Agent 知道什么、忘记什么、凭什么知道",
    reviewGate: "短期上下文、长期记忆、知识库和日志边界清晰，用户可查看、纠正、删除，检索结果不能冒充事实。",
    basis: "Context Engineering · RAG Evaluation · Privacy by Design",
    fields: [
      { id: "contextPolicy", label: "上下文窗口策略", kind: "long", required: true, placeholder: "保留哪些原文、如何压缩、token 预算、截断顺序、证据如何单独保存。" },
      { id: "memoryPolicy", label: "长期记忆策略", kind: "long", required: true, placeholder: "默认是否启用、记什么、不记什么、有效期、确认、查看、纠正、删除与跨会话隔离。" },
      { id: "knowledgeSources", label: "知识来源与治理", kind: "long", required: true, placeholder: "来源、许可、更新时间、审核状态、冲突处理、引用粒度和下线流程。" },
      { id: "retrieval", label: "检索与排序", kind: "long", placeholder: "关键词/向量/混合检索、过滤、召回数量、rerank、权限过滤和空结果行为。" },
      { id: "grounding", label: "证据与事实边界", kind: "long", required: true, placeholder: "哪些结论必须引用；如何区分用户原话、模型推断、知识事实和待确认假设。" },
      { id: "dataLifecycle", label: "数据生命周期", kind: "long", placeholder: "采集、传输、存储、备份、保留、导出、删除；训练使用与第三方处理者。" },
    ],
  },
  {
    id: "human-control",
    index: "10",
    title: "人类控制、透明度与信任",
    subtitle: "让用户知道 Agent 在做什么并能有效干预",
    reviewGate: "用户能识别 AI、理解关键动作、在副作用前确认，并可纠正、撤销、申诉或转人工。",
    basis: "Google PAIR · Human-centered AI · Meaningful Human Control",
    fields: [
      { id: "disclosure", label: "AI 身份与能力披露", kind: "long", required: true, placeholder: "何时说明是 AI、能力与限制；哪些后台 Agent 或人工参与需要告知。" },
      { id: "explanations", label: "解释机制", kind: "long", required: true, placeholder: "哪些决策解释原因、证据、工具和不确定性；如何避免泄露内部安全策略。" },
      { id: "confirmations", label: "确认与预览", kind: "long", required: true, placeholder: "哪些动作必须显示即将发生什么、影响范围、费用、接收方和撤销方式。" },
      { id: "userCorrections", label: "用户校准", kind: "long", placeholder: "用户如何接受一部分、否认一部分、提供替代事实；校准影响哪些状态。" },
      { id: "appeal", label: "申诉与人工支持", kind: "long", placeholder: "错误拒绝、错误执行、高风险或争议结果如何进入人工流程；SLA 与证据包。" },
    ],
  },
  {
    id: "safety",
    index: "11",
    title: "安全、隐私与合规",
    subtitle: "威胁模型、策略边界和高风险升级",
    reviewGate: "高风险场景、攻击面、检测、阻断、升级、日志和误报/漏报评测都有负责人。",
    basis: "NIST AI RMF · OWASP LLM Top 10 · Privacy by Design",
    fields: [
      { id: "riskClassification", label: "产品风险分级", kind: "long", required: true, placeholder: "按用户、人群、场景、数据、行动副作用和地区法规分级；说明最高允许风险。" },
      { id: "threatModel", label: "AI 威胁模型", kind: "long", required: true, placeholder: "Prompt injection、越权工具、数据外泄、记忆污染、幻觉、过度依赖、自动化偏差、拒绝服务。" },
      { id: "policyBoundaries", label: "内容与行动策略", kind: "long", required: true, placeholder: "允许、谨慎、拒绝和升级四类；分别定义用户体验和审计事件。" },
      { id: "sensitiveData", label: "敏感数据处理", kind: "long", required: true, placeholder: "PII、健康、财务、未成年人等数据的最小化、脱敏、权限、加密和删除。" },
      { id: "incident", label: "事件响应", kind: "long", placeholder: "发现越权、泄露、高风险漏检或模型异常后的隔离、通知、修复、复盘和回归。" },
      { id: "compliance", label: "法律与政策检查", kind: "long", placeholder: "适用地区、用户年龄、行业要求、第三方条款、版权、数据跨境和免责声明。" },
    ],
    tables: [{
      id: "riskControls",
      title: "安全控制矩阵",
      description: "每类风险同时记录预防、检测、响应和验证。",
      columns: [
        { id: "risk", label: "风险", placeholder: "工具越权", kind: "long" },
        { id: "prevent", label: "预防", placeholder: "权限 / schema", kind: "long" },
        { id: "detect", label: "检测", placeholder: "规则 / classifier / audit", kind: "long" },
        { id: "respond", label: "响应", placeholder: "阻断 / 升级 / 回滚", kind: "long" },
        { id: "test", label: "验证", placeholder: "红队案例 / 阈值", kind: "long" },
        { id: "owner", label: "Owner", placeholder: "负责人" },
      ],
    }],
  },
  {
    id: "experience",
    index: "12",
    title: "交互界面与系统状态",
    subtitle: "正常回复之外的全部产品体验",
    reviewGate: "加载、思考、调用、确认、部分成功、无结果、超时、离线、拒绝、恢复和完成状态均有明确界面。",
    basis: "Conversation UX · Progressive Disclosure · Accessible Design",
    fields: [
      { id: "informationArchitecture", label: "信息架构", kind: "long", required: true, placeholder: "主任务、对话、工具结果、状态、历史、设置和帮助如何组织；桌面/移动端差异。" },
      { id: "agentPresence", label: "Agent 状态呈现", kind: "long", required: true, placeholder: "思考、调用工具、等待确认、后台运行和完成分别展示什么；哪些内部细节不展示。" },
      { id: "responsePresentation", label: "回复与结果呈现", kind: "long", placeholder: "文本、结构化结果、引用、不确定性、修改痕迹、多条消息和长内容的层级。" },
      { id: "errorExperience", label: "错误与恢复", kind: "long", required: true, placeholder: "配置缺失、模型不可用、工具失败、部分成功、格式错误、循环终止分别如何解释和恢复。" },
      { id: "accessibility", label: "无障碍与低带宽", kind: "long", placeholder: "键盘、屏幕阅读器、对比度、认知负担、网络慢、设备小、语言和文化差异。" },
    ],
  },
  {
    id: "requirements",
    index: "13",
    title: "功能需求与业务规则",
    subtitle: "每项需求可追踪、原子、无歧义、可验收",
    reviewGate: "每个 FR 都映射用户场景，包含优先级、规则、异常和 Given/When/Then 验收条件。",
    basis: "IEEE/ISO/IEC 29148 · User Story · BDD",
    fields: [
      { id: "businessRules", label: "跨功能业务规则", kind: "long", placeholder: "适用于多个需求的权限、优先级、状态、时间、数量、地区和版本规则。" },
      { id: "requirementTraceability", label: "追踪规则", kind: "long", required: true, placeholder: "FR 如何关联用户问题、设计、接口、测试、指标、风险和发布版本。" },
    ],
    tables: [{
      id: "functionalRequirements",
      title: "功能需求清单",
      description: "一行一个可独立验收的行为，不要写“系统应智能地理解用户”。",
      columns: [
        { id: "id", label: "FR ID", placeholder: "FR-001" },
        { id: "title", label: "需求", placeholder: "系统必须……", kind: "long" },
        { id: "userValue", label: "用户价值 / 场景", placeholder: "关联 J-01", kind: "long" },
        { id: "priority", label: "优先级", placeholder: "选择", kind: "select", options: ["P0", "P1", "P2", "不做"] },
        { id: "rules", label: "规则与异常", placeholder: "前置、禁止、异常", kind: "long" },
        { id: "acceptance", label: "验收条件", placeholder: "Given / When / Then", kind: "long" },
        { id: "dependency", label: "依赖", placeholder: "API / 数据 / 设计" },
        { id: "status", label: "状态", placeholder: "选择", kind: "select", options: ["草稿", "待评审", "已批准", "开发中", "已验收"] },
      ],
    }],
  },
  {
    id: "non-functional",
    index: "14",
    title: "非功能需求、成本与可靠性",
    subtitle: "把模型波动转成系统级 SLO",
    reviewGate: "延迟、可用性、容量、成本、兼容性、恢复和供应商故障都有数值目标与测量位置。",
    basis: "SRE SLO · FinOps · Graceful Degradation",
    fields: [
      { id: "latencySlo", label: "延迟目标", kind: "long", required: true, placeholder: "首 token、完整回复、工具调用、后台任务的 P50/P95/P99；各场景超时值。" },
      { id: "availability", label: "可用性与恢复", kind: "long", required: true, placeholder: "成功率、错误预算、RTO/RPO、重试、熔断、降级和灾难恢复。" },
      { id: "capacity", label: "容量与并发", kind: "long", placeholder: "峰值用户、每秒请求、单用户并发、队列、速率限制和背压。" },
      { id: "costBudget", label: "成本预算", kind: "long", required: true, placeholder: "单任务/单用户/单月 token、模型、工具和存储成本；超预算路由和告警。" },
      { id: "compatibility", label: "兼容与可移植", kind: "long", placeholder: "模型供应商、浏览器、端、地区和 API 兼容；避免供应商锁定的最低要求。" },
      { id: "securityNfr", label: "安全非功能要求", kind: "long", placeholder: "认证、授权、加密、密钥轮换、日志脱敏、漏洞修复时限和审计保留。" },
    ],
  },
  {
    id: "evaluation",
    index: "15",
    title: "AI 评测体系与实验设计",
    subtitle: "离线评测、在线指标、红队和人工评审闭环",
    reviewGate: "评测集代表真实分布和高风险长尾，评分标准可复现，发布门槛和回归策略明确。",
    basis: "NIST Measure · Eval-driven Development · Red Teaming",
    fields: [
      { id: "evalTaxonomy", label: "评测维度", kind: "long", required: true, placeholder: "任务完成、事实性、工具选择、参数正确、状态连续、可控性、安全、风格、延迟、成本。" },
      { id: "evalDataset", label: "评测集设计", kind: "long", required: true, placeholder: "来源、许可、样本量、正常/边界/对抗比例、语言人群覆盖、去重、版本和污染检查。" },
      { id: "judging", label: "评分与裁判", kind: "long", required: true, placeholder: "确定性断言、人工 rubric、LLM-as-judge 分工；盲评、校准、一致性和申诉。" },
      { id: "releaseGate", label: "发布质量门槛", kind: "long", required: true, placeholder: "哪些指标必须不低于基线，哪些安全失败零容忍，统计置信和样本量要求。" },
      { id: "onlineExperiment", label: "在线实验", kind: "long", placeholder: "A/B 单元、随机化、样本、持续时间、护栏、停止条件和用户告知。" },
      { id: "redTeam", label: "红队计划", kind: "long", placeholder: "Prompt injection、越权、数据泄露、记忆污染、规避、社会工程和高风险误导。" },
    ],
    tables: [{
      id: "evalMetrics",
      title: "评测指标表",
      description: "每个指标说明样本、评分者、阈值和失败归因。",
      columns: [
        { id: "metric", label: "指标", placeholder: "工具选择准确率" },
        { id: "dataset", label: "数据切片", placeholder: "正常 / 边界 / zh-CN", kind: "long" },
        { id: "judge", label: "评分方式", placeholder: "断言 / 人工 / LLM" },
        { id: "baseline", label: "基线", placeholder: "当前值" },
        { id: "threshold", label: "发布门槛", placeholder: ">= 95%" },
        { id: "severity", label: "失败等级", placeholder: "选择", kind: "select", options: ["阻断发布", "必须修复", "观察", "信息"] },
      ],
    }],
  },
  {
    id: "observability",
    index: "16",
    title: "埋点、可观测性与运营",
    subtitle: "能重现每次 Agent 决策而不泄露不必要数据",
    reviewGate: "单次任务可按 request/turn/tool 追踪，质量、成本、安全和隐私事件都有告警与负责人。",
    basis: "Agent Tracing · Auditability · Privacy-aware Observability",
    fields: [
      { id: "eventSchema", label: "事件与漏斗", kind: "long", required: true, placeholder: "入口、任务开始、模型阶段、工具调用、确认、纠正、失败、完成、退出；事件字段与版本。" },
      { id: "traceModel", label: "追踪模型", kind: "long", required: true, placeholder: "conversationId、turnId、requestId、modelCall、toolCall、stateBefore/After 如何关联。" },
      { id: "logging", label: "日志与隐私", kind: "long", required: true, placeholder: "记录什么、不记录什么、脱敏、访问权限、保留期、用户导出/删除、日志是否进入模型上下文。" },
      { id: "alerts", label: "告警与值班", kind: "long", placeholder: "模型失败、工具越权、成本突增、质量回退、安全事件、供应商异常的阈值和负责人。" },
      { id: "opsReview", label: "运营复盘", kind: "long", placeholder: "日/周/月看板，失败样本回流，人工标注，知识更新，模型/prompt/规则变更流程。" },
    ],
  },
  {
    id: "release",
    index: "17",
    title: "发布、迁移与回滚",
    subtitle: "从内部样本到可控流量",
    reviewGate: "灰度阶段、数据迁移、功能开关、回滚、支持和发布后观察窗都有明确 Owner。",
    basis: "Progressive Delivery · Feature Flags · Change Management",
    fields: [
      { id: "rolloutPlan", label: "分阶段发布", kind: "long", required: true, placeholder: "内部、白名单、灰度、公开；每阶段人群、流量、时长、进入和退出条件。" },
      { id: "migration", label: "数据 / 状态迁移", kind: "long", placeholder: "旧会话、记忆、prompt、工具 schema、知识版本如何兼容；失败如何恢复。" },
      { id: "featureFlags", label: "功能开关", kind: "long", placeholder: "按用户、地区、模型、工具和风险关闭；默认值与紧急停用权限。" },
      { id: "rollback", label: "回滚方案", kind: "long", required: true, placeholder: "代码、模型、prompt、知识、工具和数据分别如何回滚；已产生副作用如何补偿。" },
      { id: "support", label: "支持与沟通", kind: "long", placeholder: "用户通知、帮助中心、客服脚本、内部培训、已知限制和事故沟通。" },
      { id: "postLaunch", label: "发布后观察", kind: "long", placeholder: "观察窗、每日负责人、重点指标、样本抽检、何时进入常态运营。" },
    ],
  },
  {
    id: "risks",
    index: "18",
    title: "风险、依赖与开放问题",
    subtitle: "把不确定性变成有 Owner 的决策队列",
    reviewGate: "高风险项有缓解和触发器，外部依赖有替代方案，开放问题有截止日期。",
    basis: "Risk Register · Pre-mortem · Decision Log",
    fields: [
      { id: "premortem", label: "失败预演", kind: "long", required: true, placeholder: "假设发布六个月后失败：最可能的价值、体验、模型、工具、数据、安全、成本和组织原因。" },
      { id: "dependencies", label: "关键依赖", kind: "long", placeholder: "模型供应商、数据、知识、API、法务、设计、工程、运营；交付日期与替代方案。" },
      { id: "openQuestions", label: "开放问题", kind: "long", placeholder: "尚未决策但会改变范围或架构的问题；Owner、所需证据、决策日期。" },
    ],
    tables: [{
      id: "riskRegister",
      title: "风险登记表",
      description: "按暴露度排序，高概率低影响和低概率高影响都要覆盖。",
      columns: [
        { id: "risk", label: "风险", placeholder: "真实描述", kind: "long" },
        { id: "probability", label: "概率", placeholder: "选择", kind: "select", options: ["高", "中", "低"] },
        { id: "impact", label: "影响", placeholder: "选择", kind: "select", options: ["阻断", "高", "中", "低"] },
        { id: "signal", label: "早期信号", placeholder: "如何提前发现", kind: "long" },
        { id: "mitigation", label: "缓解 / 预案", placeholder: "降低概率或影响", kind: "long" },
        { id: "owner", label: "Owner", placeholder: "负责人" },
      ],
    }],
  },
  {
    id: "acceptance",
    index: "19",
    title: "总体验收与决策记录",
    subtitle: "产品、Agent、工具、安全和运营共同签字",
    reviewGate: "P0 场景、Agent 工具链、异常降级、安全红线、SLO 和运营准备均有可执行验收证据。",
    basis: "BDD Acceptance · Release Readiness Review · ADR",
    fields: [
      { id: "definitionOfDone", label: "Definition of Done", kind: "long", required: true, placeholder: "产品、设计、工程、数据、AI 评测、安全、法务、运营、文档分别达到什么才算完成。" },
      { id: "signoff", label: "评审与签字", kind: "long", placeholder: "必须参与的角色、评审日期、结论、附带条件和未解决例外。" },
      { id: "residualRisk", label: "接受的剩余风险", kind: "long", placeholder: "无法在本版本消除但被明确接受的风险、接受人、期限和监控方式。" },
    ],
    tables: [
      {
        id: "acceptanceCases",
        title: "端到端验收场景",
        description: "至少覆盖正常、纠正、暂停、工具失败、模型失败、安全阻断和恢复。",
        columns: [
          { id: "id", label: "AC ID", placeholder: "AC-001" },
          { id: "scenario", label: "场景", placeholder: "用户与前置状态", kind: "long" },
          { id: "when", label: "操作 / 事件", placeholder: "When", kind: "long" },
          { id: "expected", label: "期望结果", placeholder: "Then，包括状态和副作用", kind: "long" },
          { id: "evidence", label: "验收证据", placeholder: "测试 / 日志 / 截图 / 指标", kind: "long" },
          { id: "owner", label: "Owner", placeholder: "验收人" },
          { id: "status", label: "结果", placeholder: "选择", kind: "select", options: ["未测", "通过", "失败", "有条件通过"] },
        ],
      },
      {
        id: "decisionLog",
        title: "决策日志",
        description: "只记录改变范围、架构、风险或验收口径的重要决定。",
        columns: [
          { id: "date", label: "日期", placeholder: "YYYY-MM-DD" },
          { id: "decision", label: "决定", placeholder: "最终选择", kind: "long" },
          { id: "reason", label: "依据 / 取舍", placeholder: "证据、替代方案、代价", kind: "long" },
          { id: "owner", label: "决策人", placeholder: "负责人" },
          { id: "followup", label: "复查条件", placeholder: "何时重新打开", kind: "long" },
        ],
      },
    ],
  },
];
