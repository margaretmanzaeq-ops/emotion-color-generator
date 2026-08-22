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
import { debugLogRetention, type DebugLogQuery, type DebugTurnRecord } from "@/lib/debug-log";

type DebugView = "conversation" | "technical";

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

export default function DebugWorkbench() {
  const [records, setRecords] = useState<DebugTurnRecord[]>([]);
  const [query, setQuery] = useState<DebugLogQuery>({ status: "all" });
  const [selectedId, setSelectedId] = useState("");
  const [view, setView] = useState<DebugView>("conversation");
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
      setSelectedId((current) => nextRecords.some((record) => record.id === current)
        ? current
        : nextRecords[0]?.id ?? "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(query), 120);
    return () => window.clearTimeout(timer);
  }, [query, refresh]);

  const selected = records.find((record) => record.id === selectedId) ?? null;
  const conversations = useMemo(() => {
    const values = new Map<string, string>();
    for (const record of records) values.set(record.conversationId, record.conversationTitle);
    return [...values.entries()];
  }, [records]);
  const pages = useMemo(() => [...new Set(records.map((record) => record.pagePath))], [records]);
  const models = useMemo(
    () => [...new Set(records.flatMap((record) => [record.consultant.model, record.supervision.model]).filter(Boolean))] as string[],
    [records],
  );
  const codingChanges = selected
    ? changedKeys(selected.state.codingBefore, selected.state.codingAfter)
    : [];
  const supervisionChanges = selected
    ? changedKeys(selected.state.supervisionBefore, selected.state.supervisionAfter)
    : [];
  const relationshipChanges = selected
    ? changedKeys(selected.state.relationshipBefore, selected.state.relationshipAfter)
    : [];

  function updateQuery(patch: Partial<DebugLogQuery>) {
    setQuery((current) => ({ ...current, ...patch }));
  }

  function exportRecords(format: "json" | "jsonl") {
    const stamp = new Date().toISOString().slice(0, 10);
    const content = format === "json"
      ? JSON.stringify(records, null, 2)
      : records.map((record) => JSON.stringify(record)).join("\n");
    download(`moodlens-debug-${stamp}.${format}`, content, format === "json" ? "application/json" : "application/x-ndjson");
  }

  async function removeSelected() {
    if (!selected || !window.confirm("删除这一个调试轮次？此操作无法撤销。")) return;
    await deleteDebugTurn(selected.id);
    await refresh(query);
  }

  async function removeConversation() {
    if (!selected || !window.confirm(`删除“${selected.conversationTitle}”的全部调试日志？`)) return;
    await deleteConversationDebugLogs(selected.conversationId);
    await refresh(query);
  }

  async function removeAll() {
    if (!window.confirm("删除当前浏览器中的全部 MoodLens 调试日志？")) return;
    await clearDebugLogs();
    await refresh(query);
  }

  return (
    <main className="debugPage">
      <header className="debugHeader">
        <div>
          <p className="eyebrow">Local diagnostic ledger</p>
          <h1>调试日志</h1>
          <p>谈话内容只保存在当前浏览器，不参与上下文构建，也不会被咨询师或督查读取。</p>
        </div>
        <nav>
          <Link href="/">返回对话</Link>
          <Link href="/theory">理论与编码</Link>
          <Link href="/architecture">后端架构</Link>
        </nav>
      </header>

      <section className="debugStats" aria-label="日志概览">
        <div><span>当前结果</span><strong>{records.length}</strong><small>轮</small></div>
        <div><span>本地用量</span><strong>{storage ? formatBytes(storage.usage) : "—"}</strong><small>{storage?.quota ? `可用 ${formatBytes(storage.quota)}` : "浏览器 IndexedDB"}</small></div>
        <div><span>自动保留</span><strong>{debugLogRetention.days} 天</strong><small>最多 {debugLogRetention.maxTurns.toLocaleString()} 轮</small></div>
        <div><span>异常</span><strong>{records.filter((record) => statusOf(record) === "failed").length}</strong><small>当前筛选范围</small></div>
      </section>

      <section className="debugFilters" aria-label="筛选调试日志">
        <label><span>关键词</span><input value={query.keyword ?? ""} onChange={(event) => updateQuery({ keyword: event.target.value })} placeholder="用户文本、回复或工具轨迹" /></label>
        <label><span>Request ID</span><input value={query.requestId ?? ""} onChange={(event) => updateQuery({ requestId: event.target.value })} placeholder="诊断编号" /></label>
        <label><span>页面</span><select value={query.pagePath ?? ""} onChange={(event) => updateQuery({ pagePath: event.target.value || undefined })}><option value="">全部页面</option>{pages.map((page) => <option value={page} key={page}>{page}</option>)}</select></label>
        <label><span>对话</span><select value={query.conversationId ?? ""} onChange={(event) => updateQuery({ conversationId: event.target.value || undefined })}><option value="">全部对话</option>{conversations.map(([id, title]) => <option value={id} key={id}>{title}</option>)}</select></label>
        <label><span>状态</span><select value={query.status ?? "all"} onChange={(event) => updateQuery({ status: event.target.value as DebugLogQuery["status"] })}><option value="all">全部状态</option><option value="complete">完成</option><option value="pending">处理中</option><option value="failed">异常</option></select></label>
        <label><span>模型</span><select value={query.model ?? ""} onChange={(event) => updateQuery({ model: event.target.value || undefined })}><option value="">全部模型</option>{models.map((model) => <option value={model} key={model}>{model}</option>)}</select></label>
      </section>

      <div className="debugActions">
        <div className="debugViewSwitch" role="tablist" aria-label="日志视图">
          <button className={view === "conversation" ? "active" : ""} type="button" onClick={() => setView("conversation")}>谈话还原</button>
          <button className={view === "technical" ? "active" : ""} type="button" onClick={() => setView("technical")}>技术轨迹</button>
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
        <div className="debugLogList" aria-label="调试轮次列表">
          {loading && <p className="debugEmpty">正在读取本机日志…</p>}
          {!loading && !records.length && <p className="debugEmpty">当前筛选条件下没有日志。</p>}
          {records.map((record) => (
            <button className={record.id === selectedId ? "selected" : ""} type="button" onClick={() => setSelectedId(record.id)} key={record.id}>
              <span className={`debugStatus status-${statusOf(record)}`} />
              <span><strong>{record.conversationTitle}</strong><small>{record.pagePath} · 第 {record.turnNumber} 轮</small></span>
              <time>{displayTime(record.startedAt)}</time>
              <p>{record.userMessage}</p>
            </button>
          ))}
        </div>

        <div className="debugDetail">
          {!selected && <p className="debugEmpty">选择一个轮次查看完整记录。</p>}
          {selected && view === "conversation" && (
            <>
              <header><div><span>{selected.pagePath}</span><h2>{selected.conversationTitle} · 第 {selected.turnNumber} 轮</h2></div><code>{selected.turnId}</code></header>
              <div className="debugTranscript">
                <article className="from-user"><span>用户</span><p>{selected.userMessage}</p></article>
                {selected.consultant.replyMessages.map((message, index) => <article className="from-consultant" key={`${selected.id}-reply-${index}`}><span>咨询师</span><p>{message}</p></article>)}
                {selected.consultant.error && <article className="from-error"><span>咨询师错误</span><p>{selected.consultant.error.message}</p></article>}
              </div>
              <section className="debugSupervision"><h3>后台督查</h3><dl><div><dt>状态</dt><dd>{selected.supervision.status} · {selected.supervision.reason}</dd></div><div><dt>结果</dt><dd>{selected.supervision.checkpoint?.outcome ?? "—"}</dd></div><div><dt>连续性</dt><dd>{selected.supervision.checkpoint?.review.continuity ?? "尚无检查点"}</dd></div><div><dt>主动性</dt><dd>{selected.supervision.checkpoint?.review.autonomy ?? "—"}</dd></div><div><dt>目标偏离</dt><dd>{selected.supervision.checkpoint?.review.goalAlignment ?? "—"}</dd></div><div><dt>关系过程</dt><dd>{selected.supervision.checkpoint?.review.relationshipProcess ?? "—"}</dd></div><div><dt>安全复核</dt><dd>{selected.supervision.checkpoint?.review.safety ?? selected.state.safetyAfter?.level ?? selected.state.safetyBefore?.level ?? "none"}</dd></div><div><dt>入口管理</dt><dd>{selected.supervision.checkpoint?.review.entryManagement ?? "—"} · {selected.supervision.checkpoint?.dialogueControl?.decision ?? "—"}</dd></div><div><dt>当前入口</dt><dd>{selected.supervision.checkpoint?.dialogueControl?.targetEntryLabel || "—"}</dd></div><div><dt>提问策略</dt><dd>{selected.supervision.checkpoint?.dialogueControl?.questionPolicy || "—"}</dd></div><div><dt>下一轮目标</dt><dd>{selected.supervision.checkpoint?.nextTurnBrief.primaryAim || "—"}</dd></div><div><dt>一次性警告</dt><dd>{selected.supervision.checkpoint?.nextTurnWarning?.codes.join("、") || "无"}</dd></div><div><dt>硬约束</dt><dd>{selected.supervision.checkpoint?.nextTurnBrief.hardConstraintCodes.join("、") || "无"}</dd></div></dl>{selected.supervision.checkpoint?.nextTurnWarning && <p>{selected.supervision.checkpoint.nextTurnWarning.primaryAim}（有效至第 {selected.supervision.checkpoint.nextTurnWarning.expiresAfterTurn} 轮）</p>}{selected.supervision.checkpoint?.review.observations.map((item) => <p key={item}>{item}</p>)}</section>
            </>
          )}
          {selected && view === "technical" && (
            <>
              <header><div><span>Technical trace</span><h2>{selected.consultant.requestId || selected.id}</h2></div><code>{statusOf(selected)}</code></header>
              <div className="debugTechnicalGrid">
                <section><h3>调用</h3><dl><div><dt>咨询师</dt><dd>{selected.consultant.model || "—"} · {selected.consultant.latencyMs ?? 0} ms · {selected.consultant.usage?.totalTokens ?? 0} tokens · {Array.isArray(selected.consultant.diagnostics?.modelCalls) ? selected.consultant.diagnostics.modelCalls.length : 0} 个模型阶段</dd></div><div><dt>督查</dt><dd>{selected.supervision.model || "—"} · {selected.supervision.latencyMs ?? 0} ms</dd></div><div><dt>路由</dt><dd>{typeof selected.consultant.diagnostics?.materialRoute === "object" ? String((selected.consultant.diagnostics.materialRoute as Record<string, unknown>).primary ?? "unknown") : "unknown"} · 安全 {String(selected.consultant.diagnostics?.safetyLevel ?? selected.state.safetyBefore?.level ?? "none")}</dd></div><div><dt>上下文</dt><dd>v{selected.context.contextVersion} · {selected.context.estimatedCharacters.toLocaleString()} 字符 · {selected.context.estimatedTokens ?? 0} tokens · 压缩 {selected.context.compactedMessageCount} 条</dd></div></dl></section>
                <section><h3>状态变化</h3><p>编码：{codingChanges.join("、") || "无"}</p><p>督查：{supervisionChanges.join("、") || "无"}</p><p>关系：{relationshipChanges.join("、") || "无"}</p></section>
                <section><h3>工具轨迹</h3>{selected.consultant.traces.length ? <ol>{selected.consultant.traces.map((trace, index) => <li key={`${trace.tool}-${index}`}><b>{trace.label}</b><span>{trace.tool}</span><p>{trace.detail}</p></li>)}</ol> : <p>本轮没有工具轨迹。</p>}</section>
                <details><summary>原始调试记录</summary><pre>{JSON.stringify(selected, null, 2)}</pre></details>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
