"use client";

import { useEffect, useState } from "react";
import {
  architectureCategories,
  architectureEdges,
  architectureNodes,
  collaborationScenarios,
  productionEvolution,
  technologyStack,
  type ArchitectureCategory,
  type ArchitectureNode,
  type CouplingMode,
} from "./architecture-data";
import styles from "./architecture.module.css";

type WorkbenchView = "map" | "flow" | "stack";
type RuntimeAgent = {
  configured: boolean;
  enabled: boolean;
  provider: string;
  model: string;
  endpoint: string;
  source: string;
  availability?: string;
};
type RuntimeSnapshot = {
  agents: Record<"consultant" | "worksheet" | "supervision" | "atmosphere", RuntimeAgent>;
  services: { imageGeneration: RuntimeAgent };
};

const agentRuntimeIds: Record<string, keyof RuntimeSnapshot["agents"]> = {
  consultant_agent: "consultant",
  worksheet_agent: "worksheet",
  supervisor_agent: "supervision",
  atmosphere_agent: "atmosphere",
};

const statusLabels = {
  live: "当前运行",
  conditional: "条件触发",
  local_only: "仅本地开放",
  governance: "离线治理",
} as const;

const couplingLabels: Record<CouplingMode, string> = {
  sync: "同步调用",
  async: "异步旁路",
  read_only: "只读数据",
  state: "状态写入",
  validation: "验证门",
  deployment: "部署依赖",
};

const agentMatrix = [
  ["咨询师 Agent", "每个有效用户轮", "是", "对话状态；整理轮可提交画布", "直接回复用户"],
  ["调查工作表 Agent", "主 Agent 之前", "是，失败会确定性降级", "工作表 revision", "不直接可见"],
  ["督察 Agent", "同步边界请示 / 异步事件调度", "边界请示等待；事后审阅不等待", "短期 checkpoint", "仅安全接管时可见"],
  ["氛围观察 Agent", "普通轮、画布提交、结束", "否", "独立 atmosphere state", "只通过环境变化可见"],
] as const;

function compact(value: string) {
  return value.toLowerCase().replace(/\s+/g, "");
}

function runtimeForNode(node: ArchitectureNode, runtime: RuntimeSnapshot | null) {
  const agentId = agentRuntimeIds[node.id];
  if (agentId) return runtime?.agents[agentId];
  if (node.id === "image_service") return runtime?.services.imageGeneration;
  return null;
}

function runtimeLabel(runtime: RuntimeAgent | null | undefined, loading: boolean) {
  if (loading && !runtime) return "读取线上状态…";
  if (!runtime) return "";
  if (runtime.availability === "local_only") return `${runtime.model || "模型"} · 线上未开放`;
  if (runtime.configured && runtime.enabled) return `${runtime.model} · 已接入`;
  if (runtime.configured) return `${runtime.model} · 已配置未启用`;
  return "模型未配置";
}

export default function ArchitectureWorkbench() {
  const [view, setView] = useState<WorkbenchView>("map");
  const [category, setCategory] = useState<ArchitectureCategory | "all">("all");
  const [selectedId, setSelectedId] = useState("consultant_agent");
  const [scenarioId, setScenarioId] = useState<(typeof collaborationScenarios)[number]["id"]>("ordinary");
  const [query, setQuery] = useState("");
  const [runtime, setRuntime] = useState<RuntimeSnapshot | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetch("/api/agent-runtime", { cache: "no-store" })
        .then(async (response) => response.ok ? response.json() as Promise<RuntimeSnapshot> : null)
        .then((snapshot) => setRuntime(snapshot))
        .catch(() => undefined)
        .finally(() => setRuntimeLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const selected = architectureNodes.find((node) => node.id === selectedId) ?? architectureNodes[0];
  const connectedEdges = architectureEdges.filter((edge) => edge.from === selected.id || edge.to === selected.id);
  const connectedIds = new Set(connectedEdges.flatMap((edge) => [edge.from, edge.to]));
  const normalizedQuery = compact(query);
  const visibleCategories = architectureCategories.filter((item) => category === "all" || item.id === category);
  const visibleNodes = (categoryId: ArchitectureCategory) => architectureNodes.filter((node) => {
    if (node.category !== categoryId) return false;
    if (!normalizedQuery) return true;
    return compact([node.name, node.kind, node.summary, ...node.tools, ...node.evidence].join(" ")).includes(normalizedQuery);
  });
  const activeScenario = collaborationScenarios.find((scenario) => scenario.id === scenarioId) ?? collaborationScenarios[0];

  function selectNode(id: string) {
    setSelectedId(id);
    setCategory("all");
  }

  return (
    <section className={styles.workbench} aria-label="MoodLens 后端架构交互工具台">
      <div className={styles.viewTabs} role="tablist" aria-label="架构查看方式">
        <button type="button" role="tab" aria-selected={view === "map"} onClick={() => setView("map")}><span>01</span><strong>系统组件与耦合</strong><small>角色、Harness、工具与状态</small></button>
        <button type="button" role="tab" aria-selected={view === "flow"} onClick={() => setView("flow")}><span>02</span><strong>Agent 执行时序</strong><small>同步主链与异步旁路</small></button>
        <button type="button" role="tab" aria-selected={view === "stack"} onClick={() => setView("stack")}><span>03</span><strong>技术栈与演进</strong><small>当前真实状态与生产路线</small></button>
      </div>

      {view === "map" && (
        <div className={styles.mapView}>
          <header className={styles.mapToolbar}>
            <div className={styles.categoryFilters} aria-label="架构分类筛选">
              <button type="button" className={category === "all" ? styles.filterActive : ""} onClick={() => setCategory("all")}>全部 33 个装置</button>
              {architectureCategories.map((item) => (
                <button type="button" className={category === item.id ? styles.filterActive : ""} onClick={() => setCategory(item.id)} key={item.id}>{item.label}</button>
              ))}
            </div>
            <label className={styles.searchBox}><span>搜索装置</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Agent、工具名、模块…" /></label>
          </header>

          <div className={styles.explorerLayout}>
            <div className={styles.deviceMap}>
              <div className={styles.mapLegend}>
                <span><i data-tone="selected" />当前查看</span>
                <span><i data-tone="related" />直接耦合</span>
                <span><i data-tone="normal" />其它装置</span>
                <strong>点击任意装置查看输入、输出、边界和双向关系</strong>
              </div>
              {visibleCategories.map((categoryItem) => {
                const nodes = visibleNodes(categoryItem.id);
                if (!nodes.length) return null;
                return (
                  <section className={styles.deviceLayer} key={categoryItem.id}>
                    <header>
                      <div><span>{categoryItem.eyebrow}</span><h2>{categoryItem.label}</h2></div>
                      <p>{categoryItem.description}</p>
                    </header>
                    <div className={styles.deviceGrid}>
                      {nodes.map((node) => {
                        const nodeRuntime = runtimeForNode(node, runtime);
                        return (
                          <button
                            type="button"
                            key={node.id}
                            className={styles.deviceCard}
                            data-selected={node.id === selected.id}
                            data-related={node.id !== selected.id && connectedIds.has(node.id)}
                            onClick={() => setSelectedId(node.id)}
                          >
                            <span>{node.index}</span>
                            <div><strong>{node.name}</strong><small>{node.kind}</small></div>
                            <i data-status={node.status}>{statusLabels[node.status]}</i>
                            {nodeRuntime && <b>{runtimeLabel(nodeRuntime, runtimeLoading)}</b>}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>

            <aside className={styles.inspector} aria-live="polite">
              <header>
                <span>{selected.index} · {architectureCategories.find((item) => item.id === selected.category)?.label}</span>
                <h2>{selected.name}</h2>
                <p>{selected.summary}</p>
                <div><i data-status={selected.status}>{statusLabels[selected.status]}</i><strong>{connectedEdges.length} 条直接耦合</strong></div>
              </header>
              <dl className={styles.nodeMeta}>
                <div><dt>运行位置</dt><dd>{selected.execution}</dd></div>
                <div><dt>接口形态</dt><dd>{selected.api}</dd></div>
              </dl>
              {runtimeForNode(selected, runtime) && (
                <div className={styles.liveRuntime}>
                  <span>当前模型连接</span>
                  <strong>{runtimeLabel(runtimeForNode(selected, runtime), runtimeLoading)}</strong>
                  <small>{runtimeForNode(selected, runtime)?.endpoint || "服务端脱敏连接"}</small>
                </div>
              )}
              <div className={styles.inspectorColumns}>
                <section><h3>它负责什么</h3><ul>{selected.responsibility.map((item) => <li key={item}>{item}</li>)}</ul></section>
                <section><h3>明确不负责</h3><ul>{selected.boundaries.map((item) => <li key={item}>{item}</li>)}</ul></section>
              </div>
              <div className={styles.ioContract}>
                <section><h3>输入合同</h3>{selected.inputs.map((item) => <span key={item}>{item}</span>)}</section>
                <section><h3>输出合同</h3>{selected.outputs.map((item) => <span key={item}>{item}</span>)}</section>
              </div>
              {selected.tools.length > 0 && <section className={styles.toolList}><h3>真实工具合同</h3><div>{selected.tools.map((tool) => <code key={tool}>{tool}</code>)}</div></section>}
              <section className={styles.couplingInspector}>
                <div className={styles.inspectorTitle}><h3>直接耦合关系</h3><span>点击跳转到关联装置</span></div>
                <div>
                  {connectedEdges.map((edge) => {
                    const outgoing = edge.from === selected.id;
                    const targetId = outgoing ? edge.to : edge.from;
                    const target = architectureNodes.find((node) => node.id === targetId)!;
                    return (
                      <button type="button" onClick={() => selectNode(targetId)} key={`${edge.from}-${edge.to}-${edge.contract}`}>
                        <span>{outgoing ? "输出到" : "输入自"}</span>
                        <strong>{target.name}</strong>
                        <i>{couplingLabels[edge.mode]}</i>
                        <small>{edge.contract}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
              <details className={styles.implementationEvidence}>
                <summary>查看实现依据</summary>
                <div>{selected.evidence.map((item) => <code key={item}>{item}</code>)}</div>
              </details>
            </aside>
          </div>
        </div>
      )}

      {view === "flow" && (
        <div className={styles.flowView}>
          <header className={styles.sectionIntro}>
            <div><span>Runtime orchestration</span><h2>单轮 Agent 执行时序与状态流</h2></div>
            <p>这里展示 Harness 如何区分“用户必须等待的同步主链”和“不会阻塞回复的异步旁路”。选择不同场景可查看调用顺序、局部 Tool Loop 与状态所有权。</p>
          </header>
          <div className={styles.scenarioTabs} role="tablist" aria-label="协同场景">
            {collaborationScenarios.map((scenario) => <button type="button" role="tab" aria-selected={scenario.id === activeScenario.id} onClick={() => setScenarioId(scenario.id)} key={scenario.id}>{scenario.label}</button>)}
          </div>
          <section className={styles.scenarioPanel}>
            <header><span>{activeScenario.label}</span><p>{activeScenario.description}</p></header>
            <ol className={styles.stepTimeline}>
              {activeScenario.steps.map(([index, owner, action, mode]) => (
                <li key={`${activeScenario.id}-${index}`}>
                  <b>{index}</b><div><span>{owner}</span><p>{action}</p></div><i>{mode}</i>
                </li>
              ))}
            </ol>
          </section>
          <section className={styles.collaborationRules}>
            <article><span>01</span><strong>单一回复所有权</strong><p>普通用户可见回复只由咨询师 Agent 产生，记录表、氛围和事后督察都不能抢占话语权。</p></article>
            <article><span>02</span><strong>同步最少化</strong><p>主链只等待工作表、硬护栏和咨询师；氛围观察与事后督察异步执行，控制端到端延迟。</p></article>
            <article><span>03</span><strong>模型不直接落状态</strong><p>所有 Agent 先提交工具合同，服务端再进行白名单、证据、版本和时效校验。</p></article>
            <article><span>04</span><strong>状态所有权清晰</strong><p>对话线程拥有画布、工作表和检查点；Agent 只返回版本化增量，不能跨 conversationId 读取。</p></article>
          </section>
          <section className={styles.agentMatrixSection}>
            <div className={styles.inspectorTitle}><h3>Agent 协作矩阵</h3><span>触发时机、阻塞关系与写入权限</span></div>
            <div className={styles.agentMatrix}>
              <header><span>Agent</span><span>何时触发</span><span>是否阻塞</span><span>可写状态</span><span>用户可见性</span></header>
              {agentMatrix.map((row) => <div key={row[0]}>{row.map((cell) => <span key={cell}>{cell}</span>)}</div>)}
            </div>
          </section>
        </div>
      )}

      {view === "stack" && (
        <div className={styles.stackView}>
          <header className={styles.sectionIntro}>
            <div><span>Technology & product maturity</span><h2>技术选择既展示实现，也说明产品阶段</h2></div>
            <p>专业的技术栈不是堆名词，而是说明“为什么这样选、当前边界是什么、下一阶段如何演进”。以下内容全部来自当前仓库和部署配置。</p>
          </header>
          <section className={styles.stackLayers}>
            {technologyStack.map((item, index) => (
              <article key={item.layer}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <div><small>技术层</small><h3>{item.layer}</h3></div>
                <strong>{item.current}</strong>
                <p>{item.purpose}</p>
                <aside><b>真实边界</b>{item.boundary}</aside>
              </article>
            ))}
          </section>
          <section className={styles.pmDecisions}>
            <div className={styles.inspectorTitle}><h3>关键产品架构判断</h3><span>适合 AI 产品经理面试的决策表达</span></div>
            <div>
              <article><strong>为什么可以定义为四个逻辑 Agent？</strong><p>不是因为存在四条 API，而是因为四个角色分别拥有独立提示合同、输入输出 Schema、工具权限、调度策略和状态边界，用于隔离用户回应、证据记录、质量约束和视觉旁路四种权力。</p></article>
              <article><strong>为什么系统级路线是 Harness？</strong><p>调用图、同步与异步、失败降级、版本校验和状态写入都由确定性代码控制；只有咨询师与氛围观察在自己的受限路径内运行 bounded Tool Loop，因此它不是自由运行的自治 Agent swarm。</p></article>
              <article><strong>为什么保留大量确定性装置？</strong><p>模型擅长理解与生成，但证据校验、状态写入、版本时效和安全硬边界必须可测试、可复现、可审计。</p></article>
              <article><strong>为什么旁路异步？</strong><p>氛围和事后督察能增加体验与质量，但不应该扩大用户等待时间；只有真正影响当前安全或职能边界的决定进入同步路径。</p></article>
              <article><strong>为什么公开说明 MVP 缺口？</strong><p>当前 localStorage/IndexedDB 适合无登录评审 Demo，但不伪装成生产数据库。明确 Beta、Workflow 与 Production 路线本身就是产品成熟度。</p></article>
            </div>
          </section>
          <section className={styles.evolutionSection}>
            <div className={styles.inspectorTitle}><h3>从招聘 Demo 到生产系统</h3><span>能力演进而不是技术堆叠</span></div>
            <div className={styles.evolutionTable}>
              <header><span>阶段</span><span>架构所有权</span><span>产品价值</span><span>下一步</span></header>
              {productionEvolution.map((row) => <div key={row[0]}>{row.map((cell) => <span key={cell}>{cell}</span>)}</div>)}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
