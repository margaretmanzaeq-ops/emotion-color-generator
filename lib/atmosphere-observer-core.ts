export const atmosphereModes = ["user_turn", "canvas_commit", "closure"] as const;
export type AtmosphereObservationMode = (typeof atmosphereModes)[number];

export const atmosphereDecisions = ["change", "hold", "abstain", "repair", "settle"] as const;
export type AtmosphereDecision = (typeof atmosphereDecisions)[number];

export const atmosphereChangeRelations = [
  "continue",
  "intensify",
  "soften",
  "shift",
  "repair",
  "settle",
  "unclear",
] as const;
export type AtmosphereChangeRelation = (typeof atmosphereChangeRelations)[number];

export const atmosphereEpistemicStatuses = ["direct", "formal", "supported", "tentative"] as const;
export type AtmosphereEpistemicStatus = (typeof atmosphereEpistemicStatuses)[number];

export const atmosphereSaliences = ["low", "medium", "high"] as const;
export type AtmosphereSalience = (typeof atmosphereSaliences)[number];

export const atmosphereUncertaintyCodes = [
  "none",
  "insufficient_evidence",
  "conflicting_evidence",
  "correction_pending",
  "control_turn",
] as const;
export type AtmosphereUncertaintyCode = (typeof atmosphereUncertaintyCodes)[number];

export const atmosphereLayerIds = ["1", "2", "3", "4", "5", "6"] as const;
export type AtmosphereLayerId = (typeof atmosphereLayerIds)[number];

export type AtmosphereCodebookEntry = {
  code: string;
  label: string;
  layer: AtmosphereLayerId;
  coreMeaning: string;
  definition: string;
  boundary: string;
  metaphor: string;
  hex: string;
};

export type AtmosphereCodebook = Map<string, AtmosphereCodebookEntry>;

export type AtmosphereConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sentAt?: string;
};

export type AtmosphereEvidenceSnapshot = {
  activeEvidence: Array<{
    id: string;
    turnId: string;
    turnNumber: number;
    quote: string;
    kind: "new" | "confirmation" | "correction" | "rejection" | "boundary";
    layers: AtmosphereLayerId[];
  }>;
  candidateCodes: Array<{
    evidenceId: string;
    layer: AtmosphereLayerId;
    code: string;
    status: "candidate";
  }>;
  formalCodes: Array<{
    layer: AtmosphereLayerId;
    code: string;
    evidence: string;
    source: "user" | "consultant";
  }>;
  rejectedEvidenceIds: string[];
  supersededEvidenceIds: string[];
  blockedTurnIds: string[];
  theoryVersion: string;
  theoryContentHash: string;
};

export type AtmosphereCanvasSnapshot = Record<AtmosphereLayerId, Array<{
  id: string;
  code: string;
  evidenceQuotes: string[];
  sourceTurnIds: string[];
  source: "user" | "ai";
  status: string;
}>>;

export type AtmosphereHistoryEvent = {
  eventId: string;
  turnId: string;
  turnNumber: number;
  decision: AtmosphereDecision;
  changeRelation: AtmosphereChangeRelation;
  relativeWeight: number;
  signals: Array<{
    id: string;
    code: string;
    epistemicStatus: AtmosphereEpistemicStatus;
  }>;
};

export type AtmosphereObservationPacket = {
  schemaVersion: 1;
  eventId: string;
  mode: AtmosphereObservationMode;
  conversationId: string;
  turnId: string;
  turnNumber: number;
  occurredAt: string;
  currentUserTurn?: {
    content: string;
    sentAt: string;
  };
  conversationWindow: AtmosphereConversationMessage[];
  evidenceSnapshot: AtmosphereEvidenceSnapshot;
  canvasSnapshot: AtmosphereCanvasSnapshot;
  recentAtmosphereEvents: AtmosphereHistoryEvent[];
  closureSnapshot?: {
    fullUserEvidence: Array<{ turnId: string; quote: string }>;
    finalCanvasRevision: number;
  };
};

export type AtmosphereEvidenceReference = {
  turnId: string;
  quote: string;
};

export type RawAtmosphereSignal = {
  code?: unknown;
  evidence?: unknown;
  epistemicStatus?: unknown;
  salience?: unknown;
};

export type RawAtmosphereEvent = {
  decision?: unknown;
  changeRelation?: unknown;
  signals?: unknown;
  withdrawSignalIds?: unknown;
  semanticField?: unknown;
  uncertaintyCode?: unknown;
  closureNodes?: unknown;
};

function parsedObject(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

export function parseAtmosphereToolArguments(value: unknown, expectedName: string) {
  let parsed = parsedObject(value);
  if (!parsed) return null;
  // Some OpenAI-compatible providers wrap a forced tool's real arguments in
  // { tool, arguments }. The outer tool_call remains authoritative; unwrap
  // only a wrapper that names the same tool so ordinary payloads stay intact.
  const wrapperName = typeof parsed.tool === "string"
    ? parsed.tool
    : typeof parsed.name === "string"
      ? parsed.name
      : null;
  if (wrapperName === expectedName) {
    parsed = parsedObject(parsed.arguments) ?? parsed;
  }
  return parsed;
}

export type AtmosphereEvent = {
  schemaVersion: 1;
  eventId: string;
  conversationId: string;
  turnId: string;
  turnNumber: number;
  mode: AtmosphereObservationMode;
  createdAt: string;
  decision: AtmosphereDecision;
  changeRelation: AtmosphereChangeRelation;
  signals: Array<{
    id: string;
    code: string;
    label: string;
    layer: AtmosphereLayerId;
    hex: string;
    metaphor: string;
    evidence: AtmosphereEvidenceReference[];
    epistemicStatus: AtmosphereEpistemicStatus;
    salience: AtmosphereSalience;
    normalizedWeight: number;
  }>;
  withdrawSignalIds: string[];
  semanticField: {
    energy: "low" | "medium" | "high" | "unknown";
    clarity: "diffuse" | "soft" | "clear" | "unknown";
    pressure: "contracted" | "held" | "open" | "unknown";
    motionGesture: "still" | "hover" | "gather" | "drift" | "release";
    spatialTendency: "contract" | "hold" | "open";
  };
  uncertaintyCode: AtmosphereUncertaintyCode;
  closureNodes: Array<{
    kind: "opening" | "shift" | "closing" | "uncertainty";
    signalId: string;
    evidence: AtmosphereEvidenceReference[];
  }>;
  diagnostics: {
    requestId: string;
    model?: string;
    latencyMs: number;
    toolCalls: number;
    degraded: boolean;
    validationWarnings: string[];
  };
};

export type AtmosphereDiagnosticsInput = {
  requestId: string;
  model?: string;
  latencyMs?: number;
  toolCalls?: number;
  degraded?: boolean;
  validationWarnings?: string[];
};

export type AtmosphereLookupArguments = {
  evidenceQuotes?: unknown;
  layers?: unknown;
  limit?: unknown;
};

export type AtmosphereLookupResult = {
  ok: boolean;
  code: string;
  candidates: Array<Omit<AtmosphereCodebookEntry, "hex"> & { evidenceQuote: string }>;
};

const evidenceKinds = ["new", "confirmation", "correction", "rejection", "boundary"] as const;
const energies = ["low", "medium", "high", "unknown"] as const;
const clarities = ["diffuse", "soft", "clear", "unknown"] as const;
const pressures = ["contracted", "held", "open", "unknown"] as const;
const motionGestures = ["still", "hover", "gather", "drift", "release"] as const;
const spatialTendencies = ["contract", "hold", "open"] as const;
const closureKinds = ["opening", "shift", "closing", "uncertainty"] as const;

function text(value: unknown, limit: number, collapse = false) {
  if (typeof value !== "string") return "";
  const result = collapse ? value.trim().replace(/\s+/g, " ") : value.trim();
  return result.slice(0, limit);
}

function stringList(value: unknown, limit: number, itemLimit: number) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap((item) => {
    const normalized = text(item, itemLimit);
    return normalized ? [normalized] : [];
  }))].slice(0, limit);
}

function numberInRange(value: unknown, minimum: number, maximum: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(minimum, Math.min(maximum, Math.floor(value)))
    : fallback;
}

function enumValue<T extends readonly string[]>(value: unknown, allowed: T, fallback: T[number]): T[number] {
  return typeof value === "string" && allowed.includes(value)
    ? value as T[number]
    : fallback;
}

function stableId(prefix: string, value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

function isoDate(value: unknown, fallback = new Date().toISOString()) {
  if (typeof value !== "string") return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function layerFromCode(code: string): AtmosphereLayerId | null {
  const layer = code.split(".")[0];
  return atmosphereLayerIds.includes(layer as AtmosphereLayerId)
    ? layer as AtmosphereLayerId
    : null;
}

function validLayers(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is AtmosphereLayerId =>
    typeof item === "string" && atmosphereLayerIds.includes(item as AtmosphereLayerId),
  ))];
}

export function createAtmosphereCodebook(value: unknown): AtmosphereCodebook {
  const entries = Array.isArray(value) ? value : [];
  const codebook: AtmosphereCodebook = new Map();
  for (const item of entries) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const code = text(raw.code, 40);
    const layer = layerFromCode(code);
    const label = text(raw.label, 120, true);
    const hex = text(raw.hex, 16);
    if (!code || !layer || !label || !/^#[0-9a-f]{6}$/i.test(hex)) continue;
    codebook.set(code, {
      code,
      label,
      layer,
      coreMeaning: text(raw.coreMeaning, 500, true),
      definition: text(raw.definition, 1_000, true),
      boundary: text(raw.boundary, 800, true),
      metaphor: text(raw.metaphor, 240, true),
      hex: hex.toUpperCase(),
    });
  }
  return codebook;
}

function sanitizeConversationWindow(value: unknown, currentTurnId: string) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const role = raw.role === "assistant" ? "assistant" as const : raw.role === "user" ? "user" as const : null;
    const content = text(raw.content, 4_000);
    if (!role || !content) return [];
    return [{
      id: text(raw.id, 120) || `${role}-${currentTurnId}-${index + 1}`,
      role,
      content,
      sentAt: typeof raw.sentAt === "string" ? isoDate(raw.sentAt) : undefined,
    } satisfies AtmosphereConversationMessage];
  }).slice(-24);
}

function evidenceSnapshotFromWorksheet(
  raw: Record<string, unknown>,
  codebook: AtmosphereCodebook,
  theory: { version: string; contentHash: string },
): AtmosphereEvidenceSnapshot {
  const rawEvidence = Array.isArray(raw.evidence) ? raw.evidence : [];
  const rejectedEvidenceIds: string[] = [];
  const supersededEvidenceIds: string[] = [];
  const blockedTurnIds: string[] = [];
  const activeEvidence = rawEvidence.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const id = text(entry.id, 120) || `evidence-${index + 1}`;
    const turnId = text(entry.turnId, 120);
    const quote = text(entry.quote, 4_000);
    if (!turnId || !quote) return [];
    if (entry.status === "rejected") {
      rejectedEvidenceIds.push(id);
      blockedTurnIds.push(turnId);
      return [];
    }
    if (entry.status === "superseded") {
      supersededEvidenceIds.push(id);
      blockedTurnIds.push(turnId);
      return [];
    }
    return [{
      id,
      turnId,
      turnNumber: numberInRange(entry.turnNumber, 0, 999, 0),
      quote,
      kind: enumValue(entry.kind, evidenceKinds, "new"),
      layers: validLayers(entry.layers),
    }];
  }).slice(-160);
  const activeIds = new Set(activeEvidence.map((item) => item.id));
  const candidateCodes = (Array.isArray(raw.candidates) ? raw.candidates : []).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const evidenceId = text(entry.evidenceId, 120);
    const code = text(entry.code, 40);
    const manual = codebook.get(code);
    if (!manual || !activeIds.has(evidenceId)) return [];
    return [{ evidenceId, layer: manual.layer, code, status: "candidate" as const }];
  }).slice(-240);
  const formalCodes = (Array.isArray(raw.formalCodes) ? raw.formalCodes : []).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const code = text(entry.code, 40);
    const manual = codebook.get(code);
    if (!manual) return [];
    return [{
      layer: manual.layer,
      code,
      evidence: text(entry.evidence, 480),
      source: entry.source === "user" ? "user" as const : "consultant" as const,
    }];
  }).slice(-120);
  return {
    activeEvidence,
    candidateCodes,
    formalCodes,
    rejectedEvidenceIds: [...new Set(rejectedEvidenceIds)],
    supersededEvidenceIds: [...new Set(supersededEvidenceIds)],
    blockedTurnIds: [...new Set(blockedTurnIds)],
    theoryVersion: theory.version,
    theoryContentHash: theory.contentHash,
  };
}

function sanitizeEvidenceSnapshot(
  value: unknown,
  codebook: AtmosphereCodebook,
  theory: { version: string; contentHash: string },
) {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  if (Array.isArray(raw.evidence)) return evidenceSnapshotFromWorksheet(raw, codebook, theory);
  const activeEvidence = (Array.isArray(raw.activeEvidence) ? raw.activeEvidence : []).flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const turnId = text(entry.turnId, 120);
    const quote = text(entry.quote, 4_000);
    if (!turnId || !quote) return [];
    return [{
      id: text(entry.id, 120) || `evidence-${index + 1}`,
      turnId,
      turnNumber: numberInRange(entry.turnNumber, 0, 999, 0),
      quote,
      kind: enumValue(entry.kind, evidenceKinds, "new"),
      layers: validLayers(entry.layers),
    }];
  }).slice(-160);
  const activeIds = new Set(activeEvidence.map((item) => item.id));
  const candidateCodes = (Array.isArray(raw.candidateCodes) ? raw.candidateCodes : []).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const evidenceId = text(entry.evidenceId, 120);
    const code = text(entry.code, 40);
    const manual = codebook.get(code);
    if (!manual || !activeIds.has(evidenceId)) return [];
    return [{ evidenceId, layer: manual.layer, code, status: "candidate" as const }];
  }).slice(-240);
  const formalCodes = (Array.isArray(raw.formalCodes) ? raw.formalCodes : []).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const entry = item as Record<string, unknown>;
    const code = text(entry.code, 40);
    const manual = codebook.get(code);
    if (!manual) return [];
    return [{
      layer: manual.layer,
      code,
      evidence: text(entry.evidence, 480),
      source: entry.source === "user" ? "user" as const : "consultant" as const,
    }];
  }).slice(-120);
  return {
    activeEvidence,
    candidateCodes,
    formalCodes,
    rejectedEvidenceIds: stringList(raw.rejectedEvidenceIds, 160, 120),
    supersededEvidenceIds: stringList(raw.supersededEvidenceIds, 160, 120),
    blockedTurnIds: stringList(raw.blockedTurnIds, 160, 120),
    theoryVersion: theory.version,
    theoryContentHash: theory.contentHash,
  } satisfies AtmosphereEvidenceSnapshot;
}

function sanitizeCanvas(value: unknown, codebook: AtmosphereCodebook): AtmosphereCanvasSnapshot {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return Object.fromEntries(atmosphereLayerIds.map((layer) => {
    const items = Array.isArray(raw[layer]) ? raw[layer] as unknown[] : [];
    const seen = new Set<string>();
    const valid = items.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const entry = item as Record<string, unknown>;
      const code = text(entry.code, 40);
      const manual = codebook.get(code);
      if (!manual || manual.layer !== layer || seen.has(code)) return [];
      seen.add(code);
      return [{
        id: text(entry.id, 120) || `canvas-${code}`,
        code,
        evidenceQuotes: stringList(entry.evidenceQuotes, 8, 500),
        sourceTurnIds: stringList(entry.sourceTurnIds, 12, 120),
        source: entry.source === "user" ? "user" as const : "ai" as const,
        status: text(entry.status, 40) || "proposed",
      }];
    });
    return [layer, valid];
  })) as AtmosphereCanvasSnapshot;
}

function sanitizeHistory(value: unknown, codebook: AtmosphereCodebook): AtmosphereHistoryEvent[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const eventId = text(raw.eventId, 160);
    const turnId = text(raw.turnId, 120);
    if (!eventId || !turnId) return [];
    const signals = (Array.isArray(raw.signals) ? raw.signals : []).flatMap((signal) => {
      if (!signal || typeof signal !== "object") return [];
      const entry = signal as Record<string, unknown>;
      const code = text(entry.code, 40);
      if (!codebook.has(code)) return [];
      return [{
        id: text(entry.id, 120) || stableId("atmosphere-signal", `${eventId}:${code}`),
        code,
        epistemicStatus: enumValue(entry.epistemicStatus, atmosphereEpistemicStatuses, "tentative"),
      }];
    }).slice(0, 3);
    return [{
      eventId,
      turnId,
      turnNumber: numberInRange(raw.turnNumber, 0, 999, 0),
      decision: enumValue(raw.decision, atmosphereDecisions, "abstain"),
      changeRelation: enumValue(raw.changeRelation, atmosphereChangeRelations, "unclear"),
      relativeWeight: numberInRange(raw.relativeWeight, 0.08, 1, 1),
      signals,
    }];
  }).slice(-24);
}

export function sanitizeAtmosphereObservationPacket(
  value: unknown,
  codebook: AtmosphereCodebook,
  theory: { version: string; contentHash: string },
): AtmosphereObservationPacket | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const conversationId = text(raw.conversationId, 120);
  const turnId = text(raw.turnId, 120);
  if (!conversationId || !turnId) return null;
  const mode = enumValue(raw.mode, atmosphereModes, "user_turn");
  const currentRaw = raw.currentUserTurn && typeof raw.currentUserTurn === "object"
    ? raw.currentUserTurn as Record<string, unknown>
    : {};
  const currentContent = text(currentRaw.content ?? raw.currentUserMessage, 4_000);
  if (mode === "user_turn" && !currentContent) return null;
  const currentUserTurn = currentContent
    ? { content: currentContent, sentAt: isoDate(currentRaw.sentAt ?? raw.occurredAt) }
    : undefined;
  const conversationWindow = sanitizeConversationWindow(
    raw.conversationWindow ?? raw.messages,
    turnId,
  );
  if (currentUserTurn && !conversationWindow.some((message) => message.id === turnId)) {
    conversationWindow.push({
      id: turnId,
      role: "user",
      content: currentUserTurn.content,
      sentAt: currentUserTurn.sentAt,
    });
  }
  const evidenceSnapshot = sanitizeEvidenceSnapshot(
    raw.evidenceSnapshot ?? raw.worksheet,
    codebook,
    theory,
  );
  const canvasSnapshot = sanitizeCanvas(raw.canvasSnapshot ?? raw.canvas, codebook);
  for (const layer of atmosphereLayerIds) {
    for (const item of canvasSnapshot[layer]) {
      if (!evidenceSnapshot.formalCodes.some((formal) => formal.code === item.code)) {
        evidenceSnapshot.formalCodes.push({
          layer,
          code: item.code,
          evidence: item.evidenceQuotes.join("；"),
          source: item.source === "user" ? "user" : "consultant",
        });
      }
    }
  }
  const closureRaw = raw.closureSnapshot && typeof raw.closureSnapshot === "object"
    ? raw.closureSnapshot as Record<string, unknown>
    : null;
  const closureSnapshot = closureRaw
    ? {
        fullUserEvidence: (Array.isArray(closureRaw.fullUserEvidence) ? closureRaw.fullUserEvidence : []).flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const entry = item as Record<string, unknown>;
          const evidenceTurnId = text(entry.turnId, 120);
          const quote = text(entry.quote, 4_000);
          return evidenceTurnId && quote ? [{ turnId: evidenceTurnId, quote }] : [];
        }).slice(-120),
        finalCanvasRevision: numberInRange(closureRaw.finalCanvasRevision, 0, 999_999, 0),
      }
    : undefined;
  return {
    schemaVersion: 1,
    eventId: text(raw.eventId, 160) || `${conversationId}:${turnId}:atmosphere:v1`,
    mode,
    conversationId,
    turnId,
    turnNumber: numberInRange(raw.turnNumber, 0, 999, 0),
    occurredAt: isoDate(raw.occurredAt),
    currentUserTurn,
    conversationWindow: conversationWindow.slice(-24),
    evidenceSnapshot,
    canvasSnapshot,
    recentAtmosphereEvents: sanitizeHistory(raw.recentAtmosphereEvents, codebook),
    closureSnapshot,
  };
}

export function isAtmosphereControlTurn(value: unknown) {
  const content = text(value, 4_000, true);
  return /^(?:请先)?核对整段对话|^请核对整段对话|^(?:请)?(?:调用|生成|整理)(?:一下|当前|六层|情绪|编码)*画布|^生成(?:当前|最终)?完整描述/.test(content);
}

function evidenceSources(packet: AtmosphereObservationPacket) {
  const blockedTurnIds = new Set(packet.evidenceSnapshot.blockedTurnIds);
  const sources: Array<{ turnId: string; content: string; current: boolean }> = [];
  if (packet.currentUserTurn && !blockedTurnIds.has(packet.turnId)) {
    sources.push({ turnId: packet.turnId, content: packet.currentUserTurn.content, current: true });
  }
  for (const message of packet.conversationWindow) {
    if (message.role !== "user" || blockedTurnIds.has(message.id)) continue;
    sources.push({ turnId: message.id, content: message.content, current: message.id === packet.turnId });
  }
  for (const evidence of packet.evidenceSnapshot.activeEvidence) {
    if (blockedTurnIds.has(evidence.turnId)) continue;
    sources.push({ turnId: evidence.turnId, content: evidence.quote, current: evidence.turnId === packet.turnId });
  }
  for (const layer of atmosphereLayerIds) {
    for (const item of packet.canvasSnapshot[layer]) {
      item.evidenceQuotes.forEach((quote, index) => {
        const turnId = item.sourceTurnIds[index] || item.sourceTurnIds[0];
        if (turnId && !blockedTurnIds.has(turnId)) {
          sources.push({ turnId, content: quote, current: turnId === packet.turnId });
        }
      });
    }
  }
  for (const evidence of packet.closureSnapshot?.fullUserEvidence ?? []) {
    if (blockedTurnIds.has(evidence.turnId)) continue;
    sources.push({ turnId: evidence.turnId, content: evidence.quote, current: evidence.turnId === packet.turnId });
  }
  return sources;
}

export function verifyAtmosphereEvidence(
  packet: AtmosphereObservationPacket,
  value: unknown,
) {
  if (!Array.isArray(value)) return [];
  const sources = evidenceSources(packet);
  const seen = new Set<string>();
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const turnId = text(raw.turnId, 120);
    const quote = text(raw.quote, 160);
    if (!turnId || !quote) return [];
    const source = sources.find((candidate) => candidate.turnId === turnId && candidate.content.includes(quote));
    const key = `${turnId}:${quote}`;
    if (!source || seen.has(key)) return [];
    seen.add(key);
    return [{ turnId, quote, current: source.current }];
  }).slice(0, 3);
}

function findVerifiableQuote(packet: AtmosphereObservationPacket, quote: string) {
  return evidenceSources(packet).find((source) => source.content.includes(quote));
}

export function lookupAtmosphereCodebook(
  packet: AtmosphereObservationPacket,
  args: AtmosphereLookupArguments,
  search: (
    layer: AtmosphereLayerId,
    queries: string[],
    limit: number,
  ) => AtmosphereCodebookEntry[],
): AtmosphereLookupResult {
  const quotes = stringList(args.evidenceQuotes, 3, 160)
    .filter((quote) => Boolean(findVerifiableQuote(packet, quote)));
  if (!quotes.length) {
    return { ok: false, code: "unverifiable_evidence", candidates: [] };
  }
  const layers = validLayers(args.layers);
  if (!layers.length) {
    return { ok: false, code: "invalid_layers", candidates: [] };
  }
  const limit = numberInRange(args.limit, 1, 8, 6);
  const seen = new Set<string>();
  const candidates = layers.flatMap((layer) => search(layer, quotes, limit))
    .flatMap((entry) => {
      if (seen.has(entry.code)) return [];
      seen.add(entry.code);
      const safe = { ...entry, hex: undefined };
      delete safe.hex;
      return [{ ...safe, evidenceQuote: quotes[0] }];
    })
    .slice(0, limit);
  return { ok: true, code: candidates.length ? "ok" : "no_candidates", candidates };
}

function hasCorrectionEvidence(packet: AtmosphereObservationPacket) {
  const currentEvidence = packet.evidenceSnapshot.activeEvidence.filter((item) => item.turnId === packet.turnId);
  if (currentEvidence.some((item) => item.kind === "correction" || item.kind === "rejection" || item.kind === "boundary")) {
    return true;
  }
  const content = packet.currentUserTurn?.content ?? "";
  return /(?:不对|不是这个意思|理解错|别这样理解|我没说过|不想谈|别问|不要再问|到此为止)/.test(content);
}

function formalCodes(packet: AtmosphereObservationPacket) {
  return new Set([
    ...packet.evidenceSnapshot.formalCodes.map((item) => item.code),
    ...atmosphereLayerIds.flatMap((layer) => packet.canvasSnapshot[layer].map((item) => item.code)),
  ]);
}

function candidateCodes(packet: AtmosphereObservationPacket) {
  return new Set(packet.evidenceSnapshot.candidateCodes.map((item) => item.code));
}

function weightFor(status: AtmosphereEpistemicStatus, salience: AtmosphereSalience) {
  const weights = {
    formal: { low: 0.42, medium: 0.50, high: 0.58 },
    direct: { low: 0.28, medium: 0.36, high: 0.44 },
    supported: { low: 0.18, medium: 0.25, high: 0.32 },
    tentative: { low: 0.06, medium: 0.11, high: 0.16 },
  } as const;
  return weights[status][salience];
}

function sanitizeSemanticField(value: unknown) {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    energy: enumValue(raw.energy, energies, "unknown"),
    clarity: enumValue(raw.clarity, clarities, "unknown"),
    pressure: enumValue(raw.pressure, pressures, "unknown"),
    motionGesture: enumValue(raw.motionGesture, motionGestures, "still"),
    spatialTendency: enumValue(raw.spatialTendency, spatialTendencies, "hold"),
  };
}

function diagnostics(input: AtmosphereDiagnosticsInput, warnings: string[], degraded = false) {
  return {
    requestId: text(input.requestId, 120) || "atmosphere-request-unknown",
    model: text(input.model, 256) || undefined,
    latencyMs: numberInRange(input.latencyMs, 0, 300_000, 0),
    toolCalls: numberInRange(input.toolCalls, 0, 12, 0),
    degraded: degraded || input.degraded === true,
    validationWarnings: [...new Set([...(input.validationWarnings ?? []), ...warnings])].slice(0, 24),
  };
}

export function createAtmosphereAbstainEvent(
  packet: AtmosphereObservationPacket,
  uncertaintyCode: AtmosphereUncertaintyCode,
  input: AtmosphereDiagnosticsInput,
): AtmosphereEvent {
  return {
    schemaVersion: 1,
    eventId: packet.eventId,
    conversationId: packet.conversationId,
    turnId: packet.turnId,
    turnNumber: packet.turnNumber,
    mode: packet.mode,
    createdAt: new Date().toISOString(),
    decision: "abstain",
    changeRelation: "unclear",
    signals: [],
    withdrawSignalIds: [],
    semanticField: {
      energy: "unknown",
      clarity: "unknown",
      pressure: "unknown",
      motionGesture: "still",
      spatialTendency: "hold",
    },
    uncertaintyCode,
    closureNodes: [],
    diagnostics: diagnostics(input, [], input.degraded === true),
  };
}

export function normalizeAtmosphereEvent(
  packet: AtmosphereObservationPacket,
  value: unknown,
  codebook: AtmosphereCodebook,
  lookupAllowedCodes: ReadonlySet<string>,
  input: AtmosphereDiagnosticsInput,
): AtmosphereEvent {
  const raw = value && typeof value === "object" ? value as RawAtmosphereEvent : {};
  const warnings: string[] = [];
  if (isAtmosphereControlTurn(packet.currentUserTurn?.content)) {
    return createAtmosphereAbstainEvent(packet, "control_turn", input);
  }
  let decision = enumValue(raw.decision, atmosphereDecisions, "abstain");
  let changeRelation = enumValue(raw.changeRelation, atmosphereChangeRelations, "unclear");
  const formal = formalCodes(packet);
  const candidates = candidateCodes(packet);
  const allowedCodes = new Set([...formal, ...candidates, ...lookupAllowedCodes]);
  const seenCodes = new Set<string>();
  let signals = (Array.isArray(raw.signals) ? raw.signals : []).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const candidate = item as RawAtmosphereSignal;
    const code = text(candidate.code, 40);
    const manual = codebook.get(code);
    if (!manual || !allowedCodes.has(code) || seenCodes.has(code)) {
      warnings.push(manual ? `code_not_allowed:${code}` : `invalid_code:${code || "empty"}`);
      return [];
    }
    const evidence = verifyAtmosphereEvidence(packet, candidate.evidence);
    if (!evidence.length) {
      warnings.push(`unverifiable_evidence:${code}`);
      return [];
    }
    const epistemicStatus = enumValue(candidate.epistemicStatus, atmosphereEpistemicStatuses, "tentative");
    if (epistemicStatus === "formal" && !formal.has(code)) {
      warnings.push(`formal_status_not_supported:${code}`);
      return [];
    }
    if (epistemicStatus === "direct" && !evidence.some((entry) => entry.current)) {
      warnings.push(`direct_status_not_current:${code}`);
      return [];
    }
    if (epistemicStatus === "supported" && !formal.has(code) && !candidates.has(code) && !lookupAllowedCodes.has(code)) {
      warnings.push(`supported_status_not_supported:${code}`);
      return [];
    }
    const salience = enumValue(candidate.salience, atmosphereSaliences, "low");
    seenCodes.add(code);
    const cleanEvidence = evidence.map(({ turnId, quote }) => ({ turnId, quote }));
    return [{
      id: stableId("atmosphere-signal", `${packet.eventId}:${code}:${cleanEvidence.map((entry) => `${entry.turnId}:${entry.quote}`).join("|")}`),
      code,
      label: manual.label,
      layer: manual.layer,
      hex: manual.hex,
      metaphor: manual.metaphor,
      evidence: cleanEvidence,
      epistemicStatus,
      salience,
      normalizedWeight: weightFor(epistemicStatus, salience),
    }];
  }).slice(0, 3);
  const knownHistorySignalIds = new Set(packet.recentAtmosphereEvents.flatMap((event) => event.signals.map((signal) => signal.id)));
  let withdrawSignalIds = stringList(raw.withdrawSignalIds, 6, 120)
    .filter((id) => knownHistorySignalIds.has(id));
  if (decision === "repair" && !hasCorrectionEvidence(packet)) {
    warnings.push("repair_without_correction_evidence");
    decision = "abstain";
    changeRelation = "unclear";
    withdrawSignalIds = [];
    signals = [];
  }
  if (decision === "hold" || decision === "abstain") {
    signals = [];
    withdrawSignalIds = [];
  }
  if (decision === "change" && !signals.length) {
    warnings.push("change_without_valid_signal");
    decision = "abstain";
    changeRelation = "unclear";
  }
  if (decision === "repair" && !withdrawSignalIds.length && !signals.length) {
    warnings.push("repair_without_effect");
    decision = "abstain";
    changeRelation = "unclear";
  }
  const semanticField = decision === "abstain" || decision === "hold"
    ? { energy: "unknown" as const, clarity: "unknown" as const, pressure: "unknown" as const, motionGesture: "still" as const, spatialTendency: "hold" as const }
    : sanitizeSemanticField(raw.semanticField);
  const uncertaintyCode = decision === "abstain"
    ? enumValue(raw.uncertaintyCode, atmosphereUncertaintyCodes, "insufficient_evidence")
    : enumValue(raw.uncertaintyCode, atmosphereUncertaintyCodes, "none");
  const closureNodes = packet.mode === "closure"
    ? (Array.isArray(raw.closureNodes) ? raw.closureNodes : []).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const node = item as Record<string, unknown>;
        const code = text(node.code, 40);
        const signal = signals.find((entry) => entry.code === code);
        const nodeEvidence = verifyAtmosphereEvidence(packet, node.evidence)
          .map(({ turnId, quote }) => ({ turnId, quote }));
        if (!signal || !nodeEvidence.length) {
          warnings.push(`invalid_closure_node:${code || "empty"}`);
          return [];
        }
        return [{
          kind: enumValue(node.kind, closureKinds, "uncertainty"),
          signalId: signal.id,
          evidence: nodeEvidence,
        }];
      }).slice(0, 3)
    : [];
  return {
    schemaVersion: 1,
    eventId: packet.eventId,
    conversationId: packet.conversationId,
    turnId: packet.turnId,
    turnNumber: packet.turnNumber,
    mode: packet.mode,
    createdAt: new Date().toISOString(),
    decision,
    changeRelation,
    signals,
    withdrawSignalIds,
    semanticField,
    uncertaintyCode,
    closureNodes,
    diagnostics: diagnostics(input, warnings, input.degraded === true),
  };
}

export const atmosphereLookupTool = {
  type: "function",
  function: {
    name: "lookup_atmosphere_codebook",
    description: "根据真实用户证据查询可用于氛围观察的固定情绪编码。只读，不写画布或工作表。",
    parameters: {
      type: "object",
      properties: {
        evidenceQuotes: {
          type: "array",
          minItems: 1,
          maxItems: 3,
          items: { type: "string", maxLength: 160 },
        },
        layers: {
          type: "array",
          maxItems: 6,
          items: { type: "string", enum: [...atmosphereLayerIds] },
        },
        limit: { type: "integer", minimum: 1, maximum: 8 },
      },
      required: ["evidenceQuotes", "layers", "limit"],
    },
  },
} as const;

export const atmosphereEmitTool = {
  type: "function",
  function: {
    name: "emit_atmosphere_event",
    description: "提交本次独立氛围观察。不会修改消息、画布、工作表、咨询师或督察状态。",
    parameters: {
      type: "object",
      properties: {
        decision: { type: "string", enum: [...atmosphereDecisions] },
        changeRelation: { type: "string", enum: [...atmosphereChangeRelations] },
        signals: {
          type: "array",
          maxItems: 3,
          items: {
            type: "object",
            properties: {
              code: { type: "string", maxLength: 40 },
              evidence: {
                type: "array",
                minItems: 1,
                maxItems: 3,
                items: {
                  type: "object",
                  properties: {
                    turnId: { type: "string", maxLength: 120 },
                    quote: { type: "string", maxLength: 160 },
                  },
                  required: ["turnId", "quote"],
                },
              },
              epistemicStatus: { type: "string", enum: [...atmosphereEpistemicStatuses] },
              salience: { type: "string", enum: [...atmosphereSaliences] },
            },
            required: ["code", "evidence", "epistemicStatus", "salience"],
          },
        },
        withdrawSignalIds: {
          type: "array",
          maxItems: 6,
          items: { type: "string", maxLength: 120 },
        },
        semanticField: {
          type: "object",
          properties: {
            energy: { type: "string", enum: [...energies] },
            clarity: { type: "string", enum: [...clarities] },
            pressure: { type: "string", enum: [...pressures] },
            motionGesture: { type: "string", enum: [...motionGestures] },
            spatialTendency: { type: "string", enum: [...spatialTendencies] },
          },
          required: ["energy", "clarity", "pressure", "motionGesture", "spatialTendency"],
        },
        uncertaintyCode: { type: "string", enum: [...atmosphereUncertaintyCodes] },
        closureNodes: {
          type: "array",
          maxItems: 3,
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: [...closureKinds] },
              code: { type: "string", maxLength: 40 },
              evidence: {
                type: "array",
                minItems: 1,
                maxItems: 3,
                items: {
                  type: "object",
                  properties: {
                    turnId: { type: "string", maxLength: 120 },
                    quote: { type: "string", maxLength: 160 },
                  },
                  required: ["turnId", "quote"],
                },
              },
            },
            required: ["kind", "code", "evidence"],
          },
        },
      },
      required: [
        "decision",
        "changeRelation",
        "signals",
        "withdrawSignalIds",
        "semanticField",
        "uncertaintyCode",
        "closureNodes",
      ],
    },
  },
} as const;

export const atmosphereTools = [atmosphereLookupTool, atmosphereEmitTool] as const;
