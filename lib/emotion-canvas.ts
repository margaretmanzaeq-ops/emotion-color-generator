import {
  emotionTheoryEntryByCode,
  emotionTheoryManual,
  type TheoryEntry,
  type TheoryLayerRule,
} from "@/lib/emotion-theory";
import { createSafetyState, sanitizeSafetyState, type SafetyState } from "@/lib/safety-state";
import {
  createRelationalProcessState,
  sanitizeRelationalProcessState,
  type RelationalProcessState,
} from "@/lib/relationship-process";
import type { TurnMaterialRoute } from "@/lib/material-routing";
import type { ConsultantStyleSnapshot } from "@/lib/consultant-style";

export const layerIds = ["1", "2", "3", "4", "5", "6"] as const;
export type LayerId = (typeof layerIds)[number];

export type ColorEntry = TheoryEntry;

export type TheoryCandidate = ColorEntry & {
  retrievalScore: number;
};

export type LayerTheoryRule = TheoryLayerRule;

export const canvasItemRelations = ["enacted", "opposed", "considered", "inhibited"] as const;
export type CanvasItemRelation = (typeof canvasItemRelations)[number];

export const canvasItemStatuses = [
  "proposed",
  "user_confirmed",
  "user_corrected",
  "user_rejected",
] as const;
export type CanvasItemStatus = (typeof canvasItemStatuses)[number];

export type CanvasItemConfidence = "high" | "medium" | "unassessed";

export type CanvasItem = {
  id: string;
  code: string;
  evidence?: string;
  source?: "ai" | "user";
  relation: CanvasItemRelation;
  evidenceQuotes: string[];
  confidence: CanvasItemConfidence;
  rationale: string;
  status: CanvasItemStatus;
  sourceTurnIds: string[];
  userNote?: string;
  updatedAt?: string;
};

export type EmotionCanvas = Record<LayerId, CanvasItem[]>;

export type CanvasChange = {
  layer: LayerId;
  codes: string[];
  mode: "add" | "replace";
  evidence?: string;
  relation?: CanvasItemRelation;
  evidenceQuotes?: string[];
  confidence?: CanvasItemConfidence;
  rationale?: string;
  status?: CanvasItemStatus;
  sourceTurnIds?: string[];
};

export type UserPreferences = {
  focus: "倾听" | "梳理" | "行动";
  customInstruction: string;
  style: ConsultantStyleSnapshot;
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
  | "advance"
  | "suggest"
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

export type SemanticTurnRelation =
  | "new_topic"
  | "elaboration"
  | "answer"
  | "agreement"
  | "correction"
  | "handoff";

export type SemanticThreadState = {
  topic: string;
  anchor: string;
  respondsTo: string;
  relation: SemanticTurnRelation;
  openLoop: string;
  continuationGoal: string;
  lastAssistantContribution: string;
};

export type AgendaThreadStatus = "active" | "checkpoint" | "dormant" | "completed";
export type AgendaProgress =
  | "new_evidence"
  | "resolved_point"
  | "new_connection"
  | "decision"
  | "none";

export type TopicEntryStatus =
  | "candidate"
  | "active"
  | "parked"
  | "resolved"
  | "declined"
  | "superseded";

export type TopicEntryPriority = "high" | "medium" | "low";
export type TopicEntryDecision = "stay" | "switch" | "park" | "resolve" | "close";

export type TopicEntry = {
  id: string;
  label: string;
  evidence: string;
  sourceTurnId: string;
  relatedLayers: LayerId[];
  status: TopicEntryStatus;
  priority: TopicEntryPriority;
  priorityReason: string;
  explorationGoal: string;
  completionSignals: string[];
  turnCount: number;
  lowGainTurns: number;
};

export type AgendaThread = {
  id: string;
  topic: string;
  status: AgendaThreadStatus;
  anchor: string;
  openLoops: string[];
  resolvedPoints: string[];
  adjacentDirections: string[];
  turnCount: number;
};

export type ConversationAgenda = {
  conversationGoal: "listen" | "understand" | "act";
  activeThreadId: string;
  threads: AgendaThread[];
  initiative: "assistant" | "shared" | "user";
  lastProgress: AgendaProgress;
  stagnationCount: number;
  lastUpdatedTurnId: string;
  entries: TopicEntry[];
  activeEntryId: string;
  lastDecision: TopicEntryDecision;
  decisionReason: string;
};

export type LayerExplorationStatus =
  | "unvisited"
  | "relevant"
  | "adequate"
  | "saturated"
  | "declined";

export type LayerExploration = {
  status: LayerExplorationStatus;
  evidenceCount: number;
  consecutiveTurns: number;
  lowGainTurns: number;
};

export type ConversationState = {
  schemaVersion: 2;
  stage: ConversationStage;
  focus: string;
  missing: string;
  closureReadiness: ClosureReadiness;
  assessedLayers: LayerId[];
  unresolvedLayers: LayerId[];
  updateHistory: number[];
  converged: boolean;
  topicClosure: "open" | "ready" | "closed";
  layerExploration: Record<LayerId, LayerExploration>;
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
  activeHardConstraints: string[];
  supervisionQuestionPolicy: "autonomous" | "optional" | "no_question";
  semanticThread: SemanticThreadState;
  agenda: ConversationAgenda;
  safety: SafetyState;
  relationship: RelationalProcessState;
  materialRoute: TurnMaterialRoute | null;
};

export const conversationStageLabels: Record<ConversationStage, string> = {
  context: "事情",
  experience: "感受",
  meaning: "意义",
  needs: "需要",
  action: "行动",
  closure: "收束",
};

export function createSemanticThreadState(): SemanticThreadState {
  return {
    topic: "",
    anchor: "",
    respondsTo: "",
    relation: "new_topic",
    openLoop: "",
    continuationGoal: "",
    lastAssistantContribution: "",
  };
}

export function createConversationAgenda(): ConversationAgenda {
  return {
    conversationGoal: "understand",
    activeThreadId: "",
    threads: [],
    initiative: "assistant",
    lastProgress: "none",
    stagnationCount: 0,
    lastUpdatedTurnId: "",
    entries: [],
    activeEntryId: "",
    lastDecision: "stay",
    decisionReason: "",
  };
}

export function createLayerExploration(): Record<LayerId, LayerExploration> {
  return Object.fromEntries(layerIds.map((layer) => [
    layer,
    { status: "unvisited", evidenceCount: 0, consecutiveTurns: 0, lowGainTurns: 0 },
  ])) as Record<LayerId, LayerExploration>;
}

function sanitizeAgendaStrings(value: unknown, limit: number, itemLimit = 8) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
        .map((item) => item.trim().replace(/\s+/g, " ").slice(0, limit))
        .slice(-itemLimit)
    : [];
}

export function sanitizeConversationAgenda(
  value: unknown,
  fallback: ConversationAgenda = createConversationAgenda(),
): ConversationAgenda {
  const raw = value && typeof value === "object" ? value as Partial<ConversationAgenda> : {};
  const threads = Array.isArray(raw.threads)
    ? raw.threads.flatMap((value, index) => {
        if (!value || typeof value !== "object") return [];
        const thread = value as Partial<AgendaThread>;
        const topic = typeof thread.topic === "string"
          ? thread.topic.trim().replace(/\s+/g, " ").slice(0, 180)
          : "";
        if (!topic) return [];
        const status = thread.status === "checkpoint" || thread.status === "dormant" ||
          thread.status === "completed" ? thread.status : "active";
        return [{
          id: typeof thread.id === "string" && thread.id.trim()
            ? thread.id.trim().slice(0, 80)
            : `thread-${index + 1}`,
          topic,
          status,
          anchor: typeof thread.anchor === "string"
            ? thread.anchor.trim().replace(/\s+/g, " ").slice(0, 240)
            : "",
          openLoops: sanitizeAgendaStrings(thread.openLoops, 200),
          resolvedPoints: sanitizeAgendaStrings(thread.resolvedPoints, 240, 12),
          adjacentDirections: sanitizeAgendaStrings(thread.adjacentDirections, 240),
          turnCount: typeof thread.turnCount === "number"
            ? Math.max(0, Math.min(999, Math.floor(thread.turnCount)))
            : 0,
        } satisfies AgendaThread];
      }).slice(-8)
    : fallback.threads;
  const activeThreadId = typeof raw.activeThreadId === "string" &&
    threads.some((thread) => thread.id === raw.activeThreadId)
    ? raw.activeThreadId
    : threads.find((thread) => thread.status === "active")?.id || threads.at(-1)?.id || "";
  const entries = Array.isArray(raw.entries)
    ? raw.entries.flatMap((value, index) => {
        if (!value || typeof value !== "object") return [];
        const entry = value as Partial<TopicEntry>;
        const label = typeof entry.label === "string"
          ? entry.label.trim().replace(/\s+/g, " ").slice(0, 180)
          : "";
        if (!label) return [];
        const status: TopicEntryStatus = entry.status === "active" || entry.status === "parked" ||
          entry.status === "resolved" || entry.status === "declined" || entry.status === "superseded"
          ? entry.status
          : "candidate";
        const priority: TopicEntryPriority = entry.priority === "high" || entry.priority === "low"
          ? entry.priority
          : "medium";
        return [{
          id: typeof entry.id === "string" && entry.id.trim()
            ? entry.id.trim().slice(0, 80)
            : `entry-${index + 1}`,
          label,
          evidence: typeof entry.evidence === "string"
            ? entry.evidence.trim().replace(/\s+/g, " ").slice(0, 240)
            : "",
          sourceTurnId: typeof entry.sourceTurnId === "string"
            ? entry.sourceTurnId.trim().slice(0, 120)
            : "",
          relatedLayers: Array.isArray(entry.relatedLayers)
            ? [...new Set(entry.relatedLayers.filter((layer): layer is LayerId => layerIds.includes(layer as LayerId)))]
            : [],
          status,
          priority,
          priorityReason: typeof entry.priorityReason === "string"
            ? entry.priorityReason.trim().replace(/\s+/g, " ").slice(0, 220)
            : "",
          explorationGoal: typeof entry.explorationGoal === "string"
            ? entry.explorationGoal.trim().replace(/\s+/g, " ").slice(0, 220)
            : "",
          completionSignals: sanitizeAgendaStrings(entry.completionSignals, 180, 6),
          turnCount: typeof entry.turnCount === "number"
            ? Math.max(0, Math.min(99, Math.floor(entry.turnCount)))
            : 0,
          lowGainTurns: typeof entry.lowGainTurns === "number"
            ? Math.max(0, Math.min(9, Math.floor(entry.lowGainTurns)))
            : 0,
        } satisfies TopicEntry];
      }).slice(-12)
    : fallback.entries;
  const activeEntryId = typeof raw.activeEntryId === "string" &&
    entries.some((entry) => entry.id === raw.activeEntryId && entry.status === "active")
    ? raw.activeEntryId
    : entries.find((entry) => entry.status === "active")?.id || "";
  const lastDecision: TopicEntryDecision = raw.lastDecision === "switch" || raw.lastDecision === "park" ||
    raw.lastDecision === "resolve" || raw.lastDecision === "close"
    ? raw.lastDecision
    : "stay";
  return {
    conversationGoal: raw.conversationGoal === "listen" || raw.conversationGoal === "act"
      ? raw.conversationGoal
      : raw.conversationGoal === "understand" ? "understand" : fallback.conversationGoal,
    activeThreadId,
    threads,
    initiative: raw.initiative === "shared" || raw.initiative === "user"
      ? raw.initiative
      : raw.initiative === "assistant" ? "assistant" : fallback.initiative,
    lastProgress: raw.lastProgress === "new_evidence" || raw.lastProgress === "resolved_point" ||
      raw.lastProgress === "new_connection" || raw.lastProgress === "decision"
      ? raw.lastProgress
      : "none",
    stagnationCount: typeof raw.stagnationCount === "number"
      ? Math.max(0, Math.min(9, Math.floor(raw.stagnationCount)))
      : fallback.stagnationCount,
    lastUpdatedTurnId: typeof raw.lastUpdatedTurnId === "string"
      ? raw.lastUpdatedTurnId.trim().slice(0, 120)
      : fallback.lastUpdatedTurnId,
    entries,
    activeEntryId,
    lastDecision,
    decisionReason: typeof raw.decisionReason === "string"
      ? raw.decisionReason.trim().replace(/\s+/g, " ").slice(0, 240)
      : fallback.decisionReason,
  };
}

export function sanitizeSemanticThreadState(
  value: unknown,
  fallback: SemanticThreadState = createSemanticThreadState(),
): SemanticThreadState {
  const raw = value && typeof value === "object" ? value as Partial<SemanticThreadState> : {};
  const relation = raw.relation === "elaboration" || raw.relation === "answer" ||
    raw.relation === "agreement" || raw.relation === "correction" || raw.relation === "handoff"
    ? raw.relation
    : raw.relation === "new_topic" ? "new_topic" : fallback.relation;
  const text = (candidate: unknown, previous: string, limit: number) =>
    typeof candidate === "string"
      ? candidate.trim().replace(/\s+/g, " ").slice(0, limit)
      : previous;
  return {
    topic: text(raw.topic, fallback.topic, 180),
    anchor: text(raw.anchor, fallback.anchor, 240),
    respondsTo: text(raw.respondsTo, fallback.respondsTo, 240),
    relation,
    openLoop: text(raw.openLoop, fallback.openLoop, 200),
    continuationGoal: text(raw.continuationGoal, fallback.continuationGoal, 240),
    lastAssistantContribution: text(
      raw.lastAssistantContribution,
      fallback.lastAssistantContribution,
      240,
    ),
  };
}

export function createConversationState(): ConversationState {
  return {
    schemaVersion: 2,
    stage: "context",
    focus: "先弄清正在发生的具体事情",
    missing: "事件、人物和触发点",
    closureReadiness: "exploring",
    assessedLayers: [],
    unresolvedLayers: [],
    updateHistory: [],
    converged: false,
    topicClosure: "open",
    layerExploration: createLayerExploration(),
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
    activeHardConstraints: [],
    supervisionQuestionPolicy: "autonomous",
    semanticThread: createSemanticThreadState(),
    agenda: createConversationAgenda(),
    safety: createSafetyState(),
    relationship: createRelationalProcessState(),
    materialRoute: null,
  };
}

export function sanitizeConversationState(
  value: unknown,
  fallback: ConversationState = createConversationState(),
): ConversationState {
  const raw = value && typeof value === "object" ? value as Partial<ConversationState> : {};
  const layerExplorationFallback = fallback.layerExploration ?? createLayerExploration();
  const layerExplorationRaw = raw.layerExploration && typeof raw.layerExploration === "object"
    ? raw.layerExploration as Partial<Record<LayerId, Partial<LayerExploration>>>
    : {};
  const layerExploration = Object.fromEntries(layerIds.map((layer) => {
    const item = layerExplorationRaw[layer] ?? {};
    const previous = layerExplorationFallback[layer];
    const status: LayerExplorationStatus = item.status === "relevant" || item.status === "adequate" ||
      item.status === "saturated" || item.status === "declined"
      ? item.status
      : "unvisited";
    return [layer, {
      status,
      evidenceCount: typeof item.evidenceCount === "number"
        ? Math.max(0, Math.min(99, Math.floor(item.evidenceCount)))
        : previous.evidenceCount,
      consecutiveTurns: typeof item.consecutiveTurns === "number"
        ? Math.max(0, Math.min(20, Math.floor(item.consecutiveTurns)))
        : previous.consecutiveTurns,
      lowGainTurns: typeof item.lowGainTurns === "number"
        ? Math.max(0, Math.min(9, Math.floor(item.lowGainTurns)))
        : previous.lowGainTurns,
    } satisfies LayerExploration];
  })) as Record<LayerId, LayerExploration>;
  return {
    schemaVersion: 2,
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
    topicClosure: raw.topicClosure === "ready" || raw.topicClosure === "closed"
      ? raw.topicClosure
      : "open",
    layerExploration,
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
      raw.lastMove === "advance" ||
      raw.lastMove === "suggest" ||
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
            move === "connect" || move === "advance" || move === "suggest" || move === "pivot" ||
            move === "organize" || move === "clarify" ||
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
    activeHardConstraints: Array.isArray(raw.activeHardConstraints)
      ? raw.activeHardConstraints
          .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
          .map((item) => item.trim().slice(0, 80))
          .slice(-12)
      : fallback.activeHardConstraints,
    supervisionQuestionPolicy: raw.supervisionQuestionPolicy === "optional" || raw.supervisionQuestionPolicy === "no_question"
      ? raw.supervisionQuestionPolicy
      : "autonomous",
    semanticThread: sanitizeSemanticThreadState(raw.semanticThread, fallback.semanticThread),
    agenda: sanitizeConversationAgenda(raw.agenda, fallback.agenda),
    safety: sanitizeSafetyState(raw.safety, fallback.safety),
    relationship: sanitizeRelationalProcessState(raw.relationship, fallback.relationship),
    materialRoute: raw.materialRoute && typeof raw.materialRoute === "object"
      ? sanitizeMaterialRoute(raw.materialRoute, fallback.materialRoute)
      : fallback.materialRoute,
  };
}

function sanitizeMaterialRoute(value: unknown, fallback: TurnMaterialRoute | null): TurnMaterialRoute | null {
  const raw = value && typeof value === "object" ? value as Partial<TurnMaterialRoute> : {};
  const kinds = new Set(["emotion", "relationship", "practical", "product_meta", "system_error", "safety"]);
  const primary = typeof raw.primary === "string" && kinds.has(raw.primary) ? raw.primary as TurnMaterialRoute["primary"] : null;
  if (!primary) return fallback;
  return {
    primary,
    secondary: Array.isArray(raw.secondary)
      ? raw.secondary.filter((item): item is TurnMaterialRoute["primary"] => typeof item === "string" && kinds.has(item)).slice(0, 3)
      : [],
    codingEligible: Boolean(raw.codingEligible),
    evidence: Array.isArray(raw.evidence)
      ? raw.evidence.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).slice(0, 4)
      : [],
    reason: typeof raw.reason === "string" ? raw.reason.slice(0, 240) : "",
    deterministic: Boolean(raw.deterministic),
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

export const ontologyVersion = emotionTheoryManual.version;
export const ontologyPrinciples = emotionTheoryManual.principles;
export const theoryReferences = emotionTheoryManual.references;
export const layerTheoryRules = emotionTheoryManual.layerRules as Record<LayerId, LayerTheoryRule>;
export const entries = emotionTheoryManual.entries as ColorEntry[];
export const entryByCode = emotionTheoryEntryByCode;

export function createEmptyCanvas(): EmotionCanvas {
  return { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] };
}

function compactCanvasText(value: unknown, limit: number) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function canvasStringList(value: unknown, limit: number, itemLimit: number) {
  return Array.isArray(value)
    ? [...new Set(value
        .map((item) => compactCanvasText(item, limit))
        .filter(Boolean))]
        .slice(0, itemLimit)
    : [];
}

function legacyCanvasEvidence(evidence: string) {
  const withoutPrefix = evidence.replace(/^(?:待确认（理论匹配）|理论修正|理论匹配)[:：]\s*/, "");
  const [quote, ...rationale] = withoutPrefix.split("｜");
  return {
    quote: quote.trim(),
    rationale: rationale.join("｜").trim(),
  };
}

function legacyCanvasRelation(layer: LayerId, evidence: string): CanvasItemRelation {
  if (layer !== "6") return "enacted";
  if (/(?:反向证据|反向发生|实际回应).{0,80}(?:相反|而非|不是)|(?:相反|而非).{0,40}(?:该行动|此行动|编码)/.test(evidence)) {
    return "opposed";
  }
  if (/(?:考虑过|想过).{0,30}(?:没做|未行动|没有行动)/.test(evidence)) return "considered";
  if (/(?:想要|打算|准备).{0,50}(?:受阻|被阻止|没能|无法实施)/.test(evidence)) return "inhibited";
  return "enacted";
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
      const evidence = compactCanvasText(item.evidence, 480);
      const legacy = legacyCanvasEvidence(evidence);
      const relation = canvasItemRelations.includes(item.relation as CanvasItemRelation)
        ? item.relation as CanvasItemRelation
        : legacyCanvasRelation(layer, evidence);
      const source = item.source === "user" ? "user" : "ai";
      const confidence: CanvasItemConfidence = item.confidence === "high" || item.confidence === "medium"
        ? item.confidence
        : source === "user" ? "unassessed" : evidence.startsWith("待确认") ? "medium" : "high";
      const status: CanvasItemStatus = canvasItemStatuses.includes(item.status as CanvasItemStatus)
        ? item.status as CanvasItemStatus
        : source === "user" ? "user_confirmed" : "proposed";
      next[layer].push({
        id: compactCanvasText(item.id, 120) || `canvas-${item.code}`,
        code: item.code,
        evidence: evidence || undefined,
        source,
        relation,
        evidenceQuotes: canvasStringList(item.evidenceQuotes, 500, 8).length
          ? canvasStringList(item.evidenceQuotes, 500, 8)
          : legacy.quote ? [legacy.quote] : [],
        confidence,
        rationale: compactCanvasText(item.rationale, 500) || legacy.rationale,
        status,
        sourceTurnIds: canvasStringList(item.sourceTurnIds, 120, 12),
        userNote: compactCanvasText(item.userNote, 800) || undefined,
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt.slice(0, 40) : undefined,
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
      id: `canvas-${code}`,
      code,
      evidence: change.evidence?.slice(0, 480),
      source,
      relation: canvasItemRelations.includes(change.relation as CanvasItemRelation)
        ? change.relation as CanvasItemRelation
        : "enacted" as const,
      evidenceQuotes: canvasStringList(change.evidenceQuotes, 500, 8),
      confidence: change.confidence === "high" || change.confidence === "medium"
        ? change.confidence
        : "unassessed" as const,
      rationale: compactCanvasText(change.rationale, 500),
      status: canvasItemStatuses.includes(change.status as CanvasItemStatus)
        ? change.status as CanvasItemStatus
        : source === "user" ? "user_confirmed" as const : "proposed" as const,
      sourceTurnIds: canvasStringList(change.sourceTurnIds, 120, 12),
      updatedAt: new Date().toISOString(),
    }));

    if (change.mode === "replace") {
      next[change.layer] = incoming;
      continue;
    }

    const existing = new Map(next[change.layer].map((item) => [item.code, item]));
    for (const item of incoming) {
      const current = existing.get(item.code);
      if (
        source === "ai" && current &&
        (current.status === "user_confirmed" || current.status === "user_corrected")
      ) {
        continue;
      }
      existing.set(item.code, item);
    }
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
