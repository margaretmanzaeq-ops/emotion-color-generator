"use client";

import { useEffect, useMemo, useState } from "react";

type ArchitectureView = "system" | "loop" | "stack" | "refinement";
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

const healthLabels: Record<Health, string> = {
  stable: "稳定",
  attention: "需观察",
  risk: "优先精修",
};

const nodes: ArchitectureNode[] = [
  {
    id: "client",
    index: "01",
    lane: "体验层",
    title: "对话客户端",
    subtitle: "记录、评估与角色扮演入口",
    health: "attention",
    responsibility: "呈现微信式对话、六层画布和会话进度，并把当前设备上的状态提交给服务端。",
    input: ["用户消息", "模式与角色设定", "本地会话快照"],
    output: ["POST /api/chat", "画布修正", "交流偏好"],
    technologies: ["React 19", "Next.js App Router", "TypeScript", "localStorage"],
    code: ["app/page.tsx", "app/globals.css"],
    upstream: ["storage"],
    downstream: ["api"],
    risks: ["页面组件体积较大", "状态与视图耦合", "缺少 turnId 防止重复提交"],
    refinements: ["拆分会话 Hook 与画布组件", "增加请求幂等标识", "补充超时与重试状态"],
  },
  {
    id: "api",
    index: "02",
    lane: "编排层",
    title: "会话 API 入口",
    subtitle: "校验请求并启动单轮编排",
    health: "risk",
    responsibility: "接收会话快照、读取模型配置、限制上下文体积，并组织本轮所有后台步骤。",
    input: ["最近 80 条消息", "ConversationState", "EmotionCanvas"],
    output: ["replyMessages", "新状态", "工具轨迹与诊断信息"],
    technologies: ["Next.js Route Handler", "Cloudflare Workers", "Fetch API"],
    code: ["app/api/chat/route.ts:1861"],
    upstream: ["client"],
    downstream: ["intent", "observer", "summary"],
    risks: ["单文件承担过多职责", "公开部署缺少认证与限流", "客户端状态可发生版本漂移"],
    refinements: ["拆出 orchestrator 服务", "加入 sessionId/turnId/stateVersion", "增加调用配额与访问控制"],
  },
  {
    id: "intent",
    index: "03",
    lane: "编排层",
    title: "意图与边界路由",
    subtitle: "区分继续、跳题、暂停、整理与结束",
    health: "stable",
    responsibility: "先用确定性规则识别高价值控制意图，避免把暂停或拒绝错误交给模型决定。",
    input: ["最新用户消息", "sessionCommand"],
    output: ["ConversationIntent", "边界范围", "是否进入确定性分支"],
    technologies: ["TypeScript 规则", "有限状态分支"],
    code: ["app/api/chat/route.ts:726", "app/api/chat/route.ts:1909"],
    upstream: ["api"],
    downstream: ["state", "observer"],
    risks: ["纯关键词规则可能误解语境", "简短回答需要结合上一轮行为"],
    refinements: ["记录 lastAssistantAct", "为每种确认对象建立显式 ID", "增加否定与部分同意测试"],
  },
  {
    id: "observer",
    index: "04",
    lane: "模型层",
    title: "对话观察者",
    subtitle: "抽取证据、过程信号与暂时假设",
    health: "attention",
    responsibility: "审计完整上下文，只提交用户原话证据、候选线索和可撤回的心理结构建议。",
    input: ["系统协议", "历史消息", "当前画布"],
    output: ["TurnObservation", "待检索线索", "修订建议"],
    technologies: ["DeepSeek tool calling", "JSON Schema", "证据过滤器"],
    code: ["app/api/chat/route.ts:174", "app/api/chat/route.ts:2290"],
    upstream: ["intent", "llm"],
    downstream: ["retrieval", "state"],
    risks: ["每轮审计完整历史，延迟较高", "模型可能重复抽取旧线索"],
    refinements: ["区分新证据与历史证据", "对无新事实的控制消息跳过审计", "记录观察结果版本"],
  },
  {
    id: "retrieval",
    index: "05",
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
    index: "06",
    lane: "模型层",
    title: "理论编码选择器",
    subtitle: "选择、替换、移除或暂缓",
    health: "stable",
    responsibility: "对照候选定义和边界，只允许写入已召回的代码；证据不足时提出区分性问题。",
    input: ["候选编码", "用户证据", "当前画布"],
    output: ["CanvasChange", "abstention", "clarificationQuestion"],
    technologies: ["DeepSeek tool calling", "白名单校验", "有限尝试次数"],
    code: ["app/api/chat/route.ts:2506"],
    upstream: ["retrieval", "llm"],
    downstream: ["state", "canvas"],
    risks: ["同一轮可能产生多次模型调用", "置信度仍由模型自报"],
    refinements: ["按层统计弃权率", "增加候选边界对比测试", "把高风险层设为用户确认后写入"],
  },
  {
    id: "state",
    index: "07",
    lane: "编排层",
    title: "会话状态机",
    subtitle: "维护阶段、假设、边界与收敛",
    health: "attention",
    responsibility: "把观察结果转成可计算状态，记录待回答问题、待校准假设、已解决焦点与禁止复述内容，并控制阶段前进和总结准备度。",
    input: ["TurnObservation", "上一轮状态", "画布变化量"],
    output: ["ConversationState", "DialogueProposition", "propositionId", "resolvedFocus", "alreadyAnswered"],
    technologies: ["TypeScript FSM", "确定性收敛规则"],
    code: ["lib/emotion-canvas.ts:77", "lib/dialogue-policy.ts:230", "app/api/chat/route.ts:853"],
    upstream: ["intent", "observer", "selector"],
    downstream: ["planner", "response"],
    risks: ["状态目前由客户端回传", "跨很长对话的禁复述列表有长度上限", "命题提取仍依赖最终回复中的陈述句"],
    refinements: ["加入状态迁移日志与版本", "将会话状态迁移到服务端持久化", "为命题增加可视化审计时间线"],
  },
  {
    id: "planner",
    index: "08",
    lane: "编排层",
    title: "对话调度器",
    subtitle: "每轮只选择一个交流动作",
    health: "stable",
    responsibility: "根据投入度、回答负担、边界和当前阶段选择唯一交流动作；纠错轮禁止跳层，身体提问必须通过领域准入。",
    input: ["ConversationIntent", "ConversationState", "TurnObservation"],
    output: ["DialoguePlan", "questionPolicy", "领域准入矩阵", "prohibited"],
    technologies: ["规则优先级", "动作库", "问题预算", "阶段前置条件"],
    code: ["lib/dialogue-policy.ts:145"],
    upstream: ["state"],
    downstream: ["response"],
    risks: ["动作正确不等于表达一定正确", "focus 可能被模型写得过于抽象", "用户主动跨领域时仍依赖观察者正确识别"],
    refinements: ["为每种动作建立成功指标", "校验 focus 是否包含用户语境", "为主动跨领域建立更多口语评测"],
  },
  {
    id: "response",
    index: "09",
    lane: "模型层",
    title: "对话者与回复护栏",
    subtitle: "自然表达并阻止循环和封闭回复",
    health: "attention",
    responsibility: "执行唯一 DialoguePlan，拆分短气泡，并在输出后检查已解决焦点复述、无依据身体内容、问题数量和封闭式表达。",
    input: ["DialoguePlan", "TurnObservation", "DialogueProposition", "模型自由文本"],
    output: ["2-4 个短气泡", "下一轮问题", "修复轨迹"],
    technologies: ["DeepSeek", "确定性回复分支", "输出后校验"],
    code: ["lib/dialogue-policy.ts:265", "app/api/chat/route.ts:2167"],
    upstream: ["planner", "llm", "state"],
    downstream: ["client"],
    risks: ["同义词级语义改写仍难以完全用字符相似度判断", "自由表达可能暴露系统措辞"],
    refinements: ["建立同义改写评测", "扩充领域越界评测", "按动作定义回复结构契约"],
  },
  {
    id: "summary",
    index: "10",
    lane: "模型层",
    title: "结构化总结器",
    subtitle: "生成受证据约束的阶段或最终描述",
    health: "stable",
    responsibility: "逐句提交情景、体验、意义、需要、回应和边界，并由服务端核验证据、关系与编码域。",
    input: ["完整对话", "当前画布", "summary protocol v3"],
    output: ["NarrativeUnit[]", "EmotionSummary", "安全降级描述"],
    technologies: ["结构化工具调用", "逐句证据校验", "最多两次尝试"],
    code: ["app/api/chat/route.ts:1084", "app/api/chat/route.ts:1453"],
    upstream: ["api", "llm"],
    downstream: ["client"],
    risks: ["协议复杂，提示词和校验成本高", "总结质量尚缺人工盲评"],
    refinements: ["建立总结评分量表", "跟踪降级率", "抽离独立 summary service"],
  },
  {
    id: "knowledge",
    index: "11",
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
    index: "12",
    lane: "基础设施",
    title: "模型服务",
    subtitle: "OpenAI 兼容的 DeepSeek Chat Completions",
    health: "attention",
    responsibility: "提供观察、理论选择、自然回复和结构化总结四类能力，API Key 只在服务端读取。",
    input: ["system prompt", "messages", "tools", "tool_choice"],
    output: ["assistant message", "tool_calls", "token usage"],
    technologies: ["deepseek-v4-flash", "Chat Completions", "45 秒超时"],
    code: ["app/api/chat/route.ts:1816"],
    upstream: ["api"],
    downstream: ["observer", "selector", "response", "summary"],
    risks: ["单轮最多多次调用", "供应商波动", "对话内容会发送至外部 API"],
    refinements: ["按阶段记录延迟与 token", "设置模型降级策略", "增加供应商级错误监控"],
  },
  {
    id: "storage",
    index: "13",
    lane: "基础设施",
    title: "本地状态与部署",
    subtitle: "设备内保存，Cloudflare Worker 提供服务",
    health: "attention",
    responsibility: "将对话、画布和偏好保存在当前浏览器；通过 vinext 构建并运行在 Cloudflare Worker。",
    input: ["会话快照", "环境变量", "静态资源"],
    output: ["恢复后的工作区", "Worker 响应", "本地构建产物"],
    technologies: ["localStorage", "vinext", "Vite 8", "Cloudflare Workers"],
    code: ["app/page.tsx:456", "vite.config.ts", "worker/index.ts"],
    upstream: ["client"],
    downstream: ["client", "api"],
    risks: ["换设备无法恢复", "清理浏览器会丢失会话", "部署接口需要认证与限流"],
    refinements: ["提供本地导出与恢复", "增加数据保留说明", "上线前启用访问控制"],
  },
  {
    id: "canvas",
    index: "14",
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
    downstream: ["client", "observer", "summary"],
    risks: ["编码专业含义对普通用户可能过重", "颜色可能被误读为强度或诊断"],
    refinements: ["把证据放在标签之前", "增加非诊断边界提示", "验证颜色在无障碍模式下的区分度"],
  },
];

const stack = [
  ["界面", "React 19 + Next.js 16", "对话、画布、架构工具台", "运行中"],
  ["语言", "TypeScript 5.9", "前后端类型与状态模型", "运行中"],
  ["模型", "DeepSeek Chat Completions", "观察、选择、表达、总结", "运行中"],
  ["部署", "Cloudflare Workers + vinext", "服务端 API 与静态页面", "运行中"],
  ["知识", "JSON 本体 + Node 编译脚本", "173 项编码与专业规则治理", "运行中"],
  ["持久化", "浏览器 localStorage", "设备内会话、偏好和画布", "运行中"],
  ["数据库", "Drizzle + D1", "未来云端状态预留", "未启用"],
  ["质量", "Node Test + ESLint", "回归测试、构建与静态检查", "37 项通过"],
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
  ["system", "系统全景"],
  ["loop", "循环修复"],
  ["stack", "技术栈"],
  ["refinement", "精修清单"],
];

const storageKey = "moodlens-architecture-refinements-v1";

export default function ArchitectureWorkbench() {
  const [view, setView] = useState<ArchitectureView>("system");
  const [activeId, setActiveId] = useState("api");
  const [completed, setCompleted] = useState<string[]>([]);
  const [copyState, setCopyState] = useState("复制精修简报");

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
          <div><strong>14</strong><span>系统节点</span></div>
          <div><strong>173</strong><span>本体编码</span></div>
          <div><strong>37</strong><span>回归测试</span></div>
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
            <header><span>Before</span><h3>旧链路：状态已确认，表达仍自由</h3></header>
            <ol>
              <li><b>01</b><div><strong>用户：“是的”</strong><p>只按词面识别简短确认。</p></div></li>
              <li><b>02</b><div><strong>模型重新审计整段对话</strong><p>可能再次抽取旧证据与旧假设。</p></div></li>
              <li><b>03</b><div><strong>状态标为 confirmed</strong><p>状态正确，但没有约束表达。</p></div></li>
              <li><b>04</b><div><strong>模型自由生成回复</strong><p>换几个词再次复述已确认理解。</p></div></li>
              <li><b>05</b><div><strong>字符串防重复漏检</strong><p>没有问号时，循环预算也不会增加。</p></div></li>
            </ol>
          </section>
          <section className="loopColumn loopAfter">
            <header><span>Current</span><h3>新链路：确认本身就是状态迁移</h3></header>
            <ol>
              <li><b>01</b><div><strong>用户：“是的”</strong><p>结合上一轮假设和会话状态判断对象。</p></div></li>
              <li><b>02</b><div><strong>进入 confirmation_transition</strong><p>由服务端把假设升级为 confirmed。</p></div></li>
              <li><b>03</b><div><strong>跳过模型与历史审计</strong><p>不重复提取旧线索，token 消耗为零。</p></div></li>
              <li><b>04</b><div><strong>调度器选择下一动作</strong><p>沿当前阶段生成唯一新焦点。</p></div></li>
              <li><b>05</b><div><strong>确定性短回复</strong><p>一句自然承接加一个新问题，不复述假设。</p></div></li>
            </ol>
          </section>
          <aside className="loopContract">
            <span>Response Contract</span>
            <strong>确认轮 = 自然承接 + 新焦点</strong>
            <code>modelCalls: 0</code><code>toolCalls: 0</code><code>phase: confirmation_transition</code>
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
