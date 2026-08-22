"use client";

import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  activeAtmosphereSignals,
  latestClosureAtmosphereEvent,
  type AtmosphereEchoFeedback,
  type AtmosphereMotionPreference,
  type ConversationAtmosphereState,
  type ResponsePhase,
} from "@/lib/atmosphere-ui";
import { entryByCode } from "@/lib/emotion-canvas";

type AtmosphereCssProperties = CSSProperties & Record<`--atmosphere-${string}`, string>;

export function ConversationEnvironment({
  atmosphere,
  phase,
  motionPreference,
  safetyActive,
  frozenVisual,
  children,
}: {
  atmosphere: ConversationAtmosphereState;
  phase: ResponsePhase;
  motionPreference: AtmosphereMotionPreference;
  safetyActive: boolean;
  frozenVisual?: ConversationAtmosphereState["snapshot"] | null;
  children: ReactNode;
}) {
  const visual = frozenVisual ?? atmosphere.snapshot;
  const effectiveMotion = safetyActive || motionPreference === "off"
    ? 0
    : motionPreference === "gentle"
      ? Math.min(visual.motion, 0.24)
      : visual.motion;
  const style: AtmosphereCssProperties = {
    "--atmosphere-primary": visual.primaryColor,
    "--atmosphere-secondary": visual.secondaryColor,
    "--atmosphere-luminance": visual.luminance.toFixed(3),
    "--atmosphere-motion": effectiveMotion.toFixed(3),
    "--atmosphere-depth": visual.depth.toFixed(3),
    "--atmosphere-density": (safetyActive ? Math.min(visual.density, 0.16) : visual.density).toFixed(3),
    "--atmosphere-aperture": (safetyActive ? Math.max(visual.aperture, 0.72) : visual.aperture).toFixed(3),
    "--atmosphere-focus": (safetyActive ? Math.max(visual.focus, 0.88) : visual.focus).toFixed(3),
  };
  return (
    <div
      className="conversationEnvironment"
      data-phase={phase}
      data-motion={motionPreference}
      data-gesture={visual.gesture}
      data-safety={safetyActive ? "active" : "idle"}
      style={style}
    >
      <div className="ambientField" aria-hidden="true">
        <i className="ambientLayer ambientPrimary" />
        <i className="ambientLayer ambientSecondary" />
        <i className="ambientLayer ambientAperture" />
        <i className="ambientLayer ambientTexture" />
        <i className="ambientLayer ambientPresence" />
      </div>
      <div className="conversationEnvironmentContent">{children}</div>
    </div>
  );
}

const phaseCopy: Record<ResponsePhase, string> = {
  idle: "",
  received: "这句话已经留在这里",
  contextualizing: "正在把这一轮放回前面的对话",
  forming_response: "回应正在形成",
  reply_ready: "回应已经准备好",
  revealing: "回应正在出现",
  settling: "",
  failed: "本轮没有完成，已有内容仍被保留",
};

export function ResponsePresence({
  phase,
  startedAt,
  safetyActive,
}: {
  phase: ResponsePhase;
  startedAt: number | null;
  safetyActive: boolean;
}) {
  const [elapsed, setElapsed] = useState(() => startedAt ? Math.max(0, Date.now() - startedAt) : 0);
  useEffect(() => {
    if (!startedAt || phase === "idle") return;
    const update = () => setElapsed(Math.max(0, Date.now() - startedAt));
    const timer = window.setInterval(update, 1_000);
    return () => window.clearInterval(timer);
  }, [phase, startedAt]);
  if (phase === "idle" || phase === "settling") return null;
  let copy = safetyActive ? "正在优先确认你的安全" : phaseCopy[phase];
  if (elapsed >= 30_000 && phase !== "failed") {
    copy = "仍在等待回应返回；这里会保留你刚才说的话";
  } else if (elapsed >= 15_000 && phase !== "failed") {
    copy = "仍在处理，你不需要重复发送";
  } else if (elapsed >= 6_000 && phase !== "failed") {
    copy = "这次需要多一点时间，你的输入已经保留";
  }
  return (
    <aside className={`responsePresence responsePresence-${phase}`} aria-live={elapsed >= 6_000 ? "polite" : "off"}>
      <span className="presenceGlyph" aria-hidden="true"><i /><i /><i /></span>
      <div>
        <strong>{copy}</strong>
        <small>{elapsed >= 15_000 ? `${Math.floor(elapsed / 1_000)} 秒 · 不显示虚假进度` : "输入已保存在当前对话"}</small>
      </div>
    </aside>
  );
}

const decisionLabels = {
  change: "环境转向",
  hold: "保持",
  abstain: "证据不足",
  repair: "修正",
  settle: "沉降",
} as const;

const epistemicLabels = {
  direct: "当前原话",
  formal: "正式编码",
  supported: "已有证据支持",
  tentative: "暂定观察",
} as const;

export function AtmosphereDock({
  atmosphere,
  reviewMode,
  observing,
  onOpen,
}: {
  atmosphere: ConversationAtmosphereState;
  reviewMode: boolean;
  observing: boolean;
  onOpen: () => void;
}) {
  const signals = activeAtmosphereSignals(atmosphere);
  const latestEvent = atmosphere.events.at(-1) ?? null;
  const latestDiagnostic = atmosphere.requestDiagnostics.at(-1) ?? null;
  const diagnosticIsLatest = Boolean(latestDiagnostic && (
    !latestEvent || new Date(latestDiagnostic.recordedAt).getTime() >= new Date(latestEvent.createdAt).getTime()
  ));
  const status = observing
    ? "正在观察本轮…"
    : diagnosticIsLatest && latestDiagnostic?.degraded
      ? "最近观察已降级"
      : latestEvent
        ? signals.length ? `${signals.length} 条加权观察` : "最近观察保持留白"
        : "等待新一轮观察";
  return (
    <button
      className="atmosphereDock"
      type="button"
      data-status={observing ? "observing" : diagnosticIsLatest && latestDiagnostic?.degraded ? "degraded" : "stable"}
      onClick={onOpen}
      aria-label="查看环境依据"
    >
      <span className="atmosphereDockSwatch" style={{ background: atmosphere.snapshot.primaryColor }} aria-hidden="true" />
      <span><strong>环境依据</strong><small>{status}</small></span>
      {reviewMode && <b>旁路</b>}
    </button>
  );
}

export function AtmosphereInspector({
  open,
  atmosphere,
  motionPreference,
  frozen,
  reviewMode,
  onClose,
  onMotionPreference,
  onToggleFreeze,
  onDismissSignal,
}: {
  open: boolean;
  atmosphere: ConversationAtmosphereState;
  motionPreference: AtmosphereMotionPreference;
  frozen: boolean;
  reviewMode: boolean;
  onClose: () => void;
  onMotionPreference: (preference: AtmosphereMotionPreference) => void;
  onToggleFreeze: () => void;
  onDismissSignal: (signalId: string) => void;
}) {
  const signals = activeAtmosphereSignals(atmosphere);
  const events = useMemo(() => [...atmosphere.events].reverse().slice(0, 12), [atmosphere.events]);
  const latestEvent = atmosphere.events.at(-1) ?? null;
  const latestRequestDiagnostic = atmosphere.requestDiagnostics.at(-1) ?? null;
  const diagnosticIsLatest = Boolean(latestRequestDiagnostic && (
    !latestEvent || new Date(latestRequestDiagnostic.recordedAt).getTime() >= new Date(latestEvent.createdAt).getTime()
  ));
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose, open]);
  if (!open) return null;
  return (
    <>
      <button className="atmosphereScrim" type="button" aria-label="关闭环境依据" onClick={onClose} />
      <aside className="atmosphereInspector" role="dialog" aria-modal="true" aria-labelledby="atmosphere-inspector-title">
        <header>
          <div><span>RELATIONAL ENVIRONMENT</span><h2 id="atmosphere-inspector-title">环境依据</h2></div>
          <button type="button" onClick={onClose} aria-label="关闭">×</button>
        </header>
        <section className="atmosphereBoundaryNote">
          <strong>独立只读旁路</strong>
          <p>它观察已存在的对话证据，只影响外围环境；不会决定咨询师说什么，也不会改写六层画布。</p>
        </section>
        <section className="atmosphereMotionControls" aria-label="环境动态设置">
          <span>环境动态</span>
          <div>{(["full", "gentle", "off"] as const).map((item) => (
            <button className={motionPreference === item ? "active" : ""} type="button" onClick={() => onMotionPreference(item)} key={item}>
              {item === "full" ? "完整" : item === "gentle" ? "轻微" : "关闭"}
            </button>
          ))}</div>
        </section>
        {reviewMode && (
          <>
            <section className="atmosphereReviewActions">
              <button type="button" onClick={onToggleFreeze}>{frozen ? "继续实时变化" : "冻结当前环境"}</button>
              <span>{atmosphere.events.length} 个事件 · 当前通过第 {atmosphere.sourceThroughTurnNumber} 轮</span>
            </section>
            {latestRequestDiagnostic && diagnosticIsLatest && (
              <section className="atmosphereDiagnostic" data-degraded={latestRequestDiagnostic.degraded ? "true" : "false"}>
                <strong>{latestRequestDiagnostic.degraded ? "最近一次旁路已降级" : "最近一次旁路没有形成事件"}</strong>
                <span>环境保持上一稳定状态</span>
                <code>{latestRequestDiagnostic.code}{latestRequestDiagnostic.latencyMs === null ? "" : ` · ${latestRequestDiagnostic.latencyMs}ms`}</code>
              </section>
            )}
          </>
        )}
        <section className="atmosphereSignalList">
          <header><h3>当前仍在场</h3><span>{signals.length ? "颜色来自固定手册" : "证据不足时不制造变化"}</span></header>
          {signals.length ? signals.map((signal) => (
            <article key={signal.id}>
              <i style={{ background: signal.hex }} aria-hidden="true" />
              <div>
                <strong>{signal.label}</strong>
                <small>{epistemicLabels[signal.epistemicStatus]} · {signal.salience === "high" ? "较明显" : signal.salience === "medium" ? "适中" : "轻微"}</small>
                {signal.evidence.map((evidence) => <blockquote key={`${signal.id}-${evidence.turnId}-${evidence.quote}`}>“{evidence.quote}”</blockquote>)}
                {reviewMode && <code>{signal.code} · {signal.hex} · weight {signal.normalizedWeight.toFixed(2)}</code>}
              </div>
              <button type="button" onClick={() => onDismissSignal(signal.id)}>不贴近</button>
            </article>
          )) : <p className="atmosphereEmpty">这段对话暂时没有足够证据推动环境变化，因此保持留白。</p>}
        </section>
        {reviewMode && (
          <section className="atmosphereEventLog">
            <header><h3>旁路事件</h3><span>不进入主对话消息</span></header>
            {events.map((event) => (
              <article key={event.eventId}>
                <div><strong>{decisionLabels[event.decision]}</strong><span>第 {event.turnNumber} 轮 · {event.mode}</span></div>
                <small>{event.changeRelation} · {event.diagnostics.latencyMs}ms · {event.diagnostics.degraded ? "已降级" : "已校验"}</small>
              </article>
            ))}
          </section>
        )}
        <footer>界面观察不是诊断；你可以关闭动态或否认任何不贴近的观察。</footer>
      </aside>
    </>
  );
}

export function AtmosphereEcho({
  atmosphere,
  onFeedback,
}: {
  atmosphere: ConversationAtmosphereState;
  onFeedback: (feedback: Exclude<AtmosphereEchoFeedback, null>) => void;
}) {
  const closure = latestClosureAtmosphereEvent(atmosphere);
  if (!closure || !closure.closureNodes.length) return null;
  const signalById = new Map(closure.signals.map((signal) => [signal.id, signal]));
  return (
    <section className="atmosphereEcho" aria-labelledby="atmosphere-echo-title">
      <header><span>ENVIRONMENT ECHO</span><h3 id="atmosphere-echo-title">这段对话留下的环境回声</h3></header>
      <div className="atmosphereEchoNodes">
        {closure.closureNodes.map((node, index) => {
          const signal = signalById.get(node.signalId);
          if (!signal) return null;
          const localColor = entryByCodeSafe(signal.code);
          return <article key={`${node.signalId}-${node.kind}`}>
            <span>{index + 1}</span>
            <i style={{ background: localColor }} aria-hidden="true" />
            <div><strong>{node.kind === "opening" ? "开始时" : node.kind === "shift" ? "变化处" : node.kind === "closing" ? "停留处" : "仍然留白"} · {signal.label}</strong>
              {node.evidence.map((evidence) => <p key={`${node.signalId}-${evidence.turnId}`}>“{evidence.quote}”</p>)}
            </div>
          </article>;
        })}
      </div>
      <footer>
        <span>这是一种基于对话证据的界面观察，不代表诊断。</span>
        <div>
          <button className={atmosphere.echoFeedback === "accepted" ? "active" : ""} type="button" onClick={() => onFeedback("accepted")}>贴近</button>
          <button className={atmosphere.echoFeedback === "rejected" ? "active" : ""} type="button" onClick={() => onFeedback("rejected")}>不太贴近</button>
          <button className={atmosphere.echoFeedback === "undecided" ? "active" : ""} type="button" onClick={() => onFeedback("undecided")}>暂不判断</button>
        </div>
      </footer>
    </section>
  );
}

function entryByCodeSafe(code: string) {
  return entryByCode.get(code)?.hex ?? "#9EB6AF";
}
