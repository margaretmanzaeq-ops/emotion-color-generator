"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  clearDebugLogs,
  debugLogStorageEstimate,
  deleteConversationDebugLogs,
  deleteDebugTurn,
  listDebugTurnRecords,
} from "@/lib/debug-log-client";
import {
  debugLogRetention,
  runtimeArchitectureComponents,
  type DebugLogQuery,
  type DebugTurnRecord,
  type RuntimeArchitectureEvent,
  type RuntimeEventStatus,
} from "@/lib/debug-log";

type RuntimeView = "replay" | "architecture";

const statusLabels: Record<RuntimeEventStatus, string> = {
  queued: "等待",
  running: "运行中",
  complete: "完成",
  degraded: "降级完成",
  failed: "失败",
  skipped: "未触发",
  stale: "已过期",
};

const coverageRows = [
  ["A2 · 调查工作表 Agent", "同步主链", "模型、耗时、降级、revision、证据/候选数量", "worksheet_agent · worksheet_tool · worksheet_store"],
  ["A4 · 氛围观察 Agent", "异步旁路", "事件决策、工具次数、信号数、降级、视觉状态写入", "atmosphere_agent · atmosphere_tools · atmosphere_store"],
  ["K1/K2 · 安全门与材料路由", "模型调用前", "安全级别、说话人、材料路由", "safety_gate · boundary_router"],
  ["A1 · 咨询师 Agent", "同步主链", "模型、请求号、延迟、Token、回复、工具、校验告警", "consultant_agent · response_guard"],
  ["T1/T2/K3 · 控制与画布链", "条件触发", "控制信号、四段工具、证据写入、画布版本", "consultant_controls · canvas_toolchain · evidence_guard · canvas_store"],
  ["O4/A3/T4/S4 · 督察链", "回复后异步", "调度原因、检查点、时效、采用/过期、下一轮约束", "supervision_scheduler · supervisor_agent · supervision_tools · supervision_store"],
  ["O1/S6 · 轮次与账本", "全程", "turnId、上下文版本、阶段、状态前后、错误、异步回写", "turn_runtime · runtime_ledger"],
] as const;

const evaluationCards = [
  ["可靠性", "调用成功率 · 降级率 · 错误阶段 · 重试后恢复", "可以从 status、error、phase、requestId 统计；当前未生成虚假的综合分。"],
  ["效率", "端到端耗时 · Agent 延迟 · Token 用量 · 异步阻塞", "可以比较不同模型与版本的质量—成本—延迟，不以模型名代替效果。"],
  ["协同质量", "工具合规 · 督察采用 · 迟到检查点 · 状态写入", "用于发现 Agent 之间的断点、重复工作和跨轮污染，而不评价用户。"],
  ["产品效果", "纠正率 · 画布证据覆盖 · 用户撤下 · 任务完成", "需要与匿名用户反馈和版本号结合；运行日志只是证据层，不等同于效果结论。"],
] as const;

function formatBytes(value: number) {
  if (value < 1_024) return `${value} B`;
  if (value < 1_048_576) return `${(value / 1_024).toFixed(1)} KB`;
  return `${(value / 1_048_576).toFixed(1)} MB`;
}

function displayTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-CN", { hour12: false });
}

function statusOf(record: DebugTurnRecord) {
  if (record.consultant.status === "failed" || record.supervision.status === "failed") return "failed";
  if (record.consultant.status === "pending" || record.supervision.status === "pending") return "pending";
  return "complete";
}

function changedKeys(before?: object, after?: object) {
  if (!before || !after) return [];
  const left = before as Record<string, unknown>;
  const right = after as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter((key) => JSON.stringify(left[key]) !== JSON.stringify(right[key]));
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function legacyEvents(record: DebugTurnRecord): RuntimeArchitectureEvent[] {
  const component = (id: string) => runtimeArchitectureComponents.find((item) => item.id === id)!;
  const event = (
    id: string,
    sequence: number,
    componentId: string,
    status: RuntimeEventStatus,
    operation: string,
    detail: string,
    evidence: string[],
  ): RuntimeArchitectureEvent => ({
    id,
    sequence,
    componentId,
    componentName: component(componentId).name,
    lane: componentId === "supervisor_agent" ? "async" : componentId === "runtime_ledger" ? "state" : "server",
    status,
    operation,
    execution: component(componentId).execution,
    detail,
    completedAt: record.completedAt,
    latencyMs: componentId === "consultant_agent" ? record.consultant.latencyMs : componentId === "supervisor_agent" ? record.supervision.latencyMs : undefined,
    model: componentId === "consultant_agent" ? record.consultant.model : componentId === "supervisor_agent" ? record.supervision.model : undefined,
    reads: [],
    writes: [],
    evidence,
    evaluationDimensions: [],
  });
  const legacyStatus = (status: "pending" | "complete" | "failed" | "skipped" | "stale"): RuntimeEventStatus =>
    status === "pending" ? "running" : status;
  return [
    event("legacy:context", 20, "context_manager", "complete", "恢复历史上下文证据", `上下文 v${record.context.contextVersion}`, [`messages · ${record.context.totalMessageCount}`]),
    event("legacy:consultant", 70, "consultant_agent", legacyStatus(record.consultant.status), "恢复历史咨询师调用", "该轮生成于旧版日志合同，保留已采集字段。", [`traces · ${record.consultant.traces.length}`]),
    event("legacy:supervisor", 91, "supervisor_agent", legacyStatus(record.supervision.status), "恢复历史督察结果", `调度原因 ${record.supervision.reason}`, [`status · ${record.supervision.status}`]),
    event("legacy:ledger", 100, "runtime_ledger", "complete", "旧记录兼容映射", "旧版只完整采集咨询师与督察；未把缺失字段伪装成当时已经执行。", ["schema · legacy v1/v2"]),
  ];
}

function eventsOf(record: DebugTurnRecord) {
  return record.runtime?.events?.length ? [...record.runtime.events].sort((a, b) => a.sequence - b.sequence) : legacyEvents(record);
}

export default function RuntimeLogWorkbench() {
  const [records, setRecords] = useState<DebugTurnRecord[]>([]);
  const [query, setQuery] = useState<DebugLogQuery>({ status: "all" });
  const [selectedId, setSelectedId] = useState("");
  const [view, setView] = useState<RuntimeView>("architecture");
  const [loading, setLoading] = useState(true);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);

  const refresh = useCallback(async (nextQuery: DebugLogQuery) => {
    setLoading(true);
    try {
      const [nextRecords, estimate] = await Promise.all([
        listDebugTurnRecords(nextQuery),
        debugLogStorageEstimate(),
      ]);
      setRecords(nextRecords);
      setStorage(estimate);
      setSelectedId((current) => nextRecords.some((record) => record.id === current) ? current : nextRecords[0]?.id ?? "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(query), 120);
    return () => window.clearTimeout(timer);
  }, [query, refresh]);

  const selected = records.find((record) => record.id === selectedId) ?? null;
  const runtimeEvents = selected ? eventsOf(selected) : [];
  const conversations = useMemo(() => {
    const values = new Map<string, string>();
    for (const record of records) values.set(record.conversationId, record.conversationTitle);
    return [...values.entries()];
  }, [records]);
  const pages = useMemo(() => [...new Set(records.map((record) => record.pagePath))], [records]);
  const models = useMemo(() => [...new Set(records.flatMap((record) => [
    record.consultant.model,
    record.supervision.model,
    ...(record.runtime?.events.map((event) => event.model) ?? []),
  ]).filter(Boolean))] as string[], [records]);
  const codingChanges = selected ? changedKeys(selected.state.codingBefore, selected.state.codingAfter) : [];
  const supervisionChanges = selected ? changedKeys(selected.state.supervisionBefore, selected.state.supervisionAfter) : [];
  const relationshipChanges = selected ? changedKeys(selected.state.relationshipBefore, selected.state.relationshipAfter) : [];
  const capturedComponents = new Set(runtimeEvents.map((event) => event.componentId));

  function updateQuery(patch: Partial<DebugLogQuery>) {
    setQuery((current) => ({ ...current, ...patch }));
  }

  function exportRecords(format: "json" | "jsonl") {
    const stamp = new Date().toISOString().slice(0, 10);
    const content = format === "json" ? JSON.stringify(records, null, 2) : records.map((record) => JSON.stringify(record)).join("\n");
    download(`moodlens-runtime-log-${stamp}.${format}`, content, format === "json" ? "application/json" : "application/x-ndjson");
  }

  async function removeSelected() {
    if (!selected || !window.confirm("删除这一个运行轮次？此操作无法撤销。")) return;
    await deleteDebugTurn(selected.id);
    await refresh(query);
  }

  async function removeConversation() {
    if (!selected || !window.confirm(`删除“${selected.conversationTitle}”的全部运行日志？`)) return;
    await deleteConversationDebugLogs(selected.conversationId);
    await refresh(query);
  }

  async function removeAll() {
    if (!window.confirm("删除当前浏览器中的全部 MoodLens 运行日志？")) return;
    await clearDebugLogs();
    await refresh(query);
  }

  return (
    <main className="debugPage runtimeLogPage">
      <header className="debugHeader runtimeLogHeader">
        <div>
          <p className="eyebrow">Runtime evidence ledger · architecture v2026-08-23</p>
          <h1>运行日志</h1>
          <p>把一次对话拆成可核验的 Agent、确定性装置、工具合同和状态写入。它既是开发修正的证据，也是后续评估与 Agent 绩效治理的数据基础。</p>
        </div>
        <nav>
          <Link href="/">体验对话</Link>
          <Link href="/architecture">Agent 系统架构</Link>
          <Link href="/theory">理论与编码</Link>
          <Link href="/prd">Agent PRD</Link>
        </nav>
      </header>

      <section className="runtimePurpose" aria-labelledby="runtime-purpose-title">
        <header><span>WHY THIS EXISTS</span><h2 id="runtime-purpose-title">它记录系统怎样行动，不记录模型怎样“想”</h2><p>运行日志保存可观察的请求、工具、状态差异、耗时、错误和异步检查点；不会采集隐藏思维过程，也不会进入任何 Agent 的上下文。</p></header>
        <div>
          <article><b>01</b><strong>迭代证据</strong><p>开发者可定位失败发生在记录表、主 Agent、工具校验、督察还是状态写入，并用 requestId 和版本复现。</p></article>
          <article><b>02</b><strong>系统评估</strong><p>同一事件合同可聚合成功率、延迟、降级、工具合规、纠正与过期检查点，为模型或版本对比提供原始证据。</p></article>
          <article><b>03</b><strong>绩效监督</strong><p>指标只评价 Agent 与装置是否履行合同，不对用户情绪、人格或表达方式打分；综合绩效系统目前是演进方向。</p></article>
          <article><b>04</b><strong>隐私边界</strong><p>记录仅在当前浏览器 IndexedDB 保存，最多 {debugLogRetention.days} 天 / {debugLogRetention.maxTurns.toLocaleString()} 轮；当前没有后端日志数据库。</p></article>
        </div>
      </section>

      <section className="runtimeCoverage" aria-labelledby="runtime-coverage-title">
        <header><div><span>ARCHITECTURE CORRESPONDENCE</span><h2 id="runtime-coverage-title">与 Agent 系统架构共用同一组装置标识</h2></div><p>每条事件都带 architecture componentId。评委可以从这里看到“本轮发生了什么”，再到 Agent 系统架构检查该角色或装置的职责、边界与耦合。</p><Link href="/architecture">打开 Agent 系统架构 →</Link></header>
        <div className="runtimeCoverageTable" role="table" aria-label="运行日志架构覆盖">
          <div role="row"><strong role="columnheader">Agent / 装置</strong><strong role="columnheader">执行位置</strong><strong role="columnheader">本轮记录证据</strong><strong role="columnheader">架构节点</strong></div>
          {coverageRows.map((row) => <div role="row" key={row[0]}><span>{row[0]}</span><span>{row[1]}</span><span>{row[2]}</span><code>{row[3]}</code></div>)}
        </div>
        <p className="runtimeCoverageNote"><strong>边界说明：</strong>混元生图是用户主动触发的独立模型服务，不属于普通对话轮；知识审核与自动化测试属于离线治理流水线。二者不会被伪造为每轮都运行，后续应分别建立 image_generation 与 release_gate 事件。</p>
      </section>

      <section className="runtimeEvaluation" aria-labelledby="runtime-evaluation-title">
        <header><span>EVALUATION-READY, NOT A SCOREBOARD</span><h2 id="runtime-evaluation-title">从可观测事件到 Agent 评估</h2><p>当前实现的是证据底座。只有在明确版本、样本与人工标注协议后，才能形成绩效看板和发布门槛。</p></header>
        <div>{evaluationCards.map(([title, metrics, note], index) => <article key={title}><b>0{index + 1}</b><strong>{title}</strong><p>{metrics}</p><small>{note}</small></article>)}</div>
      </section>

      <section className="debugStats" aria-label="本机运行日志概览">
        <div><span>当前结果</span><strong>{records.length}</strong><small>轮</small></div>
        <div><span>本地用量</span><strong>{storage ? formatBytes(storage.usage) : "—"}</strong><small>{storage?.quota ? `可用 ${formatBytes(storage.quota)}` : "浏览器 IndexedDB"}</small></div>
        <div><span>架构合同</span><strong>v3</strong><small>21 个可观测节点标识</small></div>
        <div><span>异常</span><strong>{records.filter((record) => statusOf(record) === "failed").length}</strong><small>当前筛选范围</small></div>
      </section>

      <section className="debugFilters" aria-label="筛选运行日志">
        <label><span>关键词</span><input value={query.keyword ?? ""} onChange={(event) => updateQuery({ keyword: event.target.value })} placeholder="用户文本、Agent、工具或证据" /></label>
        <label><span>Request ID</span><input value={query.requestId ?? ""} onChange={(event) => updateQuery({ requestId: event.target.value })} placeholder="跨阶段诊断编号" /></label>
        <label><span>页面</span><select value={query.pagePath ?? ""} onChange={(event) => updateQuery({ pagePath: event.target.value || undefined })}><option value="">全部页面</option>{pages.map((page) => <option value={page} key={page}>{page}</option>)}</select></label>
        <label><span>对话</span><select value={query.conversationId ?? ""} onChange={(event) => updateQuery({ conversationId: event.target.value || undefined })}><option value="">全部对话</option>{conversations.map(([id, title]) => <option value={id} key={id}>{title}</option>)}</select></label>
        <label><span>状态</span><select value={query.status ?? "all"} onChange={(event) => updateQuery({ status: event.target.value as DebugLogQuery["status"] })}><option value="all">全部状态</option><option value="complete">完成</option><option value="pending">处理中</option><option value="failed">异常</option></select></label>
        <label><span>模型</span><select value={query.model ?? ""} onChange={(event) => updateQuery({ model: event.target.value || undefined })}><option value="">全部模型</option>{models.map((model) => <option value={model} key={model}>{model}</option>)}</select></label>
      </section>

      <div className="debugActions">
        <div className="debugViewSwitch" role="tablist" aria-label="运行日志视图">
          <button className={view === "architecture" ? "active" : ""} type="button" onClick={() => setView("architecture")}>装置行动链</button>
          <button className={view === "replay" ? "active" : ""} type="button" onClick={() => setView("replay")}>对话与督察还原</button>
        </div>
        <div>
          <button type="button" onClick={() => exportRecords("json")} disabled={!records.length}>导出 JSON</button>
          <button type="button" onClick={() => exportRecords("jsonl")} disabled={!records.length}>导出 JSONL</button>
          <button type="button" onClick={removeSelected} disabled={!selected}>删除本轮</button>
          <button type="button" onClick={removeConversation} disabled={!selected}>删除本对话日志</button>
          <button className="danger" type="button" onClick={removeAll} disabled={!records.length}>清空全部</button>
        </div>
      </div>

      <section className="debugWorkspace">
        <div className="debugLogList" aria-label="运行轮次列表">
          {loading && <p className="debugEmpty">正在读取本机运行日志…</p>}
          {!loading && !records.length && <div className="debugEmpty runtimeEmpty"><strong>这个浏览器还没有运行记录</strong><p>返回 Demo 完成一轮对话后，这里会按同一 turnId 汇集记录表、氛围观察、咨询师、督察与状态装置的执行证据。</p><Link href="/">去运行一轮对话 →</Link></div>}
          {records.map((record) => (
            <button className={record.id === selectedId ? "selected" : ""} type="button" onClick={() => setSelectedId(record.id)} key={record.id}>
              <span className={`debugStatus status-${statusOf(record)}`} />
              <span><strong>{record.conversationTitle}</strong><small>{record.pagePath} · 第 {record.turnNumber} 轮 · schema v{record.schemaVersion}</small></span>
              <time>{displayTime(record.startedAt)}</time><p>{record.userMessage}</p>
            </button>
          ))}
        </div>

        <div className="debugDetail">
          {!selected && <p className="debugEmpty">选择一个轮次，查看真实装置行动链与证据。</p>}
          {selected && view === "architecture" && (
            <>
              <header><div><span>Architecture-linked runtime trace</span><h2>{selected.conversationTitle} · 第 {selected.turnNumber} 轮</h2></div><code>{selected.turnId}</code></header>
              {!selected.runtime && <div className="runtimeLegacyNotice"><strong>历史日志兼容视图</strong><p>该轮产生于 v1/v2 合同，只显示当时真正采集到的咨询师、督察与上下文；缺失的工作表/氛围事件不会被补造。</p></div>}
              <ol className="runtimeTimeline">
                {runtimeEvents.map((event) => {
                  const component = runtimeArchitectureComponents.find((item) => item.id === event.componentId);
                  return <li key={event.id} data-status={event.status}>
                    <div className="runtimeSequence"><span>{String(event.sequence).padStart(2, "0")}</span><i /></div>
                    <article>
                      <header><div><small>{component?.index ?? "—"} · {component?.kind ?? event.lane}</small><h3>{event.componentName}</h3></div><b data-status={event.status}>{statusLabels[event.status]}</b></header>
                      <h4>{event.operation}</h4><p>{event.detail}</p>
                      <dl><div><dt>运行位置</dt><dd>{event.execution}</dd></div><div><dt>耗时 / 模型</dt><dd>{event.latencyMs != null ? `${event.latencyMs} ms` : "—"}{event.model ? ` · ${event.model}` : ""}</dd></div><div><dt>读取</dt><dd>{event.reads.join(" · ") || "—"}</dd></div><div><dt>写入</dt><dd>{event.writes.join(" · ") || "—"}</dd></div></dl>
                      {event.evidence.length > 0 && <div className="runtimeEvidence"><strong>本轮证据</strong>{event.evidence.map((item) => <code key={item}>{item}</code>)}</div>}
                      {event.evaluationDimensions.length > 0 && <p className="runtimeEvaluable"><b>可评估：</b>{event.evaluationDimensions.join(" · ")}</p>}
                    </article>
                  </li>;
                })}
              </ol>
              <section className="runtimePresence"><h3>本轮架构覆盖</h3><div>{runtimeArchitectureComponents.map((component) => <span key={component.id} data-captured={capturedComponents.has(component.id)}>{component.index} {component.name}</span>)}</div><p>未高亮表示该装置本轮未触发或当前记录合同没有该证据，不代表系统不存在。</p></section>
              <details className="runtimeRaw"><summary>原始运行记录（开发证据）</summary><pre>{JSON.stringify(selected, null, 2)}</pre></details>
            </>
          )}
          {selected && view === "replay" && (
            <>
              <header><div><span>{selected.pagePath}</span><h2>{selected.conversationTitle} · 第 {selected.turnNumber} 轮</h2></div><code>{selected.consultant.requestId || selected.id}</code></header>
              <div className="debugTranscript"><article className="from-user"><span>用户</span><p>{selected.userMessage}</p></article>{selected.consultant.replyMessages.map((message, index) => <article className="from-consultant" key={`${selected.id}-reply-${index}`}><span>咨询师</span><p>{message}</p></article>)}{selected.consultant.error && <article className="from-error"><span>咨询师错误</span><p>{selected.consultant.error.message}</p></article>}</div>
              <section className="debugSupervision"><h3>后台督察</h3><dl><div><dt>状态</dt><dd>{selected.supervision.status} · {selected.supervision.reason}</dd></div><div><dt>结果</dt><dd>{selected.supervision.checkpoint?.outcome ?? "—"}</dd></div><div><dt>连续性</dt><dd>{selected.supervision.checkpoint?.review.continuity ?? "尚无检查点"}</dd></div><div><dt>主动权</dt><dd>{selected.supervision.checkpoint?.review.autonomy ?? "—"}</dd></div><div><dt>目标偏离</dt><dd>{selected.supervision.checkpoint?.review.goalAlignment ?? "—"}</dd></div><div><dt>安全复核</dt><dd>{selected.supervision.checkpoint?.review.safety ?? selected.state.safetyAfter?.level ?? selected.state.safetyBefore?.level ?? "none"}</dd></div><div><dt>下一轮目标</dt><dd>{selected.supervision.checkpoint?.nextTurnBrief.primaryAim || "—"}</dd></div><div><dt>一次性警告</dt><dd>{selected.supervision.checkpoint?.nextTurnWarning?.codes.join("、") || "无"}</dd></div></dl>{selected.supervision.checkpoint?.review.observations.map((item) => <p key={item}>{item}</p>)}</section>
              <section className="runtimeStateDiff"><h3>状态差异</h3><p>编码：{codingChanges.join("、") || "无"}</p><p>督察：{supervisionChanges.join("、") || "无"}</p><p>关系：{relationshipChanges.join("、") || "无"}</p></section>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
