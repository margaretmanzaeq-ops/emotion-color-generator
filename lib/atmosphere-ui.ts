import { entryByCode, type EmotionCanvas } from "@/lib/emotion-canvas";
import type { InvestigationWorksheet } from "@/lib/investigation-worksheet";
import type {
  AtmosphereEvent,
  AtmosphereHistoryEvent,
  AtmosphereObservationMode,
} from "@/lib/atmosphere-observer-core";

export type ResponsePhase =
  | "idle"
  | "received"
  | "contextualizing"
  | "forming_response"
  | "reply_ready"
  | "revealing"
  | "settling"
  | "failed";

export type AtmosphereMotionPreference = "full" | "gentle" | "off";
export type AtmosphereEchoFeedback = "accepted" | "rejected" | "undecided" | null;

export type AtmosphereRequestDiagnostic = {
  eventId: string;
  code: string;
  degraded: boolean;
  latencyMs: number | null;
  recordedAt: string;
};

export type AtmosphereVisualState = {
  primaryCode: string | null;
  secondaryCode: string | null;
  primaryColor: string;
  secondaryColor: string;
  luminance: number;
  motion: number;
  depth: number;
  density: number;
  aperture: number;
  focus: number;
  gesture: AtmosphereEvent["semanticField"]["motionGesture"];
};

export type ConversationAtmosphereState = {
  snapshot: AtmosphereVisualState;
  activeSignalIds: string[];
  events: AtmosphereEvent[];
  dismissedSignalIds: string[];
  requestDiagnostics: AtmosphereRequestDiagnostic[];
  echoFeedback: AtmosphereEchoFeedback;
  sourceThroughTurnNumber: number;
  updatedAt: string;
};

export type AtmosphereConversationMessageInput = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sentAt?: string;
};

export type BuildAtmospherePacketInput = {
  mode: AtmosphereObservationMode;
  conversationId: string;
  turnId: string;
  turnNumber: number;
  occurredAt?: string;
  currentUserTurn?: { content: string; sentAt: string };
  conversationWindow: AtmosphereConversationMessageInput[];
  worksheet: InvestigationWorksheet;
  canvas: EmotionCanvas;
  recentEvents: AtmosphereEvent[];
  closureSnapshot?: {
    fullUserEvidence: Array<{ turnId: string; quote: string }>;
    finalCanvasRevision: number;
  };
};

export type AtmosphereObservationResponse = {
  event: AtmosphereEvent | null;
  degraded: boolean;
  code: string;
  diagnostics?: {
    requestId?: string;
    latencyMs?: number;
  };
};

const neutralPrimary = "#9EB6AF";
const neutralSecondary = "#D6C7AE";
const validGestures = new Set(["still", "hover", "gather", "drift", "release"]);
const ATMOSPHERE_EVENT_HISTORY_LIMIT = 80;
const ATMOSPHERE_ACTIVE_SIGNAL_LIMIT = 120;
const ATMOSPHERE_PACKET_HISTORY_LIMIT = 24;
const ATMOSPHERE_RECENCY_FLOOR = 0.08;
const ATMOSPHERE_RECENCY_DECAY = 0.78;

function clamp(value: number, minimum = 0, maximum = 1) {
  return Math.max(minimum, Math.min(maximum, Number.isFinite(value) ? value : minimum));
}

function finiteNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function safeIso(value: unknown, fallback = new Date().toISOString()) {
  if (typeof value !== "string") return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
}

export function createNeutralAtmosphereVisual(): AtmosphereVisualState {
  return {
    primaryCode: null,
    secondaryCode: null,
    primaryColor: neutralPrimary,
    secondaryColor: neutralSecondary,
    luminance: 0.66,
    motion: 0.14,
    depth: 0.34,
    density: 0.22,
    aperture: 0.64,
    focus: 0.78,
    gesture: "still",
  };
}

export function createConversationAtmosphereState(): ConversationAtmosphereState {
  return {
    snapshot: createNeutralAtmosphereVisual(),
    activeSignalIds: [],
    events: [],
    dismissedSignalIds: [],
    requestDiagnostics: [],
    echoFeedback: null,
    sourceThroughTurnNumber: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

function sanitizeVisualState(value: unknown): AtmosphereVisualState {
  const fallback = createNeutralAtmosphereVisual();
  const raw = value && typeof value === "object"
    ? value as Partial<AtmosphereVisualState>
    : {};
  const primaryCode = typeof raw.primaryCode === "string" && entryByCode.has(raw.primaryCode)
    ? raw.primaryCode
    : null;
  const secondaryCode = typeof raw.secondaryCode === "string" && entryByCode.has(raw.secondaryCode)
    ? raw.secondaryCode
    : null;
  return {
    primaryCode,
    secondaryCode,
    primaryColor: primaryCode ? entryByCode.get(primaryCode)!.hex : fallback.primaryColor,
    secondaryColor: secondaryCode ? entryByCode.get(secondaryCode)!.hex : fallback.secondaryColor,
    luminance: clamp(finiteNumber(raw.luminance, fallback.luminance)),
    motion: clamp(finiteNumber(raw.motion, fallback.motion)),
    depth: clamp(finiteNumber(raw.depth, fallback.depth)),
    density: clamp(finiteNumber(raw.density, fallback.density)),
    aperture: clamp(finiteNumber(raw.aperture, fallback.aperture)),
    focus: clamp(finiteNumber(raw.focus, fallback.focus)),
    gesture: typeof raw.gesture === "string" && validGestures.has(raw.gesture)
      ? raw.gesture as AtmosphereVisualState["gesture"]
      : fallback.gesture,
  };
}

function isAtmosphereEvent(value: unknown): value is AtmosphereEvent {
  if (!value || typeof value !== "object") return false;
  const raw = value as Partial<AtmosphereEvent>;
  return raw.schemaVersion === 1 && typeof raw.eventId === "string" &&
    typeof raw.conversationId === "string" && typeof raw.turnId === "string" &&
    typeof raw.turnNumber === "number" && Array.isArray(raw.signals);
}

export function sanitizeConversationAtmosphereState(value: unknown): ConversationAtmosphereState {
  const fallback = createConversationAtmosphereState();
  const raw = value && typeof value === "object"
    ? value as Partial<ConversationAtmosphereState>
    : {};
  const events = Array.isArray(raw.events) ? raw.events.filter(isAtmosphereEvent).slice(-ATMOSPHERE_EVENT_HISTORY_LIMIT) : [];
  const knownSignalIds = new Set(events.flatMap((event) => event.signals.map((signal) => signal.id)));
  const activeSignalIds = Array.isArray(raw.activeSignalIds)
    ? raw.activeSignalIds.filter((id): id is string => typeof id === "string" && knownSignalIds.has(id)).slice(-ATMOSPHERE_ACTIVE_SIGNAL_LIMIT)
    : [];
  const dismissedSignalIds = Array.isArray(raw.dismissedSignalIds)
    ? [...new Set(raw.dismissedSignalIds.filter((id): id is string => typeof id === "string"))].slice(-80)
    : [];
  const requestDiagnostics = Array.isArray(raw.requestDiagnostics)
    ? raw.requestDiagnostics.flatMap((value) => {
        if (!value || typeof value !== "object") return [];
        const diagnostic = value as Partial<AtmosphereRequestDiagnostic>;
        if (typeof diagnostic.eventId !== "string" || typeof diagnostic.code !== "string") return [];
        return [{
          eventId: diagnostic.eventId.slice(0, 220),
          code: diagnostic.code.slice(0, 120),
          degraded: diagnostic.degraded === true,
          latencyMs: typeof diagnostic.latencyMs === "number" && Number.isFinite(diagnostic.latencyMs)
            ? Math.max(0, Math.round(diagnostic.latencyMs))
            : null,
          recordedAt: safeIso(diagnostic.recordedAt),
        }];
      }).slice(-20)
    : [];
  return {
    snapshot: sanitizeVisualState(raw.snapshot),
    activeSignalIds,
    events,
    dismissedSignalIds,
    requestDiagnostics,
    echoFeedback: raw.echoFeedback === "accepted" || raw.echoFeedback === "rejected" ||
      raw.echoFeedback === "undecided" ? raw.echoFeedback : null,
    sourceThroughTurnNumber: Math.max(0, Math.min(999, Math.floor(finiteNumber(raw.sourceThroughTurnNumber, 0)))),
    updatedAt: safeIso(raw.updatedAt, fallback.updatedAt),
  };
}

export function recordAtmosphereRequestDiagnostic(
  current: ConversationAtmosphereState,
  diagnostic: AtmosphereRequestDiagnostic,
): ConversationAtmosphereState {
  const state = sanitizeConversationAtmosphereState(current);
  const requestDiagnostics = [
    ...state.requestDiagnostics.filter((item) => item.eventId !== diagnostic.eventId),
    diagnostic,
  ].slice(-20);
  return {
    ...state,
    requestDiagnostics,
    updatedAt: safeIso(diagnostic.recordedAt),
  };
}

function signalLayerWeight(layer: string) {
  return ({ "1": 0.92, "2": 0.76, "3": 1, "4": 0.82, "5": 0.88, "6": 0.74 } as Record<string, number>)[layer] ?? 0.7;
}

function smooth(previous: number, target: number) {
  return clamp(previous * 0.72 + target * 0.28);
}

function targetFromSemanticField(
  previous: AtmosphereVisualState,
  event: AtmosphereEvent,
  colors: Array<{ code: string; hex: string; score: number }>,
): AtmosphereVisualState {
  const energyTargets = { low: 0.12, medium: 0.26, high: 0.44, unknown: previous.motion };
  const clarityTargets = { diffuse: 0.48, soft: 0.68, clear: 0.9, unknown: previous.focus };
  const pressureTargets = { contracted: 0.38, held: 0.56, open: 0.78, unknown: previous.aperture };
  const spatialDepth = { contract: 0.56, hold: 0.42, open: 0.3 };
  const spatialDensity = { contract: 0.48, hold: 0.3, open: 0.18 };
  const top = colors[0];
  const secondary = colors.find((candidate) => candidate.code !== top?.code);
  const strongest = top?.score ?? 0;
  let motionTarget = energyTargets[event.semanticField.energy];
  let densityTarget = spatialDensity[event.semanticField.spatialTendency];
  if (event.changeRelation === "intensify") {
    motionTarget = clamp(motionTarget + 0.08);
    densityTarget = clamp(densityTarget + 0.08);
  }
  if (event.changeRelation === "soften" || event.changeRelation === "settle" || event.decision === "settle") {
    motionTarget = Math.min(motionTarget, 0.14);
    densityTarget = Math.min(densityTarget, 0.24);
  }
  return {
    primaryCode: top?.code ?? previous.primaryCode,
    secondaryCode: secondary?.code ?? (top ? null : previous.secondaryCode),
    primaryColor: top?.hex ?? previous.primaryColor,
    secondaryColor: secondary?.hex ?? (top ? neutralSecondary : previous.secondaryColor),
    luminance: smooth(previous.luminance, clamp(0.58 + strongest * 0.48, 0.56, 0.86)),
    motion: smooth(previous.motion, motionTarget),
    depth: smooth(previous.depth, spatialDepth[event.semanticField.spatialTendency]),
    density: smooth(previous.density, densityTarget),
    aperture: smooth(previous.aperture, pressureTargets[event.semanticField.pressure]),
    focus: smooth(previous.focus, clarityTargets[event.semanticField.clarity]),
    gesture: event.semanticField.motionGesture,
  };
}

function atmosphereRecencyWeight(signalTurnNumber: number, latestTurnNumber: number) {
  const age = Math.max(0, latestTurnNumber - signalTurnNumber);
  return Math.max(ATMOSPHERE_RECENCY_FLOOR, ATMOSPHERE_RECENCY_DECAY ** age);
}

function weightedActiveSignals(events: AtmosphereEvent[], signalIds: string[], latestTurnNumber: number) {
  const byId = new Map(events.flatMap((event) => event.signals.map((signal) => [
    signal.id,
    { signal, turnNumber: event.turnNumber },
  ] as const)));
  return signalIds.flatMap((id) => {
    const found = byId.get(id);
    const signal = found?.signal;
    const localEntry = signal ? entryByCode.get(signal.code) : null;
    if (!signal || !localEntry) return [];
    const tentativeCap = signal.epistemicStatus === "tentative"
      ? Math.min(signal.normalizedWeight, 0.16)
      : signal.normalizedWeight;
    return [{
      signal,
      turnNumber: found.turnNumber,
      code: localEntry.code,
      hex: localEntry.hex,
      score: clamp(tentativeCap) * signalLayerWeight(signal.layer) *
        atmosphereRecencyWeight(found.turnNumber, latestTurnNumber),
    }];
  });
}

function colorsForSignalIds(events: AtmosphereEvent[], signalIds: string[], latestTurnNumber: number) {
  const accumulated = new Map<string, { code: string; hex: string; score: number }>();
  for (const item of weightedActiveSignals(events, signalIds, latestTurnNumber)) {
    const previous = accumulated.get(item.code);
    accumulated.set(item.code, {
      code: item.code,
      hex: item.hex,
      score: clamp((previous?.score ?? 0) + item.score),
    });
  }
  return [...accumulated.values()].sort((left, right) => right.score - left.score);
}

function snapshotAfterSignalRemoval(
  previous: AtmosphereVisualState,
  colors: ReturnType<typeof colorsForSignalIds>,
): AtmosphereVisualState {
  const neutral = createNeutralAtmosphereVisual();
  const primary = colors[0];
  const secondary = colors.find((candidate) => candidate.code !== primary?.code);
  return {
    ...previous,
    primaryCode: primary?.code ?? null,
    secondaryCode: secondary?.code ?? null,
    primaryColor: primary?.hex ?? neutral.primaryColor,
    secondaryColor: secondary?.hex ?? neutral.secondaryColor,
    luminance: primary ? previous.luminance : smooth(previous.luminance, neutral.luminance),
    motion: primary ? previous.motion : smooth(previous.motion, neutral.motion),
    depth: primary ? previous.depth : smooth(previous.depth, neutral.depth),
    density: primary ? previous.density : smooth(previous.density, neutral.density),
    aperture: primary ? previous.aperture : smooth(previous.aperture, neutral.aperture),
    focus: primary ? previous.focus : smooth(previous.focus, neutral.focus),
    gesture: primary ? previous.gesture : "still",
  };
}

export function applyAtmosphereEvent(
  current: ConversationAtmosphereState,
  event: AtmosphereEvent,
): ConversationAtmosphereState {
  const state = sanitizeConversationAtmosphereState(current);
  if (state.events.some((item) => item.eventId === event.eventId)) return state;
  if (event.turnNumber < state.sourceThroughTurnNumber) return state;
  const events = [...state.events, event].slice(-ATMOSPHERE_EVENT_HISTORY_LIMIT);
  const dismissed = new Set(state.dismissedSignalIds);
  const withdrawn = new Set(event.withdrawSignalIds);
  const validNewIds = event.signals.flatMap((signal) => {
    const localEntry = entryByCode.get(signal.code);
    return localEntry && !dismissed.has(signal.id) ? [signal.id] : [];
  });
  const retained = state.activeSignalIds.filter((id) => !withdrawn.has(id) && !dismissed.has(id));
  // A shift changes emphasis; it does not erase earlier grounded atmosphere.
  // Earlier signals remain accumulated and their visual share decays by turn.
  const activeSignalIds = [...new Set([...retained, ...validNewIds])]
    .slice(-ATMOSPHERE_ACTIVE_SIGNAL_LIMIT);
  if (event.decision === "hold" || event.decision === "abstain") {
    return {
      ...state,
      events,
      sourceThroughTurnNumber: Math.max(state.sourceThroughTurnNumber, event.turnNumber),
      updatedAt: event.createdAt,
    };
  }
  const colors = colorsForSignalIds(events, activeSignalIds, event.turnNumber);
  const snapshot = event.decision === "settle" && !colors.length
    ? {
        ...state.snapshot,
        motion: smooth(state.snapshot.motion, 0.1),
        density: smooth(state.snapshot.density, 0.2),
        gesture: "still" as const,
      }
    : event.decision === "repair" && !colors.length
      ? snapshotAfterSignalRemoval(state.snapshot, colors)
    : targetFromSemanticField(state.snapshot, event, colors);
  return {
    ...state,
    snapshot,
    activeSignalIds,
    events,
    sourceThroughTurnNumber: Math.max(state.sourceThroughTurnNumber, event.turnNumber),
    updatedAt: event.createdAt,
  };
}

export function dismissAtmosphereSignal(
  current: ConversationAtmosphereState,
  signalId: string,
): ConversationAtmosphereState {
  const state = sanitizeConversationAtmosphereState(current);
  const activeSignalIds = state.activeSignalIds.filter((id) => id !== signalId);
  return {
    ...state,
    snapshot: snapshotAfterSignalRemoval(
      state.snapshot,
      colorsForSignalIds(state.events, activeSignalIds, state.sourceThroughTurnNumber),
    ),
    activeSignalIds,
    dismissedSignalIds: [...new Set([...state.dismissedSignalIds, signalId])].slice(-80),
    echoFeedback: "rejected",
    updatedAt: new Date().toISOString(),
  };
}

export function setAtmosphereEchoFeedback(
  current: ConversationAtmosphereState,
  feedback: Exclude<AtmosphereEchoFeedback, null>,
): ConversationAtmosphereState {
  return { ...current, echoFeedback: feedback, updatedAt: new Date().toISOString() };
}

function historyEvent(event: AtmosphereEvent, latestTurnNumber: number): AtmosphereHistoryEvent {
  return {
    eventId: event.eventId,
    turnId: event.turnId,
    turnNumber: event.turnNumber,
    decision: event.decision,
    changeRelation: event.changeRelation,
    relativeWeight: atmosphereRecencyWeight(event.turnNumber, latestTurnNumber),
    signals: event.signals.map((signal) => ({
      id: signal.id,
      code: signal.code,
      epistemicStatus: signal.epistemicStatus,
    })),
  };
}

export function buildAtmosphereObservationPacket(input: BuildAtmospherePacketInput) {
  return {
    schemaVersion: 1 as const,
    eventId: `${input.conversationId}:${input.turnId}:atmosphere:${input.mode}:v1`,
    mode: input.mode,
    conversationId: input.conversationId,
    turnId: input.turnId,
    turnNumber: input.turnNumber,
    occurredAt: input.occurredAt ?? new Date().toISOString(),
    currentUserTurn: input.mode === "user_turn" ? input.currentUserTurn : undefined,
    conversationWindow: input.conversationWindow.slice(-24),
    evidenceSnapshot: input.worksheet,
    canvasSnapshot: input.canvas,
    recentAtmosphereEvents: input.recentEvents
      .slice(-ATMOSPHERE_PACKET_HISTORY_LIMIT)
      .map((event) => historyEvent(event, input.turnNumber)),
    closureSnapshot: input.mode === "closure" ? input.closureSnapshot : undefined,
  };
}

export async function requestAtmosphereObservation(
  packet: ReturnType<typeof buildAtmosphereObservationPacket>,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<AtmosphereObservationResponse> {
  const controller = new AbortController();
  const abortFromExternal = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) abortFromExternal();
  else externalSignal?.addEventListener("abort", abortFromExternal, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException("Atmosphere timeout", "TimeoutError")), timeoutMs);
  try {
    const response = await fetch("/api/atmosphere-observation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ packet }),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({})) as Partial<AtmosphereObservationResponse>;
    return {
      event: isAtmosphereEvent(payload.event) ? payload.event : null,
      degraded: !response.ok || payload.degraded === true,
      code: typeof payload.code === "string" ? payload.code : response.ok ? "atmosphere_empty" : "atmosphere_request_failed",
      diagnostics: payload.diagnostics,
    };
  } catch (error) {
    return {
      event: null,
      degraded: true,
      code: error instanceof DOMException && error.name === "AbortError"
        ? "atmosphere_request_aborted"
        : "atmosphere_observation_unavailable",
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", abortFromExternal);
  }
}

export function activeAtmosphereSignals(state: ConversationAtmosphereState) {
  const sanitized = sanitizeConversationAtmosphereState(state);
  const weighted = weightedActiveSignals(
    sanitized.events,
    sanitized.activeSignalIds,
    sanitized.sourceThroughTurnNumber,
  );
  const latestByCode = new Map<string, (typeof weighted)[number]>();
  const accumulatedByCode = new Map<string, number>();
  for (const item of weighted) {
    accumulatedByCode.set(item.code, clamp((accumulatedByCode.get(item.code) ?? 0) + item.score));
    const previous = latestByCode.get(item.code);
    if (!previous || item.turnNumber >= previous.turnNumber) latestByCode.set(item.code, item);
  }
  return [...latestByCode.values()]
    .map((item) => ({
      ...item.signal,
      hex: item.hex,
      normalizedWeight: accumulatedByCode.get(item.code) ?? item.score,
    }))
    .sort((left, right) => right.normalizedWeight - left.normalizedWeight)
    .slice(0, 6);
}

export function latestClosureAtmosphereEvent(state: ConversationAtmosphereState) {
  return [...state.events].reverse().find((event) => event.mode === "closure") ?? null;
}
