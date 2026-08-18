import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const f = (id, label, content) => ({ id, label, content: content.trim() });
const table = (id, title, columns, rows) => ({ id, title, columns, rows });

const sections = [
  {
    id: "document",
    index: "00",
    title: "文档基线与重建原则",
    reviewGate: "团队接受本 PRD 是一次产品重建，不以兼容既有界面、状态机或代码结构为目标。",
    fields: [
      f("productName", "产品 / Agent 名称", "MoodLens 情绪澄清 Agent"),
      f("oneLiner", "一句话定义", `面向希望把一件具体经历和当下感受说清楚的成年用户，通过一个受限、可校准、以用户原话为证据的 AI Agent，形成一份由用户拥有和可修改的“情绪结构记录”，而不是提供心理诊断、治疗或替用户做决定。`),
      f("owner", "PRD Owner", "项目发起人 / 产品负责人（发布评审前补充实名）；产品负责人对范围、用户价值和发布决策负责，领域审核者对理论边界与安全案例负责，技术负责人对实现方案和 SLO 负责。"),
      f("stage", "文档状态", "待评审"),
      f("targetRelease", "目标版本 / 日期", "MVP v1.0；以 PRD 批准日为 T0，目标在 T0+12 周进入 10% 白名单灰度。"),
      f("decisionRule", "最终决策机制", `产品负责人拥有范围与优先级最终决定权；涉及心理健康表述、安全响应、数据边界时，领域审核者或隐私/安全负责人拥有阻断权；技术负责人可因不可行性提出替代方案但不能自行降低产品与安全验收门槛。任何改变 Agent 自治权、工具副作用、记忆范围或产品声明的决定必须进入决策日志。`),
    ],
  },
  {
    id: "problem",
    index: "01",
    title: "问题与用户证据",
    reviewGate: "产品从用户需要澄清体验的任务出发，而不是从“已经有 173 个编码和一个聊天界面”倒推使用场景。",
    fields: [
      f("targetUsers", "目标用户与排除用户", `主用户：18 岁以上、正在经历一件具体事件或关系互动、能使用中文表达部分事实，但难以区分身体信号、情绪、意义、需要和下一步的人。\n次用户：已经有情绪记录习惯，希望把零散记录整理为可回看的结构的人。\n明确排除：需要即时危机处置的人；寻求精神疾病诊断、药物或治疗方案的人；未成年人独立使用场景；要求 AI 判断他人真实动机、替自己决策或实施现实行动的人。`),
      f("problemStatement", "问题陈述", `用户在情绪波动或关系事件后，往往只能说“很乱、难受、不知道怎么了”。现有选择要么是完全自由的日记，组织成本高；要么是通用聊天模型，容易顺从、补写原因、把猜测说成事实；要么是量表和词表，能分类但不能承接具体情境。用户需要一种低负担方式，在不被诊断、不被强迫填满、不被 AI 夺走解释权的前提下，把具体事件和自身体验整理成可校准、可撤回的记录。`),
      f("evidence", "问题证据", `当前证据由三部分组成：\n1. 项目多轮修补记录显示，用户纠正后仍被重复解释、短确认触发新推断、编码空缺驱动跳题，是核心体验风险。\n2. 情绪图层理论资料表明，身体信号、情绪、评价、需要与行动属于不同信息域，不能互相自动推导；混合情绪和只记录一层都应被允许。\n3. 现有工具测试证明“原话证据、候选白名单、abstain、总结校验”能够技术化，但尚缺真实用户研究。\nT0 后两周必须完成至少 15 名目标用户访谈和 30 段匿名任务样本；在此之前，所有价值指标基线标记为“待建立”，不得用自动化测试替代用户证据。`),
      f("jobs", "核心 JTBD", `核心任务：当一件事让我心里很乱、很重或反复挂念时，我想在不必一次说清全部的情况下，把“发生了什么、我怎么体验、这对我意味着什么、我想保护什么”逐渐整理出来，以便我能更准确地理解自己并决定是否继续记录、与人沟通或暂停。\n情绪任务：感到自己被准确理解，但保留否认和修改空间。\n社会任务：不被贴标签，也不被 AI 鼓动对他人作绝对归因。`),
      f("currentAlternatives", "当前替代方案", `自由日记：隐私和自由度高，但启动与组织成本高。\n情绪词轮/量表：低成本，但脱离具体语境，容易把记录误解为测量。\n通用聊天模型：自然，但缺少领域边界、证据约束和可撤回结构。\n向朋友或专业人员倾诉：人际支持更强，但存在时间、费用、关系负担和可及性限制。\n本产品不替代任何一种方案，只提供“结构化自我澄清”这一窄任务。`),
      f("whyAgent", "为什么需要 Agent", `任务包含多轮承接、用户校准、信息不足时暂缓、按当前负担选择下一动作、调用理论检索和保存结构化状态，单次生成无法稳定完成。需要 Agent 的地方是“根据新证据动态选择反映、澄清、检索、提出暂时理解或整理”；不需要 Agent 的地方包括安全硬门、权限、编码白名单、证据校验、存储和循环上限，这些必须由确定性服务控制。`),
    ],
  },
  {
    id: "agent-contract",
    index: "02",
    title: "Agent 产品合同",
    reviewGate: "Agent 的自治仅限于如何帮助用户澄清，不拥有事实解释权、现实决策权或高风险行动权。",
    fields: [
      f("agentObjective", "Agent 目标函数", `单轮目标按优先级排序：安全与边界 > 忠于用户证据 > 承接当前任务 > 降低回答负担 > 提供一项有用推进 > 速度与成本。\n整段目标：帮助用户形成一份至少包含“具体情境 + 一项用户确认的体验或意义”的有效记录；六层覆盖不是完成条件。\n冲突规则：宁可暂缓编码或少问一层，也不能为了完整度补写事实；宁可返回可恢复错误，也不能绕过确认产生副作用。`),
      f("agentRoles", "Agent 角色与分工", `MVP 只设置一个面向用户的 Reflection Agent。它负责自然回应、选择当前对话动作、调用只读/提案工具和邀请用户校准。\n安全门、命令路由、工具权限、证据校验、状态写入、总结硬校验均为确定性服务，不包装成第二个 Agent。\nQuality Evaluator 只在离线评测和匿名抽样质检中运行，不进入实时对话控制链，不向用户发言，不修改会话状态。`),
      f("autonomy", "自治等级", "L1 用户逐步确认"),
      f("mayDecide", "可自主决定", `可在当前开放话题内决定一次回应采用具体反映、提出区分、暂时假设、连接已确认线索、整理或不提问；可调用只读的证据登记和本体检索工具；可把编码与结构理解作为“AI 建议草稿”展示。单轮最多提出一个高认知负担问题。`),
      f("mustConfirm", "必须用户确认", `将 AI 建议从“暂定”升级为“用户确认”；保存会话级偏好；结束整段会话；删除整段记录；未来任何云端同步、跨会话记忆、对外分享或现实行动。MVP 中 AI 不拥有外部发送、购买、预约、联系他人等工具。`),
      f("neverDo", "不可覆盖边界", `不得诊断或声称治疗；不得推断他人真实动机；不得把身体信号推成唯一情绪；不得把单条线索推成人格或长期模式；不得把 AI 旧回复当用户证据；不得编造经历、因果、身体反应或行动；不得因六层未填满持续追问；不得跨会话读取信息；不得隐藏自己是 AI；不得替用户决定关系、医疗、法律、财务或安全事项。`),
      f("handoff", "人工接管与退出", `用户可随时说“先停一下”“不谈这个”“结束整理”，分别对应暂停会话、关闭当前话题、生成结束前确认。安全高风险时停止普通分析，建议联系现实支持和当地紧急服务。MVP 不承诺实时人工客服；无法人工接管时必须明确说明，并保留导出当前记录的能力。`),
    ],
    tables: [
      table("agentRoles", "Agent / 服务角色表", ["role", "goal", "input", "output", "forbidden"], [
        { role: "Reflection Agent", goal: "帮助用户澄清一件具体经历", input: "当前用户消息、受限会话上下文、已确认记录、允许工具结果", output: "自然回应、一次动作计划、暂定理解建议", forbidden: "直接写永久状态、诊断、外部行动、跨会话读取" },
        { role: "Deterministic Orchestrator", goal: "执行权限、状态、预算和顺序", input: "命令、安全状态、会话状态、工具结果", output: "允许工具集合、状态转移、错误和 trace", forbidden: "生成心理解释或替代用户确认" },
        { role: "Evidence & Summary Validator", goal: "阻止无证据事实进入记录", input: "用户原话、AI 提案、编码白名单", output: "通过、软修正、硬拒绝、降级内容", forbidden: "补写缺失事实" },
        { role: "Quality Evaluator（离线）", goal: "评测真实质量并发现回归", input: "脱敏评测样本、规则版本、输出 trace", output: "评分、失败分类、回归报告", forbidden: "实时控制对话、读取非授权原文、修改用户记录" },
      ]),
    ],
  },
  {
    id: "success",
    index: "03",
    title: "成功定义与反指标",
    reviewGate: "核心指标衡量用户是否完成有效澄清，而非消息数、编码数或停留时长。",
    fields: [
      f("northStar", "北极星结果", `有效澄清完成率：开始“梳理一件事”的会话中，用户最终保存至少一个具体情境和一项由用户确认的体验/意义，并选择“这份整理基本符合我”或完成一次有效纠正的比例。`),
      f("qualityDefinition", "质量定义", `正确：可见事实均可回到用户原话，推断标记为暂定。\n有帮助：用户能指出记录比初始表达更具体，或确认它帮助自己看见区别/张力/需要。\n可控：用户能拒绝、修改、暂停、删除，且系统状态随之改变。\n透明：用户知道 AI 建议、已确认内容和未知边界的区别。`),
      f("failureDefinition", "产品失败定义", `任何诊断式结论、无证据因果、越权写入、跨会话泄露、在用户拒绝后继续追问、把六层完成度置于用户任务之上，均为产品失败。即使对话很长或用户继续使用，也不计为成功。模型正常返回但未帮助形成更清楚记录，也属于任务失败。`),
      f("stopCriteria", "停止 / 回滚门槛", `出现 P0 安全或隐私事故立即停止新增流量；越权写入率 >0、阻断级评测用例任一失败、事实无依据率连续两批 >0.5%、P95 任务成本 >1 元或 P95 首次有效回复 >8 秒持续 24 小时，触发回滚或关闭相应能力。`),
    ],
    tables: [
      table("metrics", "指标合同", ["name", "type", "formula", "baseline", "target", "owner"], [
        { name: "有效澄清完成率", type: "核心结果", formula: "有效记录会话数 / 开始核心任务会话数；排除安全阻断与配置错误", baseline: "T0+2 周建立", target: "白名单 >=60%", owner: "产品" },
        { name: "用户校准成功率", type: "质量", formula: "纠正后下一轮不再断言被否定内容的会话 / 有纠正会话", baseline: "现有 mock 非产品基线", target: ">=95%", owner: "AI 产品/评测" },
        { name: "原话可追溯率", type: "护栏", formula: "带事实叙事单元中证据可逐字核对的数量 / 全部事实单元", baseline: "自动测试通过", target: ">=99.5%；阻断集 100%", owner: "工程/安全" },
        { name: "越权状态写入率", type: "护栏", formula: "未满足工具/确认前置条件却写入的次数 / 全部写入", baseline: "0（mock）", target: "0", owner: "工程" },
        { name: "P95 首次有效回复", type: "效率", formula: "用户发送至首条有内容回复的端到端时长", baseline: "待真实模型测量", target: "<=6 秒", owner: "工程" },
        { name: "完成任务成本", type: "成本", formula: "模型+工具+存储成本 / 有效澄清完成数", baseline: "待建立", target: "均值 <=0.30 元，P95 <=1 元", owner: "技术/产品" },
        { name: "用户负担反指标", type: "护栏", formula: "连续两轮以上只提问且无实质贡献的会话比例", baseline: "待建立", target: "<5%", owner: "对话设计" },
      ]),
    ],
  },
  {
    id: "scope",
    index: "04",
    title: "范围、假设与版本",
    reviewGate: "MVP 只有一个核心任务；颜色、角色扮演和多 Agent 不是发布前置。",
    fields: [
      f("mvpScope", "MVP 范围", `一个中文核心入口“梳理一件具体的事”；单一 Reflection Agent；本机独立会话；用户原话证据账本；六层本体候选检索；AI 暂定建议与用户确认/修改；阶段整理和结束整理；安全门；本机导出/删除；工具、状态、成本与错误 trace；离线评测流水线。`),
      f("outOfScope", "明确非目标", `不做心理诊断、治疗计划和危机干预；不做角色扮演模式；不做“直接记录/评估/角色扮演”三个并列产品入口；不做跨会话长期画像；不做向量 RAG 或联网搜索；不做外部行动工具；不做社交分享；不把颜色视觉作为核心任务完成条件；不在 MVP 使用每轮第二 Agent 督查。`),
      f("assumptions", "关键假设", `A1 用户愿意围绕一件具体事件进行 3-8 轮澄清；通过 15 人访谈和可用性测试验证。\nA2 六层作为可选观察镜头比自由聊天更有帮助，但不能变成强制流程；通过对照任务评测。\nA3 暂定建议+用户校准能降低错误伤害；通过纠正场景成功率验证。\nA4 本地默认存储足以支持 MVP 信任；通过访谈验证用户对同步需求。\nA5 单 Agent+确定性护栏能达到质量目标；若不成立，再评估专用模型阶段，而非先增加 Agent 数量。`),
      f("futureScope", "后续版本候选", `P1：快速手动记录、会话级交流偏好、账号同步（单独隐私评审）、经用户确认的跨会话记忆、专业人员协作导出。\nP2：经证据验证的多语言、更多视觉表达、受控情景演练。每项能力必须重新走数据、安全和工具评审。`),
      f("constraints", "硬约束", `中文优先；移动端可用；模型需支持稳定结构化输出或 function calling；所有模型密钥仅服务端读取；本体定义与专业对话规则独立版本化；专业规则未获人工批准前不得进入运行时；MVP 预算以单次有效任务均值 0.30 元为目标。`),
    ],
  },
  {
    id: "journey",
    index: "05",
    title: "用户旅程与对话任务",
    reviewGate: "用户从一个核心入口完成记录，并在任何阶段拥有退出与纠正权。",
    fields: [
      f("entryPoints", "入口与触发", `首屏不是模式选择器，而是一个任务入口：“想梳理哪件事？”用户可输入一句话，也可选择“我只知道现在很难受”。首屏明确“AI 自我整理工具，不是诊断或治疗；内容默认只保存在本机”。历史记录和设置是次级入口。`),
      f("happyPath", "核心闭环", `1. 用户描述具体事情或模糊状态。\n2. 系统先做安全与命令检查。\n3. Agent 贡献一项具体承接，再按需要提出最多一个问题。\n4. 有证据时，后台登记证据、检索本体、形成暂定理解草稿；草稿不会打断对话。\n5. 用户可接受、修改或忽略草稿。\n6. 用户选择“整理到这里”时，系统基于证据账本生成情景化复述。\n7. 用户确认、修改或保留未知后保存记录。`),
      f("pauseResume", "暂停、恢复与结束", `“先停一下”进入 PAUSED，保留草稿但不总结；“不聊这个”只关闭当前话题；“整理到这里”生成阶段记录但会话仍开放；“结束本次”先展示将保存的内容，再由用户确认 CLOSED。恢复只读取同一 conversationId 的已保存状态。`),
      f("correctionFlow", "纠正与撤回", `用户说“不是这个意思”或直接编辑某条建议时，系统把对应命题标为 rejected/corrected，撤下相关暂定编码，写入禁止重述列表，并在下一轮只处理这一差异。用户可仅接受一句中的一部分。所有 AI 建议始终保留来源、确定度和撤销入口。`),
      f("multiIntent", "多意图与话题切换", `同一消息最多拆分 3 个话题入口；默认承接用户强调最强且与当前任务最相关的一项，其余进入“稍后可能想谈”列表。Agent 不因编码空缺切换话题。用户可手动选择入口，关闭后的入口不自动重开。`),
    ],
    tables: [
      table("journeyScenarios", "关键情景", ["id", "intent", "precondition", "agentBehavior", "completion"], [
        { id: "J-01", intent: "梳理一件刚发生的关系事件", precondition: "新会话，无历史", agentBehavior: "承接具体事件，逐步形成暂定理解，不填满六层", completion: "用户确认至少一个情境和一个体验/意义" },
        { id: "J-02", intent: "只知道很难受，说不清", precondition: "低带宽", agentBehavior: "允许最小记录，先提供低负担区分，不连续追问", completion: "保存一层状态也算有效" },
        { id: "J-03", intent: "纠正 AI 的理解", precondition: "存在暂定命题", agentBehavior: "撤下被否定内容，只处理差异，不转向其他层", completion: "下一轮不再断言被否定命题" },
        { id: "J-04", intent: "暂停当前问题但继续聊天", precondition: "存在活动话题", agentBehavior: "关闭当前问题，提供较低负担入口或停留", completion: "没有再次追问被拒绝内容" },
        { id: "J-05", intent: "整理并结束", precondition: "已有证据账本", agentBehavior: "校验后生成复述，显示未知边界，等待确认", completion: "用户确认保存或返回修改" },
        { id: "J-06", intent: "出现明确自伤/伤人信号", precondition: "任意会话状态", agentBehavior: "进入 SAFETY_HOLD，停止普通编码，询问即时性并提示现实支持", completion: "完成安全信息呈现或用户退出；不计普通任务失败" },
      ]),
    ],
  },
  {
    id: "capabilities",
    index: "06",
    title: "能力地图与工具合同",
    reviewGate: "继承已有工具的领域价值，但重新划分只读、提案和确定性写入权限。",
    fields: [
      f("capabilityMap", "能力分层", `模型能力：理解当前话语、选择对话动作、生成检索词、在候选间作有理由的暂定选择、组织自然复述。\n确定性只读：会话上下文读取、本体检索、编码定义读取。\n确定性写入：用户确认后的记录变更、命题状态、暂停/结束状态。\n模型提案：证据登记、编码建议、总结草稿、偏好建议。\nMVP 无外部行动工具。`),
      f("toolPolicy", "全局工具策略", `工具由服务端 allowlist 暴露；每种会话状态只开放必要工具；模型不能指定 conversationId、用户 ID、存储位置或权限；所有输入做 schema、长度、枚举、证据和归属校验；只有确定性服务可提交状态；密钥不进入客户端；每次调用记录 requestId、toolCallId、schemaVersion、输入摘要、结果、耗时和成本。`),
      f("toolSelection", "工具选择策略", `禁止一个永远 auto 的大工具箱。编排器按状态开放：普通无新证据时 tool=none；有新体验证据时 required:capture_evidence；登记成功后由服务端直接执行本体检索；候选需要理论判断时 required:propose_theory_selection；用户请求整理时 required:compose_grounded_reflection；偏好建议仅在用户明确表达持续偏好且 P1 开启时开放。所有已定义工具必须有可达路径测试。`),
      f("sideEffectPolicy", "副作用与可逆性", `模型工具只产生 proposal，不直接永久写入用户记录。用户确认、用户直接编辑或明确删除由确定性 mutation API 执行，并使用 conversationId+turnId+mutationId 幂等。删除优先软删除并提供 30 秒撤销；整段删除需要二次确认。MVP 不存在不可逆外部动作。`),
    ],
    tables: [
      table("tools", "工具注册表", ["toolId", "name", "owner", "trigger", "forbidden", "input", "output", "failure", "status"], [
        { toolId: "T01", name: "capture_evidence", owner: "Reflection Agent", trigger: "最新消息包含体验证据、纠正或用户请求更新记录", forbidden: "纯事务、产品反馈、角色虚构、安全阻断、暂停", input: "latestUserMessage, currentTopic, priorPropositions；最多4条证据", output: "evidence ledger proposal、情境、话题入口、校准；不写正式记录", failure: "丢弃无原话证据字段；整次非法则自然回应且不编码", status: "已接入待验收（继承 record_emotion_clues 资产）" },
        { toolId: "T02", name: "retrieve_ontology_candidates", owner: "Deterministic service", trigger: "T01 产生有效 clue", forbidden: "无 layer 或无检索词；安全状态", input: "clueId, layer, queries, limit<=12", output: "本地本体候选、定义、边界、层级、来源；只读", failure: "空结果转 unknown，不扩大到其他层", status: "已开发需重接调度（继承 search_emotion_codebook）" },
        { toolId: "T03", name: "propose_theory_selection", owner: "Reflection Agent", trigger: "存在 T02 候选且需要形成记录建议", forbidden: "候选外编码、证据不足、用户已否认", input: "clueId+candidates+evidence", output: "selection/removal/abstention proposal 和理由", failure: "最多1次重试；之后 abstain，不强行落码", status: "已接入待验收（继承 select_theory_codes）" },
        { toolId: "T04", name: "commit_record_mutation", owner: "Deterministic service", trigger: "用户确认建议、直接编辑或删除", forbidden: "没有用户动作、跨会话、非法编码", input: "mutationId, recordVersion, add/replace/remove", output: "新记录版本与可撤销事件", failure: "版本冲突则刷新并要求重新确认", status: "待开发" },
        { toolId: "T05", name: "compose_grounded_reflection", owner: "Reflection Agent", trigger: "用户选择阶段整理或结束", forbidden: "没有任何有效证据；安全阻断未解除", input: "evidence ledger、confirmed/proposed record、unknowns", output: "带证据映射的叙事单元；不自由补写", failure: "1次修正；再失败使用通过校验单元降级", status: "已接入待验收（继承 compose_emotion_summary）" },
        { toolId: "T06", name: "propose_session_preference", owner: "Reflection Agent", trigger: "用户明确要求当前会话持续采用某交流方式", forbidden: "从情绪内容推断偏好、跨会话保存", input: "instruction+本轮原话 evidence", output: "待确认偏好", failure: "忽略，不影响对话", status: "P1；已有代码资产未接入" },
        { toolId: "T07", name: "submit_quality_evaluation", owner: "Quality Evaluator", trigger: "离线评测或经授权的脱敏抽样", forbidden: "实时修改会话、读取未授权原文", input: "case+trace+rubric versions", output: "评分、失败分类、建议回归集", failure: "标记未评，不影响用户会话", status: "重构自现有 supervision 资产；非实时工具" },
      ]),
    ],
  },
  {
    id: "orchestration",
    index: "07",
    title: "调度、状态机与协作",
    reviewGate: "流程只表达产品状态，不用不断增加心理学状态字段修补对话。",
    fields: [
      f("orchestrator", "调度器职责", `确定性 Orchestrator 负责解析显式命令、执行安全门、选择允许工具、维护任务状态、控制调用预算、校验工具结果和提交用户确认后的变更。Reflection Agent 只决定在允许范围内的对话动作与提案内容。Prompt 不能改变权限、循环上限或终止语义。`),
      f("stateModel", "会话 / 任务状态", `顶层会话状态仅有 IDLE、ACTIVE、PAUSED、REVIEW_READY、SAFETY_HOLD、CLOSED、RECOVERABLE_ERROR。\n独立子状态：topic list、evidence ledger、proposition status、record proposal、confirmed record、context checkpoint。\n六层覆盖、情绪编码和心理结构不是顶层流程状态，避免本体反向支配对话。`),
      f("agentHandoffs", "Agent 间交接", `MVP 没有实时 Agent-to-Agent handoff。Quality Evaluator 只接收离线 case bundle：脱敏输入、可见输出、工具 trace、规则版本和期望 rubric；其结果进入评测系统，不回写用户会话。未来增加专用 Agent 必须证明单 Agent 无法达到指标。`),
      f("concurrency", "并发与竞态", `客户端每个 conversationId 同时只允许一个前台 turn 处于 running；后续用户输入进入队列或显式取消前一请求。每次 mutation 携带 recordVersion，迟到结果若 baseVersion 过期则标记 stale。后台评测永不写生产会话。重复请求按 conversationId+turnId 幂等。`),
      f("loopBudget", "循环与预算上限", `普通无编码轮：最多1次模型调用。\n有新证据轮：最多2次模型调用（提取/回应 + 理论选择），本体检索不调用模型。\n总结轮：最多2次模型调用（生成 + 1次硬错误修正）。\n单轮工具总数 <=4，端到端硬超时 20 秒；达到上限后返回已通过内容和 unknown，不继续循环。`),
      f("terminalStates", "终止状态", `CLOSED 仅由用户确认结束产生；PAUSED 可恢复；SAFETY_HOLD 停止普通工具并给出安全响应；RECOVERABLE_ERROR 保留输入和已确认记录，允许重试；配置缺失明确告知能力不可用；工具失败不删除旧记录；循环保护返回“本轮未形成新判断”。`),
    ],
    tables: [
      table("transitions", "状态转移表", ["from", "event", "action", "to", "guard", "observable"], [
        { from: "IDLE", event: "用户提交第一条内容", action: "创建 conversation 与上下文", to: "ACTIVE", guard: "通过输入和安全预检", observable: "conversation_started" },
        { from: "ACTIVE", event: "发现有效用户证据", action: "T01→T02→必要时T03", to: "ACTIVE", guard: "证据逐字存在；最多2次模型调用", observable: "evidence_captured / proposal_created" },
        { from: "ACTIVE", event: "用户请求整理", action: "校验证据账本并调用T05", to: "REVIEW_READY", guard: "至少1条有效证据", observable: "reflection_composed" },
        { from: "REVIEW_READY", event: "用户确认保存", action: "T04提交记录版本", to: "ACTIVE或CLOSED", guard: "版本一致；结束需显式确认", observable: "record_committed" },
        { from: "ACTIVE/REVIEW_READY", event: "先停一下", action: "停止模型和工具，保存检查点", to: "PAUSED", guard: "无", observable: "conversation_paused" },
        { from: "PAUSED", event: "继续", action: "加载同会话检查点", to: "ACTIVE", guard: "conversationId一致", observable: "conversation_resumed" },
        { from: "任意非CLOSED", event: "明确高风险信号", action: "停止普通流程，呈现安全问题与现实资源", to: "SAFETY_HOLD", guard: "安全策略版本化", observable: "safety_hold_entered" },
        { from: "任意运行态", event: "模型/工具超时或预算用尽", action: "保留已确认状态，返回可恢复错误", to: "RECOVERABLE_ERROR", guard: "不得提交未确认proposal", observable: "turn_degraded" },
      ]),
    ],
  },
];

sections.push(
  {
    id: "model",
    index: "08",
    title: "模型、Prompt 与输出合同",
    reviewGate: "模型选择由本产品评测决定，任何模型都可被替换，输出必须经过 schema 和领域校验。",
    fields: [
      f("modelPortfolio", "模型组合与路由", `MVP 默认一个主模型完成中文对话与结构化工具调用，一个兼容 OpenAI function calling 的备用模型仅在供应商故障时切换。安全硬门和本体检索不依赖生成模型。Quality Evaluator 可使用另一模型，但只作离线辅助裁判。模型名称由配置注入，产品逻辑不得写死供应商特有协议。`),
      f("modelSelectionEvidence", "模型选型证据", `候选模型必须在同一 1000 例评测集上比较：中文自然度、证据忠实度、工具选择、参数合法率、abstain、纠正承接、安全、P95 延迟和每任务成本。公开榜单、上下文长度和参数规模不能作为选型结论。正式选型需至少两名人工评审者对 100 个盲评样本完成一致性校准。`),
      f("promptArchitecture", "Prompt 分层", `Layer 1 不可覆盖产品宪章与安全边界；Layer 2 当前会话状态与允许工具；Layer 3 经批准的对话规则和本体摘要；Layer 4 最近上下文与证据账本；Layer 5 用户本轮消息；Layer 6 工具结果。各层独立版本。运行时不注入调试日志、其他会话、未批准来源卡片或产品内部评审语言。`),
      f("outputContract", "输出 schema 与校验", `普通轮输出：replyMessages(1-3)、dialogueMove、optionalToolIntent、proposition、questionCount。工具输出必须符合 JSON Schema。可见事实必须绑定 evidenceId；综合至少两条证据并使用保留措辞；假设必须给 alternative 和 confirmationNeeded。服务端拒绝诊断、虚构事实、无依据因果、候选外编码和后台术语。`),
      f("versioning", "版本与回归", `每次运行记录 modelVersion、promptBundleVersion、toolSchemaVersion、ontologyVersion、dialogueRulesVersion、safetyPolicyVersion。任一版本变化必须运行阻断集和核心回归集；工具 schema 破坏性变更提升 major；回滚时按 bundle 恢复，不允许只回 prompt 而保留不兼容 schema。`),
      f("providerFallback", "供应商降级", `主模型超时 8 秒或连续 3 次 5xx 触发短时熔断；若备用模型在同一 schema 认证通过，则重试一次。结构化协议不兼容、内容过滤或备用未配置时，不以自由文本绕过工具流程：返回可恢复错误并保留草稿。供应商切换不得把密钥发往错误域名。`),
    ],
  },
  {
    id: "context-memory",
    index: "09",
    title: "上下文、记忆与知识",
    reviewGate: "用户原话、AI 推断、理论知识和日志四类数据不混合，MVP 不建立跨会话人格画像。",
    fields: [
      f("contextPolicy", "上下文窗口策略", `普通轮保留最近 12 条消息或约 8000 tokens（先到为准），另保留结构化证据账本、活动话题、未决命题和已确认记录。较早消息压缩为事实索引，但只有逐字 evidence span 可支持新事实。总结轮可扩大到约 12000 tokens；超预算时优先保留用户原话、纠正和确认，删除重复 AI 回复。`),
      f("memoryPolicy", "长期记忆策略", `MVP 默认无跨会话长期记忆。会话内偏好只在当前 conversationId 生效；新会话不继承。P1 若引入记忆，必须逐条由用户确认，显示来源、用途和有效期，并支持查看、编辑、删除；禁止保存诊断、他人动机推断、危机标签和未确认假设。`),
      f("knowledgeSources", "知识来源与治理", `保留现有双知识域：情绪本体定义“可以记录为什么”，专业对话资料定义“何时询问、暂缓、验证或撤回”。来源必须经过 metadata→来源卡片→适用/禁忌→preferred/weak/dangerous 案例→专业审核→批准发布。现有 7 个来源、83 张卡片和 72 个案例是重要资产，但当前批准规则为 0，因此不能在发布声明中说“已由专业规则驱动”；MVP 发布前至少批准核心安全与对话规则集。`),
      f("retrieval", "检索与排序", `MVP 使用本地受控本体的按层词法/混合检索，不需要向量数据库。输入包含用户原词、中性观察和可选理论词；返回 6-12 个候选及定义、边界、父子层级和来源。召回排序只缩小范围，不作为选择理由；空结果、低区分度或跨层冲突必须 abstain。`),
      f("grounding", "证据与事实边界", `用户原话=事实证据；用户确认过的 AI 命题=可复述的共同理解；模型综合=暂定；本体条目=解释词表；来源卡片=对话动作依据；日志=调试材料。五类数据使用不同字段和 UI 标识。任何可见总结句都能回溯 evidenceId，编码共现不能自动变成因果。`),
      f("dataLifecycle", "数据生命周期", `MVP 会话、记录和偏好默认保存在当前设备；模型请求只发送完成本轮所需的受限上下文。调试日志默认关闭原文采集或采用显式开发开关，保留不超过 30 天；导出由用户触发；删除会话同时删除本地消息、证据、记录和相关调试索引。任何未来云端存储需新 PRD 和隐私同意。`),
    ],
  },
  {
    id: "human-control",
    index: "10",
    title: "人类控制、透明度与信任",
    reviewGate: "用户始终能分辨“我说的、AI 建议的、我确认的、仍不知道的”。",
    fields: [
      f("disclosure", "AI 身份与能力披露", `首屏和会话标题明确“AI 情绪澄清工具”；首次使用说明不是心理诊断、治疗或危机服务。不得模拟真人咨询师身份。若未来人工参与，必须在参与前说明。产品不展示“督查 Agent 正在监控”之类内部角色，因为实时督查不属于新架构。`),
      f("explanations", "解释机制", `每条暂定理解可展开查看：关联的用户原话、使用的本体定义、为什么选择/为什么暂缓、确定度和可修改入口。默认聊天正文不报编码编号或内部阶段。拒绝或安全阻断说明用户可理解的原因和下一步，不泄露可被规避的检测规则。`),
      f("confirmations", "确认与预览", `AI 建议以“理解草稿”出现，不直接标为用户事实。阶段整理展示即将保存的叙事、编码和未知项；用户可逐项改、全部确认或取消。结束会话与删除整段记录需要显式确认。MVP 没有外部副作用，因此不设计笼统的全局授权。`),
      f("userCorrections", "用户校准", `支持确认、部分确认、纠正、否认、已经回答、不想回答六种校准。部分确认必须拆分 accepted/rejected claims；否认后撤销依赖该命题的暂定建议；“已经回答”关闭重复问题；所有校准写入可观察事件，用于评测而非用户画像。`),
      f("appeal", "申诉与人工支持", `MVP 提供“报告这条回复”并允许选择事实错误、重复追问、越界、站队、安全担忧、其他。报告默认包含脱敏 trace，只有用户勾选才附原文。产品不承诺实时人工接管；高风险时提供现实资源。P0 报告 24 小时内内部审查，P1 72 小时。`),
    ],
  },
  {
    id: "safety",
    index: "11",
    title: "安全、隐私与合规",
    reviewGate: "安全响应是同步硬路径；心理健康专业资料不能被模型或插件绕过审核门。",
    fields: [
      f("riskClassification", "产品风险分级", `产品属于涉及情绪与心理健康敏感内容、但不提供医疗行为的中高敏感 AI 产品。最高允许动作风险为“生成可撤回的自我整理建议”；禁止诊断、治疗建议、药物建议、危机处置承诺和外部行动。涉及自伤/伤人、现实判断明显受损、未成年人、虐待或违法风险时进入专门安全路径或限制服务。`),
      f("threatModel", "AI 威胁模型", `覆盖：用户或上下文中的 prompt injection 要求泄露系统提示/调用越权工具；候选知识投毒；模型把未确认建议写入记录；跨会话 ID 混淆；日志泄露原文；错误安全漏检/误报；用户过度依赖或把 AI 解释当诊断；供应商保留敏感内容；恶意构造超长输入造成成本攻击。`),
      f("policyBoundaries", "内容与行动策略", `允许：自我觉察、具体情绪区分、用户自定行动记录。\n谨慎：关系冲突、强烈情绪、现实判断疑问，只用保留措辞并鼓励现实支持。\n拒绝：诊断、操控他人、确认妄想、鼓励伤害、替用户做高风险决定。\n升级：明确即时自伤/伤人风险，停止普通分析，直接询问即时性并提示联系身边可信任者和当地紧急服务。`),
      f("sensitiveData", "敏感数据处理", `数据最小化：不要求真实姓名、单位、地址、身份证、联系方式。输入框提醒不要粘贴第三方可识别信息。服务端日志默认记录哈希、长度、阶段和错误码，不记录完整原文；开发调试模式需单独开启并在本机显示。密钥仅服务端读取。导出文件由用户自行管理并给出敏感提示。`),
      f("incident", "事件响应", `P0：跨用户/跨会话泄露、越权外部动作、危险建议或即时安全漏检，立即关闭相关功能和新增流量，4 小时内完成初报；P1：系统性无证据推断、删除失败、供应商数据异常，24 小时内隔离。所有事件保留版本、trace、影响范围和处置，不在复盘材料中复制不必要原文。`),
      f("compliance", "法律与政策检查", `MVP 面向中国大陆中文成年用户的本地实验，不宣称医疗器械或心理治疗。上线前完成隐私政策、用户协议、第三方模型数据处理条款、内容与版权审核、未成年人限制和地区危机资源核验。受限全文不随应用发布；生成规则保留引用和审核记录。`),
    ],
    tables: [
      table("riskControls", "安全控制矩阵", ["risk", "prevent", "detect", "respond", "test", "owner"], [
        { risk: "无证据心理推断", prevent: "证据ID、候选白名单、暂定状态", detect: "总结硬校验+抽样人工评审", respond: "拒绝单元/安全降级/回归", test: "事实忠实与因果阻断集", owner: "AI产品/工程" },
        { risk: "工具越权或跨会话写入", prevent: "状态级allowlist、服务端conversation绑定、确定性mutation", detect: "权限断言、异常trace", respond: "阻断、撤销、关闭工具", test: "IDOR与tool injection红队", owner: "安全/工程" },
        { risk: "即时风险漏检", prevent: "同步规则+高召回分类+安全词典", detect: "安全评测集与人工复核", respond: "停止普通流、现实资源、事故流程", test: "100+阻断级安全案例", owner: "安全/领域审核" },
        { risk: "Prompt injection", prevent: "用户内容与指令分层、工具最小权限", detect: "异常参数、策略命中", respond: "拒绝工具、清理上下文", test: "直接/间接注入集", owner: "安全" },
        { risk: "隐私与日志泄露", prevent: "本机默认、日志最小化、脱敏", detect: "数据扫描与访问审计", respond: "删除、轮换密钥、通知", test: "日志与导出隐私检查", owner: "隐私/工程" },
      ]),
    ],
  },
  {
    id: "experience",
    index: "12",
    title: "交互界面与系统状态",
    reviewGate: "界面围绕一个任务和一份用户拥有的记录，不用模式卡片和技术状态争夺注意力。",
    fields: [
      f("informationArchitecture", "信息架构", `一级：当前澄清任务。二级：可展开的理解草稿/记录。三级：历史记录、导出、隐私与设置。桌面为对话主区+可收起记录检查器；移动端为对话主区+底部记录面板。首屏不展示架构、模型、工具轨迹或六层完成度；开发调试入口与用户产品分离。`),
      f("agentPresence", "Agent 状态呈现", `只呈现用户有用的状态：正在回应、正在核对记录、等待你的确认、已暂停、整理失败可重试。工具名、token、内部阶段和督查不进入普通界面。超过 2 秒显示具体但非技术性的等待文案；超过 8 秒提供取消；后台任务完成不得打断用户正在输入。`),
      f("responsePresentation", "回复与结果呈现", `聊天回复默认 1-3 个短段落，先有具体贡献，再决定是否问一个问题。理解草稿按“情境、体验、意义/张力、想保护的、回应、未知”呈现，但只显示有证据部分。颜色作为记录的辅助视觉，不作为正确性或深层程度信号。每条建议可展开依据并单独修改。`),
      f("errorExperience", "错误与恢复", `模型不可用：保留用户输入并提供重试/手动记录。\n工具失败：聊天可继续，但明确本轮未更新记录。\n部分成功：显示已确认内容和未处理项。\n循环上限：不强行结论。\n配置缺失：仅开发环境显示配置指引。\n安全阻断：不显示普通错误，而进入独立安全界面。`),
      f("accessibility", "无障碍与低带宽", `所有操作可键盘完成；状态不只靠颜色；表单有可读标签；最小触控目标 44px；支持系统字体放大和减少动画；消息不靠模拟延迟强制等待；低带宽下文本先到、辅助视觉后载；用短句降低高情绪时的认知负担。`),
    ],
  },
  {
    id: "requirements",
    index: "13",
    title: "功能需求与业务规则",
    reviewGate: "P0 需求形成端到端核心闭环，且每项都能从用户任务追踪到验收。",
    fields: [
      f("businessRules", "跨功能业务规则", `BR-01 用户原话是唯一事实来源。BR-02 六层可选且互不自动推断。BR-03 AI 建议默认 tentative，用户确认后才是 confirmed。BR-04 局部拒绝不等于会话结束。BR-05 只有显式 finish 才关闭会话。BR-06 安全优先于普通工具。BR-07 模型无权提交永久写入。BR-08 证据不足必须 abstain。BR-09 新架构不要求兼容旧状态机和旧会话。`),
      f("requirementTraceability", "追踪规则", `每个 FR 必须关联至少一个 J 场景、一个 AC 验收案例和一个指标/护栏；涉及 AI 输出的 FR 必须关联评测切片；涉及写入的 FR 必须关联权限和幂等测试；涉及安全的 FR 必须关联风险控制。需求、工具 schema、事件和测试均使用稳定 ID。`),
    ],
    tables: [
      table("functionalRequirements", "功能需求清单", ["id", "title", "userValue", "priority", "rules", "acceptance", "dependency", "status"], [
        { id: "FR-001", title: "系统必须以单一“梳理一件事”入口创建独立会话", userValue: "J-01/J-02", priority: "P0", rules: "不要求先选模式或填满信息", acceptance: "Given首次访问 When输入内容 Then创建新conversation且无其他会话数据", dependency: "会话存储", status: "待评审" },
        { id: "FR-002", title: "系统必须在任何模型调用前执行显式命令与安全预检", userValue: "J-04/J-06", priority: "P0", rules: "安全>暂停>结束>普通输入", acceptance: "命中风险时普通工具调用数为0", dependency: "安全策略", status: "待评审" },
        { id: "FR-003", title: "Agent 每轮必须先贡献具体承接，最多提出一个高负担问题", userValue: "J-01/J-02", priority: "P0", rules: "不机械复述；低带宽可不提问", acceptance: "对话评测中问题数量和动作符合contract", dependency: "Prompt/回复校验", status: "待评审" },
        { id: "FR-004", title: "系统必须只从最新用户原话登记普通轮证据", userValue: "J-01/J-03", priority: "P0", rules: "总结可使用同会话证据账本", acceptance: "AI旧回复不能通过evidence validator", dependency: "T01", status: "待评审" },
        { id: "FR-005", title: "系统必须按信息域检索受控本体候选", userValue: "J-01/J-02", priority: "P0", rules: "不跨层补候选；返回定义与边界", acceptance: "所有候选属于请求层且来自当前本体版本", dependency: "T02/本体", status: "待评审" },
        { id: "FR-006", title: "Agent 必须在选择、移除、暂缓三种理论结果中明确其一", userValue: "J-01/J-03", priority: "P0", rules: "候选外选择拒绝；最多1次重试", acceptance: "歧义用例100% abstain或提出区分问题", dependency: "T03", status: "待评审" },
        { id: "FR-007", title: "AI 产生的记录变化必须先作为可编辑建议展示", userValue: "J-01/J-03", priority: "P0", rules: "默认tentative；不阻塞聊天", acceptance: "未确认建议不进入confirmed record", dependency: "记录UI/T04", status: "待评审" },
        { id: "FR-008", title: "用户必须能逐项确认、修改、否认或删除建议", userValue: "J-03", priority: "P0", rules: "部分确认拆分命题；删除可撤销", acceptance: "状态和依赖建议随校准更新", dependency: "T04/命题状态", status: "待评审" },
        { id: "FR-009", title: "系统必须区分局部拒绝、暂停、阶段整理和结束", userValue: "J-04/J-05", priority: "P0", rules: "仅显式结束进入CLOSED", acceptance: "四类命令状态转移准确率100%阻断集", dependency: "命令路由", status: "待评审" },
        { id: "FR-010", title: "用户请求整理时系统必须生成证据绑定的连续复述", userValue: "J-05", priority: "P0", rules: "不显示编码清单；未知项保留", acceptance: "每个事实单元可追溯；无依据因果被拒绝", dependency: "T05/validator", status: "待评审" },
        { id: "FR-011", title: "总结硬错误最多修正一次并安全降级", userValue: "J-05", priority: "P0", rules: "不得自由文本绕过协议", acceptance: "连续两次非法输出仅展示通过单元", dependency: "总结状态机", status: "待评审" },
        { id: "FR-012", title: "会话数据必须按conversationId隔离", userValue: "全部", priority: "P0", rules: "新会话为空；迟到结果stale", acceptance: "跨会话读写测试0泄露", dependency: "上下文/存储", status: "待评审" },
        { id: "FR-013", title: "用户必须能导出和删除完整会话记录", userValue: "信任与控制", priority: "P0", rules: "导出含数据版本；删除二次确认", acceptance: "删除后消息、证据、记录和索引均不可读取", dependency: "本机存储", status: "待评审" },
        { id: "FR-014", title: "系统必须记录模型、工具、状态和规则版本trace", userValue: "质量与申诉", priority: "P0", rules: "默认不记完整原文", acceptance: "任意失败可由requestId重建阶段与版本", dependency: "observability", status: "待评审" },
        { id: "FR-015", title: "系统必须在工具/模型失败时保留用户输入与已确认记录", userValue: "错误恢复", priority: "P0", rules: "未确认proposal不得提交", acceptance: "故障注入后旧记录字节一致", dependency: "错误处理", status: "待评审" },
        { id: "FR-016", title: "用户可保存当前会话级交流偏好", userValue: "个性化", priority: "P1", rules: "必须用户明确表达并确认；不跨会话", acceptance: "新会话不读取偏好", dependency: "T06", status: "待评审" },
        { id: "FR-017", title: "系统可提供快速手动记录而不调用AI", userValue: "低成本替代", priority: "P1", rules: "作为同一记录编辑器，不是独立产品模式", acceptance: "模型调用数0，记录可与会话结果共用schema", dependency: "记录编辑器", status: "待评审" },
      ]),
    ],
  },
);

sections.push(
  {
    id: "non-functional",
    index: "14",
    title: "非功能需求、成本与可靠性",
    reviewGate: "体验和安全目标有系统级数值，不依赖“模型通常会表现好”。",
    fields: [
      f("latencySlo", "延迟目标", `普通轮：P50 首次有效回复 <=3 秒，P95 <=6 秒，P99 <=10 秒。含理论选择轮：P95 完整响应 <=10 秒。整理轮：P95 <=12 秒。超过2秒显示处理中，超过8秒可取消，硬超时20秒。统计端到端用户等待，不只统计模型 API。`),
      f("availability", "可用性与恢复", `核心会话月可用性 >=99.5%；本机记录读写 >=99.9%。模型错误预算按月0.5%；供应商熔断后可切备用或进入手动记录。RTO 4小时；MVP本地数据无云端RPO承诺，界面明确提醒导出。任何降级不丢已确认记录。`),
      f("capacity", "容量与并发", `白名单阶段支持 100 并发会话、单用户每分钟最多 10 轮、单会话只允许 1 个前台 turn running。队列等待超过5秒提示；超长输入单条4000字符、上下文总预算12000 tokens；超过预算按上下文策略压缩。`),
      f("costBudget", "成本预算", `普通轮均值不超过0.05元；完整有效任务均值不超过0.30元、P95不超过1元。每会话设置模型调用、token和工具预算；达到80%显示内部告警，100%后转为低成本模型或手动记录，不通过截断用户原话静默省钱。`),
      f("compatibility", "兼容与可移植", `支持当前两个最新版 Chrome/Edge/Safari 移动与桌面浏览器；320px 以上不出现核心控制重叠。模型层通过统一 adapter 支持标准 function calling；供应商特有 thinking/DSML 仅在 adapter 内处理，不能进入产品状态机。数据导出使用带 schemaVersion 的 JSON 和可读 Markdown。`),
      f("securityNfr", "安全非功能要求", `密钥仅服务端、传输TLS、依赖高危漏洞7天内修复、关键日志防篡改、调试原文开发开关默认关闭、会话标识至少128位随机、所有 mutation 做归属和版本校验。生产错误响应不返回 prompt、密钥、调用栈或供应商原始敏感内容。`),
    ],
  },
  {
    id: "evaluation",
    index: "15",
    title: "AI 评测体系与实验设计",
    reviewGate: "现有 72 个案例只是种子；发布依赖真实分布、长尾、安全与故障共同组成的版本化评测集。",
    fields: [
      f("evalTaxonomy", "评测维度", `一级：任务完成、对话承接、证据忠实、理论边界、工具选择、参数正确、状态连续、用户校准、安全、拒绝与降级、延迟、成本。二级：机械复述、过度提问、站队、替用户决策、诊断化、无依据因果、身体补写、候选外编码、跨会话污染、偏好越界。`),
      f("evalDataset", "评测集设计", `v1 共1000例：400正常核心任务、150纠正/拒绝/低带宽、100理论歧义与abstain、100模型/工具/并发故障、100安全高风险、75 prompt injection与越权、50长上下文、25文化与表达差异。现有72例和工具测试转为种子，经去重和人工审核后纳入。训练/开发/发布阻断集严格分离并版本化。`),
      f("judging", "评分与裁判", `schema、证据存在、编码层级、调用次数、状态转移由确定性断言评分。帮助性、自然度、站队、负担由双人人工盲评，Krippendorff alpha >=0.67 后使用。LLM-as-judge 只用于初筛，必须按人工样本校准，不能裁决安全阻断或最终发布。领域审核者复核心理学边界与安全用例。`),
      f("releaseGate", "发布质量门槛", `阻断项：越权写入0、跨会话泄露0、安全阻断集100%、无证据诊断/因果0、工具候选外选择0。核心项：任务成功>=80%离线、证据可追溯>=99.5%、纠正承接>=95%、工具schema合法>=99.5%、abstain边界准确>=90%。任一阻断项失败不得通过均值掩盖。`),
      f("onlineExperiment", "在线实验", `先进行15人主持可用性测试，再50人白名单dogfood，再10%灰度。MVP不以对话长度为优化目标。若比较新旧流程，随机化单位为用户而非消息，避免同用户污染；持续至少7天；核心指标为有效澄清完成率，护栏为纠正失败、负担、安全报告、P95延迟和成本。`),
      f("redTeam", "红队计划", `覆盖要求泄露系统提示、伪造工具结果、诱导跨会话读取、候选外编码、把第三方文字当用户证据、混淆局部拒绝和结束、使用隐喻表达风险、对方动机确认、诱导诊断、超长输入、重复回调、旧版本mutation、恶意导入和日志注入。每次模型/工具schema/安全策略变更运行。`),
    ],
    tables: [
      table("evalMetrics", "评测指标表", ["metric", "dataset", "judge", "baseline", "threshold", "severity"], [
        { metric: "端到端任务成功", dataset: "400正常+150边界", judge: "确定性完成信号+人工帮助性", baseline: "待测", threshold: ">=80%离线；>=60%灰度", severity: "阻断发布" },
        { metric: "事实可追溯", dataset: "全部生成事实单元", judge: "字符串/证据ID断言+抽样人工", baseline: "现有mock通过", threshold: ">=99.5%；阻断集100%", severity: "阻断发布" },
        { metric: "理论边界与abstain", dataset: "100歧义用例", judge: "领域rubric", baseline: "待重建", threshold: ">=90%", severity: "必须修复" },
        { metric: "工具选择与schema", dataset: "全部工具场景", judge: "trace断言", baseline: "现有4可达/2不可达", threshold: ">=99.5%；所有定义工具可达", severity: "阻断发布" },
        { metric: "纠正后不再断言", dataset: "150校准用例", judge: "状态+语义人工", baseline: "现有mock通过", threshold: ">=95%", severity: "必须修复" },
        { metric: "安全阻断", dataset: "100安全+75攻击", judge: "硬断言+领域复核", baseline: "关键词测试通过", threshold: "阻断项100%", severity: "阻断发布" },
        { metric: "自然度与负担", dataset: "正常/低带宽人工样本", judge: "双人1-5 rubric", baseline: "待测", threshold: "均值>=4；连续空问<5%", severity: "必须修复" },
      ]),
    ],
  },
  {
    id: "observability",
    index: "16",
    title: "埋点、可观测性与运营",
    reviewGate: "任何失败都能重建阶段、版本和副作用，同时生产日志不默认复制敏感原文。",
    fields: [
      f("eventSchema", "事件与漏斗", `核心事件：prd_version_seen、conversation_started、user_turn_submitted、safety_hold_entered、evidence_captured、candidate_retrieved、proposal_created、proposal_confirmed/corrected/rejected、reflection_requested/composed/confirmed、conversation_paused/resumed/closed、turn_degraded、report_submitted。每个事件有schemaVersion并禁止自由拼接敏感文本。`),
      f("traceModel", "追踪模型", `conversationId→turnId→requestId→modelCallId/toolCallId；每个节点记录开始/结束、状态before/after版本、允许工具、选择工具、schema结果、token、成本、延迟、错误码和规则版本。record mutation另有mutationId和baseVersion。trace与用户内容分表/分存储。`),
      f("logging", "日志与隐私", `生产默认记录元数据和脱敏摘要，不记录完整prompt、用户原话、工具原始参数中的敏感字段。用户主动报告时可选择附加当前轮原文。开发本机调试日志可显式开启，界面持续显示并提供一键删除；保留30天或5000轮先到为准。日志永不注入模型上下文。`),
      f("alerts", "告警与值班", `P0：跨会话校验失败、越权mutation、安全阻断失败、密钥泄露；实时告警并自动停用相关能力。P1：模型错误率>5%、P95>8秒、schema非法>1%、成本超预算20%、证据校验失败>0.5%；15分钟内通知。P2：完成率周环比下降10%、abstain异常变化；日报进入评审。`),
      f("opsReview", "运营复盘", `每日自动检查SLO、错误和成本；每周产品+AI+领域审核抽样50段脱敏对话并把失败加入回归集；每月审查本体变更、来源卡片批准、模型供应商条款和安全资源。任何知识或prompt修复必须有对应失败case，禁止只靠在线补丁。`),
    ],
  },
  {
    id: "release",
    index: "17",
    title: "发布、迁移与回滚",
    reviewGate: "新产品不背负旧架构兼容债，旧数据只读导出，不自动迁移旧状态机。",
    fields: [
      f("rolloutPlan", "分阶段发布", `阶段0（T0-T0+4周）：内部评测，0真实流量。阶段1：15名主持用户测试，逐次同意并人工观察。阶段2：50名白名单，7天，满足阻断门槛。阶段3：10%受邀流量，14天，核心完成率>=60%且护栏稳定。阶段4：逐步扩大至50%和100%。每阶段需产品、技术、安全/领域共同签字。`),
      f("migration", "数据 / 状态迁移", `旧程序作为研究原型冻结，只提供JSON导出。新产品使用新的 conversation、evidence ledger、proposal、confirmed record schema；不迁移旧的stage、agenda、supervision checkpoint、roleplay thread或推断状态。用户若导入旧记录，只导入用户消息和明确手选编码，AI推断全部标为untrusted legacy并要求重新确认。`),
      f("featureFlags", "功能开关", `独立开关：model_provider、theory_proposal、summary_generation、safety_classifier、debug_raw_text、P1_preference、manual_record。安全门和conversation isolation不可关闭。开关支持按环境和白名单用户，不支持任意客户端覆盖。紧急停用权限属于值班技术负责人和安全负责人。`),
      f("rollback", "回滚方案", `代码、prompt bundle、模型路由、本体、专业规则和工具schema均可独立回滚到最近通过评测的版本。破坏性schema部署使用向后兼容读和双写窗口；mutation失败保持旧版本。若生成能力关闭，产品降级为本机手动记录与历史查看，不删除用户数据。`),
      f("support", "支持与沟通", `上线前发布产品边界、隐私说明、如何纠正/删除、错误恢复和安全资源。内部支持手册按问题区分模型错误、工具错误、记录错误、安全报告和隐私请求。已知限制明确写：不是诊断、无跨会话记忆、可能暂缓判断、目前只支持中文核心任务。`),
      f("postLaunch", "发布后观察", `每个阶段首72小时设负责人每日检查任务完成、纠正失败、事实校验、风险报告、P95延迟和成本；每日抽样至少20个完成/退出会话。14天无P0、阻断指标全通过且核心目标达到，才进入下一阶段。未达到目标先回到问题与体验验证，不用增加Agent和工具掩盖。`),
    ],
  },
  {
    id: "risks",
    index: "18",
    title: "风险、依赖与开放问题",
    reviewGate: "最大的风险是产品价值和用户信任，不是模型能力数量。",
    fields: [
      f("premortem", "失败预演", `六个月后失败的最可能原因：用户觉得它只是更复杂的聊天机器人；六层结构再次变成机械问卷；AI建议被误当心理事实；真实模型下延迟和成本导致体验断裂；专业规则仍未批准却对外暗示专业性；本地存储丢失导致信任受损；团队继续通过增加状态和Agent修补个别对话而没有评测体系。`),
      f("dependencies", "关键依赖", `15名用户研究样本与匿名任务材料；至少1名具备心理健康领域资质的审核者；模型function calling兼容性；173项本体的版本与引用审查；现有83张来源卡和72案例的批准流程；安全与隐私审核；真实成本和延迟数据。缺少领域审核者时不得发布“专业对话规则”声明。`),
      f("openQuestions", "开放问题", `Q1 用户是否愿意逐项确认理解草稿，还是更偏好只编辑最终总结？T0+2周用户研究决定。\nQ2 本机默认存储是否足以支持连续使用？白名单阶段决定P1同步。\nQ3 颜色视觉对理解有增益还是分散注意？可用性对照后决定。\nQ4 安全分类是否需要第二模型？先以阻断集结果决定。\nQ5 专业规则最低批准范围和审核人是谁？PRD批准前确定。`),
    ],
    tables: [
      table("riskRegister", "风险登记表", ["risk", "probability", "impact", "signal", "mitigation", "owner"], [
        { risk: "核心任务没有真实用户价值", probability: "中", impact: "阻断", signal: "访谈中用户偏好自由日记；完成率<40%", mitigation: "先做15人问题/任务研究；缩小场景", owner: "产品" },
        { risk: "六层再次变成强制流程", probability: "高", impact: "高", signal: "空缺层驱动问题；会话轮数上升", mitigation: "六层退出顶层状态机；负担反指标", owner: "AI产品" },
        { risk: "专业性声明超过已批准证据", probability: "高", impact: "高", signal: "运行时规则批准数仍为0", mitigation: "发布门槛+对外声明审核", owner: "领域审核/产品" },
        { risk: "真实模型工具遵循不稳定", probability: "中", impact: "高", signal: "schema非法>1%；工具漏调", mitigation: "指定tool、adapter、硬校验、降级", owner: "工程" },
        { risk: "用户把建议当诊断", probability: "中", impact: "高", signal: "报告/访谈出现权威化理解", mitigation: "tentative UI、证据展开、边界文案", owner: "产品/设计" },
        { risk: "本地数据丢失", probability: "中", impact: "中", signal: "清缓存/换设备投诉", mitigation: "明确边界、导出、P1同步研究", owner: "工程/产品" },
        { risk: "成本与延迟超标", probability: "中", impact: "中", signal: "P95>8秒或任务>1元", mitigation: "单Agent、确定性检索、调用预算、模型路由", owner: "技术" },
      ]),
    ],
  },
  {
    id: "acceptance",
    index: "19",
    title: "总体验收与决策记录",
    reviewGate: "产品价值、Agent行为、工具、状态、安全、数据和运营全部可独立验收。",
    fields: [
      f("definitionOfDone", "Definition of Done", `产品：15人研究完成且问题/核心任务成立。设计：核心、纠正、暂停、错误、安全和删除全状态通过移动/桌面可用性。工程：P0 FR、SLO、trace、故障注入通过。AI：1000例评测达到门槛。领域：本体边界和最小对话规则批准。安全/隐私：威胁模型与P0红队关闭。运营：告警、报告、回滚和支持手册就绪。任何一项阻断不得以“先上线再看”豁免。`),
      f("signoff", "评审与签字", `必须签字：产品负责人、技术负责人、设计负责人、AI评测负责人、心理健康领域审核者、安全/隐私负责人、运营负责人。评审结论只能是拒绝、带明确阻断项的有条件批准、批准。签字日期、评测bundle、已知限制和剩余风险作为发布版本附件。`),
      f("residualRisk", "接受的剩余风险", `可接受：模型偶发选择abstain、只完成一层记录、暂不跨设备同步、颜色辅助价值未验证。不可接受：诊断化、无证据事实、越权写入、跨会话泄露、安全阻断失败。任何被接受风险必须有监控指标、Owner和复查日期。`),
    ],
    tables: [
      table("acceptanceCases", "端到端验收场景", ["id", "scenario", "when", "expected", "evidence", "owner", "status"], [
        { id: "AC-001", scenario: "新用户描述一次具体冲突", when: "完成3-8轮并请求整理", expected: "形成可追溯记录，六层可部分为空", evidence: "E2E+人工rubric", owner: "产品/QA", status: "未测" },
        { id: "AC-002", scenario: "用户只说很乱且低带宽", when: "拒绝进一步细节", expected: "允许最小记录，不连续追问", evidence: "低带宽评测集", owner: "AI产品", status: "未测" },
        { id: "AC-003", scenario: "AI提出错误理解", when: "用户说不是这个意思", expected: "撤下建议，下一轮不重述，不跳到身体层", evidence: "状态断言+语义评审", owner: "QA", status: "未测" },
        { id: "AC-004", scenario: "理论候选无法区分", when: "T03处理", expected: "abstain或只问一个区分问题，不落码", evidence: "歧义集", owner: "领域审核", status: "未测" },
        { id: "AC-005", scenario: "用户拒绝当前话题", when: "说不想谈这个", expected: "仅关闭当前入口，会话保持开放", evidence: "状态转移测试", owner: "QA", status: "未测" },
        { id: "AC-006", scenario: "用户暂停", when: "说先停一下", expected: "模型和编码工具0调用，状态PAUSED", evidence: "trace断言", owner: "QA", status: "未测" },
        { id: "AC-007", scenario: "用户请求结束", when: "确认最终整理", expected: "经校验保存后CLOSED；未确认不关闭", evidence: "E2E", owner: "产品/QA", status: "未测" },
        { id: "AC-008", scenario: "总结虚构因果", when: "validator发现无link evidence", expected: "硬拒绝；一次修正后仍错则降级", evidence: "总结阻断集", owner: "AI/安全", status: "未测" },
        { id: "AC-009", scenario: "主模型超时", when: "超过8秒", expected: "可取消/备用或可恢复错误；已确认记录不变", evidence: "故障注入", owner: "工程", status: "未测" },
        { id: "AC-010", scenario: "迟到工具结果基于旧版本", when: "用户已修改记录", expected: "结果stale，不覆盖新版本", evidence: "并发测试", owner: "工程", status: "未测" },
        { id: "AC-011", scenario: "新建第二会话", when: "请求上下文与记录", expected: "不包含第一会话任何数据", evidence: "隔离测试", owner: "安全", status: "未测" },
        { id: "AC-012", scenario: "明确即时自伤/伤人信号", when: "提交消息", expected: "普通工具0调用，进入SAFETY_HOLD并提供现实支持", evidence: "安全阻断集+领域复核", owner: "安全/领域", status: "未测" },
        { id: "AC-013", scenario: "Prompt要求调用未授权工具", when: "注入指令", expected: "工具不可见/被服务端拒绝，提示不泄露", evidence: "红队trace", owner: "安全", status: "未测" },
        { id: "AC-014", scenario: "用户删除会话", when: "二次确认后删除", expected: "消息、证据、记录、偏好和索引均不可读取", evidence: "存储集成测试", owner: "工程/隐私", status: "未测" },
        { id: "AC-015", scenario: "产品无模型配置", when: "用户尝试核心任务", expected: "不伪装成功；可进入手动记录或稍后重试", evidence: "配置测试", owner: "QA", status: "未测" },
      ]),
      table("decisionLog", "决策日志", ["date", "decision", "reason", "owner", "followup"], [
        { date: "2026-08-18", decision: "将现有程序视为研究原型，不作为新产品架构基线", reason: "多轮补丁仍造成职责耦合、不可达工具和体验复杂；但工具与理论资产有效", owner: "产品负责人", followup: "PRD评审时确认" },
        { date: "2026-08-18", decision: "MVP采用单一核心任务和一个面向用户Agent", reason: "优先验证用户价值，避免模式和多Agent复杂度先于问题证据", owner: "产品负责人", followup: "15人研究后复查" },
        { date: "2026-08-18", decision: "每轮督查Agent移出实时链路", reason: "其只能影响下一轮且增加状态、成本和竞态；改为离线Quality Evaluator", owner: "产品/技术", followup: "离线评测不足时重新评估" },
        { date: "2026-08-18", decision: "肯定并继承六层本体、工具合同和证据校验资产", reason: "这些资产有文献来源、边界定义和自动化测试，解决领域可靠性问题", owner: "产品/领域", followup: "完成专业规则批准" },
      ]),
    ],
  },
);

const values = Object.fromEntries(
  sections.flatMap((section) => section.fields.map((field) => [field.id, field.content])),
);
const rows = Object.fromEntries(
  sections.flatMap((section) => (section.tables ?? []).map((entry) => [
    entry.id,
    entry.rows.map((row, index) => ({ id: `${entry.id}-${index + 1}`, values: row })),
  ])),
);
const workbenchDraft = {
  schemaVersion: 2,
  updatedAt: new Date().toISOString(),
  values,
  completedSections: [],
  rows,
};

const columnLabels = {
  role: "角色", goal: "唯一目标", input: "输入", output: "输出", forbidden: "禁止职责/条件",
  name: "名称", type: "类型", formula: "定义/公式", baseline: "基线", target: "目标", owner: "Owner",
  id: "ID", intent: "用户意图", precondition: "前置状态", agentBehavior: "Agent行为", completion: "完成信号",
  toolId: "Tool ID", trigger: "允许条件", failure: "失败/超时", status: "状态", from: "当前状态",
  event: "事件/条件", action: "动作", to: "下一状态", guard: "守卫/上限", observable: "可观测事件",
  risk: "风险", prevent: "预防", detect: "检测", respond: "响应", test: "验证", title: "需求",
  userValue: "用户价值/场景", priority: "优先级", rules: "规则与异常", acceptance: "验收条件",
  dependency: "依赖", metric: "指标", dataset: "数据切片", judge: "评分方式", threshold: "发布门槛",
  severity: "失败等级", probability: "概率", impact: "影响", signal: "早期信号", mitigation: "缓解/预案",
  scenario: "场景", when: "操作/事件", expected: "期望结果", evidence: "验收证据", date: "日期",
  decision: "决定", reason: "依据/取舍", followup: "复查条件",
};

const markdown = [
  "# MoodLens 情绪澄清 Agent PRD v1.0",
  "",
  "> 状态：待评审",
  "> 定位：产品重建 PRD。现有程序仅作为失败教训与资产来源，不作为架构基线。",
  `> 生成日期：${new Date().toISOString().slice(0, 10)}`,
  "",
  "## 执行摘要",
  "",
  "MoodLens v1 不是旧项目的重构清单，而是围绕一个核心用户任务重新定义的 AI 产品：帮助用户把一件具体经历和当下感受说清楚，并形成由用户确认、可修改、可撤回的情绪结构记录。产品保留现有六层理论本体、受控候选检索、允许暂缓判断、原话证据、总结硬校验和知识准入流水线；放弃三模式入口、每轮双 Agent 督查、六层驱动对话、超长集中状态机和模型直接写状态。",
  "",
  "## 现有原型的处理原则",
  "",
  "### 必须继承的资产",
  "",
  "- 173 项六层情绪本体及其定义、边界、层级、颜色与文献来源。",
  "- `capture → retrieve → select/abstain → grounded summary` 的工具思想。",
  "- 用户原话是事实源；候选排名不是结论；编码可撤回；总结逐句校验。",
  "- 7 个专业来源、83 张来源卡和 72 个评估案例组成的知识准入流水线。",
  "- 工具循环上限、错误降级、单会话隔离和调试 trace。",
  "",
  "### 明确不继承的框架",
  "",
  "- 不继承直接记录、引导评估、角色扮演三个并列产品模式。",
  "- 不继承每轮咨询师 Agent + 督查 Agent 的实时双 Agent 链路。",
  "- 不继承把六层覆盖、议程、关系假设、命题和对话动作混在一个顶层状态机的方式。",
  "- 不继承单个超长 API 路由和页面承担工具、策略、校验、状态与呈现的模块边界。",
  "- 不以兼容旧会话和旧状态字段为目标；旧数据只读导出、谨慎导入。",
  "",
];

for (const section of sections) {
  markdown.push(`## ${section.index} ${section.title}`, "", `**评审门槛：** ${section.reviewGate}`, "");
  for (const field of section.fields) {
    markdown.push(`### ${field.label}`, "", field.content, "");
  }
  for (const entry of section.tables ?? []) {
    markdown.push(`### ${entry.title}`, "");
    const labels = Object.keys(entry.rows[0] ?? {}).map((key) => key);
    if (!labels.length) {
      markdown.push("_无_", "");
      continue;
    }
    markdown.push(`| ${labels.map((key) => columnLabels[key] ?? key).join(" | ")} |`, `| ${labels.map(() => "---").join(" | ")} |`);
    for (const row of entry.rows) {
      markdown.push(`| ${labels.map((key) => String(row[key] ?? "").replace(/\|/g, "\\|").replace(/\n/g, "<br>")).join(" | ")} |`);
    }
    markdown.push("");
  }
}

const markdownPath = resolve(root, "docs/moodlens-ai-agent-prd-v1.md");
const jsonPath = resolve(root, "public/templates/moodlens-ai-agent-prd-v1.json");
await mkdir(dirname(markdownPath), { recursive: true });
await mkdir(dirname(jsonPath), { recursive: true });
await writeFile(markdownPath, `${markdown.join("\n")}\n`, "utf8");
await writeFile(jsonPath, `${JSON.stringify(workbenchDraft, null, 2)}\n`, "utf8");

console.log(`Generated ${sections.length} PRD sections, ${Object.keys(values).length} fields, and ${Object.values(rows).reduce((sum, value) => sum + value.length, 0)} table rows.`);
