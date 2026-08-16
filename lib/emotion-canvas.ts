import emotionOntology from "@/app/emotion-ontology.json";

export const layerIds = ["1", "2", "3", "4", "5", "6"] as const;
export type LayerId = (typeof layerIds)[number];

export type ColorEntry = {
  code: string;
  label: string;
  layer: string;
  groupCode: string;
  parentCode: string | null;
  coreMeaning: string;
  boundary: string;
  definition: string;
  hex: string;
  metaphor: string;
  source: string;
  references: string[];
};

export type TheoryCandidate = ColorEntry & {
  retrievalScore: number;
};

export type LayerTheoryRule = {
  label: string;
  question: string;
  inclusion: string;
  exclusion: string;
  selectionRule: string;
  references: string[];
};

export type CanvasItem = {
  code: string;
  evidence?: string;
  source?: "ai" | "user";
};

export type EmotionCanvas = Record<LayerId, CanvasItem[]>;

export type CanvasChange = {
  layer: LayerId;
  codes: string[];
  mode: "add" | "replace";
  evidence?: string;
};

export type UserPreferences = {
  tone: "温和" | "直接" | "平衡";
  focus: "倾听" | "梳理" | "行动";
  customInstruction: string;
  remember: boolean;
};

export const conversationStageIds = [
  "context",
  "experience",
  "meaning",
  "needs",
  "action",
  "closure",
] as const;

export type ConversationStage = (typeof conversationStageIds)[number];
export type ClosureReadiness = "exploring" | "nearly_ready" | "ready";
export type DialogueMove =
  | "reflect"
  | "deepen"
  | "hypothesize"
  | "connect"
  | "pivot"
  | "organize"
  | "clarify"
  | "accompany";

export type DialogueProposition = {
  id: string;
  text: string;
  move: DialogueMove;
  status: "pending" | "confirmed" | "rejected" | "corrected";
};

export type ConversationState = {
  stage: ConversationStage;
  focus: string;
  missing: string;
  closureReadiness: ClosureReadiness;
  assessedLayers: LayerId[];
  unresolvedLayers: LayerId[];
  updateHistory: number[];
  converged: boolean;
  engagement: "open" | "low_bandwidth" | "overloaded";
  boundaryScope: "none" | "probe" | "topic" | "session";
  declinedFocus: string;
  userAgency: "leading" | "shared" | "delegated";
  lastMove: DialogueMove;
  consecutiveQuestions: number;
  formulationStatus: "forming" | "testable" | "confirmed";
  centralPattern: string;
  awaitingResponse: boolean;
  alreadyAnswered: boolean;
  lastQuestionFocus: string;
  resolvedFocus: string;
  pendingHypothesis: string;
  awaitingConfirmation: boolean;
  lastAssistantProposition: DialogueProposition | null;
  resolvedPropositionIds: string[];
  forbiddenRestatements: string[];
};

export const conversationStageLabels: Record<ConversationStage, string> = {
  context: "事情",
  experience: "感受",
  meaning: "意义",
  needs: "需要",
  action: "行动",
  closure: "收束",
};

export function createConversationState(): ConversationState {
  return {
    stage: "context",
    focus: "先弄清正在发生的具体事情",
    missing: "事件、人物和触发点",
    closureReadiness: "exploring",
    assessedLayers: [],
    unresolvedLayers: [],
    updateHistory: [],
    converged: false,
    engagement: "open",
    boundaryScope: "none",
    declinedFocus: "",
    userAgency: "shared",
    lastMove: "reflect",
    consecutiveQuestions: 0,
    formulationStatus: "forming",
    centralPattern: "",
    awaitingResponse: false,
    alreadyAnswered: false,
    lastQuestionFocus: "",
    resolvedFocus: "",
    pendingHypothesis: "",
    awaitingConfirmation: false,
    lastAssistantProposition: null,
    resolvedPropositionIds: [],
    forbiddenRestatements: [],
  };
}

export function sanitizeConversationState(
  value: unknown,
  fallback: ConversationState = createConversationState(),
): ConversationState {
  const raw = value && typeof value === "object" ? value as Partial<ConversationState> : {};
  return {
    stage: conversationStageIds.includes(raw.stage as ConversationStage)
      ? raw.stage as ConversationStage
      : fallback.stage,
    focus: typeof raw.focus === "string" && raw.focus.trim()
      ? raw.focus.trim().slice(0, 160)
      : fallback.focus,
    missing: typeof raw.missing === "string"
      ? raw.missing.trim().slice(0, 160)
      : fallback.missing,
    closureReadiness:
      raw.closureReadiness === "ready" || raw.closureReadiness === "nearly_ready"
        ? raw.closureReadiness
        : "exploring",
    assessedLayers: Array.isArray(raw.assessedLayers)
      ? [...new Set(raw.assessedLayers.filter((layer): layer is LayerId => layerIds.includes(layer as LayerId)))]
      : fallback.assessedLayers,
    unresolvedLayers: Array.isArray(raw.unresolvedLayers)
      ? [...new Set(raw.unresolvedLayers.filter((layer): layer is LayerId => layerIds.includes(layer as LayerId)))]
      : fallback.unresolvedLayers,
    updateHistory: Array.isArray(raw.updateHistory)
      ? raw.updateHistory
          .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
          .map((value) => Math.max(0, Math.min(99, Math.floor(value))))
          .slice(-4)
      : fallback.updateHistory,
    converged: raw.converged === true,
    engagement: raw.engagement === "low_bandwidth" || raw.engagement === "overloaded"
      ? raw.engagement
      : raw.engagement === "open" ? "open" : fallback.engagement,
    boundaryScope:
      raw.boundaryScope === "probe" || raw.boundaryScope === "topic" || raw.boundaryScope === "session"
        ? raw.boundaryScope
        : raw.boundaryScope === "none" ? "none" : fallback.boundaryScope,
    declinedFocus: typeof raw.declinedFocus === "string"
      ? raw.declinedFocus.trim().slice(0, 160)
      : fallback.declinedFocus,
    userAgency: raw.userAgency === "leading" || raw.userAgency === "delegated"
      ? raw.userAgency
      : raw.userAgency === "shared" ? "shared" : fallback.userAgency,
    lastMove:
      raw.lastMove === "deepen" ||
      raw.lastMove === "hypothesize" ||
      raw.lastMove === "connect" ||
      raw.lastMove === "pivot" ||
      raw.lastMove === "organize" ||
      raw.lastMove === "clarify" ||
      raw.lastMove === "accompany"
        ? raw.lastMove
        : raw.lastMove === "reflect" ? "reflect" : fallback.lastMove,
    consecutiveQuestions: typeof raw.consecutiveQuestions === "number"
      ? Math.max(0, Math.min(9, Math.floor(raw.consecutiveQuestions)))
      : fallback.consecutiveQuestions,
    formulationStatus: raw.formulationStatus === "testable" || raw.formulationStatus === "confirmed"
      ? raw.formulationStatus
      : raw.formulationStatus === "forming" ? "forming" : fallback.formulationStatus,
    centralPattern: typeof raw.centralPattern === "string"
      ? raw.centralPattern.trim().slice(0, 240)
      : fallback.centralPattern,
    awaitingResponse: raw.awaitingResponse === true,
    alreadyAnswered: raw.alreadyAnswered === true,
    lastQuestionFocus: typeof raw.lastQuestionFocus === "string"
      ? raw.lastQuestionFocus.trim().slice(0, 180)
      : fallback.lastQuestionFocus,
    resolvedFocus: typeof raw.resolvedFocus === "string"
      ? raw.resolvedFocus.trim().slice(0, 180)
      : fallback.resolvedFocus,
    pendingHypothesis: typeof raw.pendingHypothesis === "string"
      ? raw.pendingHypothesis.trim().slice(0, 240)
      : fallback.pendingHypothesis,
    awaitingConfirmation: raw.awaitingConfirmation === true,
    lastAssistantProposition: raw.lastAssistantProposition && typeof raw.lastAssistantProposition === "object"
      ? (() => {
          const proposition = raw.lastAssistantProposition as Partial<DialogueProposition>;
          const move = proposition.move;
          const validMove = move === "reflect" || move === "deepen" || move === "hypothesize" ||
            move === "connect" || move === "pivot" || move === "organize" || move === "clarify" ||
            move === "accompany";
          const status = proposition.status === "confirmed" || proposition.status === "rejected" ||
            proposition.status === "corrected" ? proposition.status : "pending";
          const id = typeof proposition.id === "string" ? proposition.id.trim().slice(0, 80) : "";
          const text = typeof proposition.text === "string" ? proposition.text.trim().replace(/\s+/g, " ").slice(0, 240) : "";
          return id && text && validMove ? { id, text, move, status } : null;
        })()
      : fallback.lastAssistantProposition,
    resolvedPropositionIds: Array.isArray(raw.resolvedPropositionIds)
      ? raw.resolvedPropositionIds
          .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
          .map((item) => item.trim().slice(0, 80))
          .slice(-16)
      : fallback.resolvedPropositionIds,
    forbiddenRestatements: Array.isArray(raw.forbiddenRestatements)
      ? raw.forbiddenRestatements
          .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
          .map((item) => item.trim().replace(/\s+/g, " ").slice(0, 240))
          .slice(-8)
      : fallback.forbiddenRestatements,
  };
}

export const layerLabels: Record<LayerId, string> = {
  "1": "整体状态",
  "2": "身体与行为信号",
  "3": "情绪概念",
  "4": "情境意义",
  "5": "此刻需要",
  "6": "回应行动",
};

export const layerShortLabels: Record<LayerId, string> = {
  "1": "状态",
  "2": "信号",
  "3": "情绪",
  "4": "意义",
  "5": "需要",
  "6": "行动",
};

export const ontologyVersion = emotionOntology.version;
export const ontologyPrinciples = emotionOntology.principles;
export const theoryReferences = emotionOntology.references as Record<string, string>;
export const layerTheoryRules = emotionOntology.layerRules as Record<LayerId, LayerTheoryRule>;
export const entries = emotionOntology.entries as ColorEntry[];
export const entryByCode = new Map(entries.map((entry) => [entry.code, entry]));

export function createEmptyCanvas(): EmotionCanvas {
  return { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] };
}

export function layerOfCode(code: string): LayerId | null {
  const layer = code.split(".")[0];
  return layerIds.includes(layer as LayerId) ? (layer as LayerId) : null;
}

export function sanitizeCanvas(value: unknown): EmotionCanvas {
  const next = createEmptyCanvas();
  if (!value || typeof value !== "object") return next;

  for (const layer of layerIds) {
    const rawItems = (value as Partial<Record<LayerId, unknown>>)[layer];
    if (!Array.isArray(rawItems)) continue;
    const seen = new Set<string>();
    for (const rawItem of rawItems) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const item = rawItem as Partial<CanvasItem>;
      if (
        typeof item.code !== "string" ||
        layerOfCode(item.code) !== layer ||
        !entryByCode.has(item.code) ||
        seen.has(item.code)
      ) {
        continue;
      }
      seen.add(item.code);
      next[layer].push({
        code: item.code,
        evidence: typeof item.evidence === "string" ? item.evidence.slice(0, 160) : undefined,
        source: item.source === "user" ? "user" : "ai",
      });
    }
  }
  return next;
}

export function applyCanvasChanges(
  canvas: EmotionCanvas,
  changes: CanvasChange[],
  source: CanvasItem["source"] = "ai",
): EmotionCanvas {
  const next = sanitizeCanvas(canvas);

  for (const change of changes) {
    if (!layerIds.includes(change.layer)) continue;
    const validCodes = [...new Set(change.codes)].filter(
      (code) => layerOfCode(code) === change.layer && entryByCode.has(code),
    );
    const incoming = validCodes.map((code) => ({
      code,
      evidence: change.evidence?.slice(0, 160),
      source,
    }));

    if (change.mode === "replace") {
      next[change.layer] = incoming;
      continue;
    }

    const existing = new Map(next[change.layer].map((item) => [item.code, item]));
    for (const item of incoming) existing.set(item.code, item);
    next[change.layer] = [...existing.values()];
  }
  return next;
}

function normalizeSearchText(value: string) {
  return value.toLocaleLowerCase("zh-CN").replace(/[\s，。！？、；：,.!?;:\/\-_（）()]/g, "");
}

function bigrams(value: string) {
  if (value.length < 2) return value ? [value] : [];
  return Array.from({ length: value.length - 1 }, (_, index) => value.slice(index, index + 2));
}

export function searchTheoryCodebook(
  layer: LayerId,
  queries: string[],
  limit = 8,
): TheoryCandidate[] {
  const normalizedQueries = queries.map(normalizeSearchText).filter(Boolean);
  const combinedQuery = normalizedQueries.join("");
  const queryCharacters = new Set([...combinedQuery]);
  const queryBigrams = new Set(normalizedQueries.flatMap(bigrams));

  return entries
    .filter((entry) => layerOfCode(entry.code) === layer && !entry.code.endsWith(".99"))
    .map((entry) => {
      const variants = entry.label.split("/").map(normalizeSearchText).filter(Boolean);
      const haystack = normalizeSearchText(
        `${entry.label}${entry.coreMeaning}${entry.boundary}${entry.definition}${entry.metaphor}`,
      );
      const haystackBigrams = new Set(bigrams(haystack));
      let score = variants.some((variant) => normalizedQueries.some((query) => query === variant)) ? 140 : 0;
      score += variants.some((variant) => normalizedQueries.some((query) => query.includes(variant))) ? 90 : 0;
      for (const query of normalizedQueries) {
        if (query.length >= 2 && haystack.includes(query)) score += 45;
      }
      const sharedCharacters = [...new Set([...haystack])]
        .filter((character) => queryCharacters.has(character)).length;
      score += sharedCharacters * 2;
      const sharedBigrams = [...queryBigrams].filter((gram) => haystackBigrams.has(gram)).length;
      score += sharedBigrams * 8;
      if (entry.parentCode && score > 0) score += 2;
      return { ...entry, retrievalScore: score };
    })
    .sort(
      (left, right) =>
        right.retrievalScore - left.retrievalScore || left.code.localeCompare(right.code),
    )
    .slice(0, Math.max(1, Math.min(limit, 16)))
    .map((entry) => ({ ...entry }));
}

export function searchCodebook(layer: LayerId, query: string, limit = 10) {
  return searchTheoryCodebook(layer, [query], limit);
}
