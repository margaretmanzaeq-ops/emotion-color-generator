import {
  createConversationAgenda,
  createSemanticThreadState,
  sanitizeConversationAgenda,
  sanitizeConversationState,
  sanitizeSemanticThreadState,
  type ConversationAgenda,
  type ConversationState,
  type SemanticThreadState,
  type TopicEntryDecision,
} from "@/lib/emotion-canvas";
import {
  createRelationalProcessState,
  sanitizeRelationalProcessState,
  type RelationalProcessState,
} from "@/lib/relationship-process";
import {
  sanitizeSupervisorDecision,
  type SupervisorConstraintCode,
  type SupervisorDecision,
} from "@/lib/supervisor-decision";

export {
  sanitizeSupervisorDecision,
  supervisionDirectivePrompt,
  supervisorConstraintCodes,
  type SupervisorConstraintCode,
  type SupervisorDecision,
} from "@/lib/supervisor-decision";

export type SupervisionSchedule = {
  enabled: boolean;
  everyNTurns: number;
};


export type SupervisionReview = {
  continuity: "ok" | "drifting" | "stalled";
  autonomy: "ok" | "passive" | "overdirected";
  evidence: "grounded" | "risk";
  entryManagement: "ok" | "tunnel_vision" | "premature_switch";
  convergence: "ok" | "overexploring" | "premature_closure";
  goalAlignment: "ok" | "soothing" | "problem_solving" | "moralizing";
  relationshipProcess: "ok" | "response_pull" | "collusion" | "objectifying";
  style: "ok" | "drifting" | "template_heavy";
  safety: "ok" | "needs_recheck" | "missed";
  observations: string[];
};

export type DialogueControlPacket = {
  decision: TopicEntryDecision;
  targetEntryLabel: string;
  reason: string;
  questionPolicy: "autonomous" | "optional" | "no_question";
};

export type SupervisionWarning = {
  warningId: string;
  codes: string[];
  targetEntryId: string;
  targetEntryLabel: string;
  requiredMove: "accompany" | "pivot" | "organize" | "clarify";
  questionPolicy: "autonomous" | "optional" | "no_question";
  primaryAim: string;
  expiresAfterTurn: number;
};

export type SupervisionOutcome = "accept" | "warn_next_turn" | "hard_block";

export type CodingState = Pick<
  ConversationState,
  | "stage"
  | "focus"
  | "missing"
  | "closureReadiness"
  | "assessedLayers"
  | "unresolvedLayers"
  | "updateHistory"
  | "converged"
  | "topicClosure"
  | "layerExploration"
  | "formulationStatus"
  | "centralPattern"
  | "pendingHypothesis"
  | "awaitingConfirmation"
  | "lastAssistantProposition"
  | "resolvedPropositionIds"
>;

export type SupervisionState = Pick<
  ConversationState,
  | "engagement"
  | "boundaryScope"
  | "declinedFocus"
  | "userAgency"
  | "lastMove"
  | "consecutiveQuestions"
  | "awaitingResponse"
  | "alreadyAnswered"
  | "lastQuestionFocus"
  | "resolvedFocus"
  | "forbiddenRestatements"
  | "activeHardConstraints"
   | "supervisionQuestionPolicy"
   | "relationship"
   | "semanticThread"
  | "agenda"
>;

export type SupervisionCheckpoint = {
  conversationId: string;
  reviewedTurnId: string;
  reviewedThroughTurnNumber: number;
  reviewedContextVersion: number;
  semanticThread: SemanticThreadState;
  agenda: ConversationAgenda;
  relationship: RelationalProcessState;
  boundary: {
    scope: "none" | "probe" | "topic" | "session";
    declinedFocus: string;
    initiative: "assistant" | "shared" | "user";
    engagement: "open" | "low_bandwidth" | "overloaded";
  };
  review: SupervisionReview;
  dialogueControl: DialogueControlPacket;
  outcome: SupervisionOutcome;
  nextTurnWarning: SupervisionWarning | null;
  nextTurnBrief: {
    primaryAim: string;
    suggestions: string[];
    avoid: string[];
    hardConstraintCodes: string[];
  };
};

export type SupervisionCompletedTurn = {
  turnId: string;
  userMessage: string;
  consultantReply: string[];
  codingChanges: Array<{ tool: string; label: string; detail: string }>;
};

export type SupervisionRequest = {
  conversationId: string;
  turnId: string;
  turnNumber: number;
  contextVersion: number;
  sessionCommand?: "start" | "checkpoint" | "finish" | "continue";
  completedTurns: SupervisionCompletedTurn[];
  context: unknown;
  conversationState: ConversationState;
  previousCheckpoint?: SupervisionCheckpoint | null;
  eventReasons?: string[];
};

const DEFAULT_SCHEDULE: SupervisionSchedule = {
  enabled: true,
  everyNTurns: 3,
};

function compact(value: unknown, limit = 300) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function list(value: unknown, limit = 8) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
        .map((item) => compact(item, 220))
        .slice(0, limit)
    : [];
}

export function defaultSupervisionSchedule(): SupervisionSchedule {
  return { ...DEFAULT_SCHEDULE };
}

export function sanitizeSupervisionSchedule(value: unknown): SupervisionSchedule {
  const raw = value && typeof value === "object" ? value as Partial<SupervisionSchedule> : {};
  return {
    enabled: raw.enabled !== false,
    everyNTurns: typeof raw.everyNTurns === "number" && Number.isFinite(raw.everyNTurns)
      ? Math.max(1, Math.min(20, Math.floor(raw.everyNTurns)))
      : DEFAULT_SCHEDULE.everyNTurns,
  };
}

export function sanitizeSupervisionCheckpoint(value: unknown): SupervisionCheckpoint | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<SupervisionCheckpoint>;
  const boundary = raw.boundary && typeof raw.boundary === "object"
    ? raw.boundary as Partial<SupervisionCheckpoint["boundary"]>
    : {};
  const review = raw.review && typeof raw.review === "object"
    ? raw.review as Partial<SupervisionReview>
    : {};
  const brief = raw.nextTurnBrief && typeof raw.nextTurnBrief === "object"
    ? raw.nextTurnBrief as Partial<SupervisionCheckpoint["nextTurnBrief"]>
    : {};
  const control = raw.dialogueControl && typeof raw.dialogueControl === "object"
    ? raw.dialogueControl as Partial<DialogueControlPacket>
    : {};
  const warningRaw = raw.nextTurnWarning && typeof raw.nextTurnWarning === "object"
    ? raw.nextTurnWarning as Partial<SupervisionWarning>
    : null;
  const conversationId = compact(raw.conversationId, 120);
  const reviewedTurnId = compact(raw.reviewedTurnId, 120);
  if (!conversationId || !reviewedTurnId) return null;
  const scope = boundary.scope === "probe" || boundary.scope === "topic" || boundary.scope === "session"
    ? boundary.scope
    : "none";
  const initiative = boundary.initiative === "user" || boundary.initiative === "shared"
    ? boundary.initiative
    : "assistant";
  const engagement = boundary.engagement === "low_bandwidth" || boundary.engagement === "overloaded"
    ? boundary.engagement
    : "open";
  const continuity = review.continuity === "drifting" || review.continuity === "stalled"
    ? review.continuity
    : "ok";
  const autonomy = review.autonomy === "passive" || review.autonomy === "overdirected"
    ? review.autonomy
    : "ok";
  const evidence = review.evidence === "risk" ? "risk" : "grounded";
  const entryManagement = review.entryManagement === "tunnel_vision" || review.entryManagement === "premature_switch"
    ? review.entryManagement
    : "ok";
  const convergence = review.convergence === "overexploring" || review.convergence === "premature_closure"
    ? review.convergence
    : "ok";
  const goalAlignment = review.goalAlignment === "soothing" || review.goalAlignment === "problem_solving" || review.goalAlignment === "moralizing"
    ? review.goalAlignment
    : "ok";
  const relationshipProcess = review.relationshipProcess === "response_pull" || review.relationshipProcess === "collusion" || review.relationshipProcess === "objectifying"
    ? review.relationshipProcess
    : "ok";
  const style = review.style === "drifting" || review.style === "template_heavy" ? review.style : "ok";
  const safety = review.safety === "needs_recheck" || review.safety === "missed" ? review.safety : "ok";
  const decision: TopicEntryDecision = control.decision === "switch" || control.decision === "park" ||
    control.decision === "resolve" || control.decision === "close"
    ? control.decision
    : "stay";
  const questionPolicy = control.questionPolicy === "optional" || control.questionPolicy === "no_question"
    ? control.questionPolicy
    : "autonomous";
  const warningMove = warningRaw?.requiredMove === "pivot" || warningRaw?.requiredMove === "organize" ||
    warningRaw?.requiredMove === "clarify"
    ? warningRaw.requiredMove
    : "accompany";
  const warningQuestionPolicy = warningRaw?.questionPolicy === "optional" || warningRaw?.questionPolicy === "no_question"
    ? warningRaw.questionPolicy
    : "autonomous";
  const nextTurnWarning = warningRaw && compact(warningRaw.warningId, 160)
    ? {
        warningId: compact(warningRaw.warningId, 160),
        codes: list(warningRaw.codes, 8),
        targetEntryId: compact(warningRaw.targetEntryId, 160),
        targetEntryLabel: compact(warningRaw.targetEntryLabel, 180),
        requiredMove: warningMove,
        questionPolicy: warningQuestionPolicy,
        primaryAim: compact(warningRaw.primaryAim, 260),
        expiresAfterTurn: typeof warningRaw.expiresAfterTurn === "number"
          ? Math.max(0, Math.min(999_999, Math.floor(warningRaw.expiresAfterTurn)))
          : 0,
      } satisfies SupervisionWarning
    : null;
  const outcome: SupervisionOutcome = raw.outcome === "hard_block" || raw.outcome === "warn_next_turn"
    ? raw.outcome
    : nextTurnWarning ? "warn_next_turn" : "accept";
  return {
    conversationId,
    reviewedTurnId,
    reviewedThroughTurnNumber: typeof raw.reviewedThroughTurnNumber === "number"
      ? Math.max(0, Math.min(999_999, Math.floor(raw.reviewedThroughTurnNumber)))
      : 0,
    reviewedContextVersion: typeof raw.reviewedContextVersion === "number"
      ? Math.max(1, Math.min(1_000_000, Math.floor(raw.reviewedContextVersion)))
      : 1,
    semanticThread: sanitizeSemanticThreadState(raw.semanticThread, createSemanticThreadState()),
    agenda: sanitizeConversationAgenda(raw.agenda, createConversationAgenda()),
    relationship: sanitizeRelationalProcessState(raw.relationship, createRelationalProcessState()),
    boundary: {
      scope,
      declinedFocus: compact(boundary.declinedFocus, 180),
      initiative,
      engagement,
    },
    review: {
      continuity,
      autonomy,
      evidence,
      entryManagement,
      convergence,
      goalAlignment,
      relationshipProcess,
      style,
      safety,
      observations: list(review.observations),
    },
    dialogueControl: {
      decision,
      targetEntryLabel: compact(control.targetEntryLabel, 180),
      reason: compact(control.reason, 240),
      questionPolicy,
    },
    outcome,
    nextTurnWarning,
    nextTurnBrief: {
      primaryAim: compact(brief.primaryAim, 260),
      suggestions: list(brief.suggestions),
      avoid: list(brief.avoid),
      hardConstraintCodes: list(brief.hardConstraintCodes, 12),
    },
  };
}

export function shouldScheduleSupervision(input: {
  schedule: SupervisionSchedule;
  turnNumber: number;
  sessionCommand?: "start" | "checkpoint" | "finish" | "continue";
  lastReviewedTurnNumber: number;
  eventReasons?: string[];
}) {
  const schedule = sanitizeSupervisionSchedule(input.schedule);
  if (!schedule.enabled) return { scheduled: false, reason: "disabled" };
  const eventReason = input.eventReasons?.find((reason) => typeof reason === "string" && Boolean(reason.trim()));
  if (eventReason) return { scheduled: true, reason: `event_${eventReason.trim().slice(0, 60)}` };
  if (input.sessionCommand === "checkpoint" || input.sessionCommand === "finish") {
    return { scheduled: true, reason: "session_command" };
  }
  const distance = Math.max(0, input.turnNumber - input.lastReviewedTurnNumber);
  if (distance >= schedule.everyNTurns) {
    return { scheduled: true, reason: `every_${schedule.everyNTurns}_turns` };
  }
  return { scheduled: false, reason: `waiting_${schedule.everyNTurns}_turns` };
}

function compatibleConstraint(code: string): SupervisorConstraintCode | null {
  const mapping: Record<string, SupervisorConstraintCode> = {
    respect_pause: "respect_pause",
    respect_topic_boundary: "respect_topic_boundary",
    stop_current_entry: "stop_current_entry",
    no_question: "no_question",
    no_new_probe: "no_new_probe",
    avoid_repetition: "avoid_repetition",
    user_evidence_only: "user_evidence_only",
    no_diagnosis: "no_diagnosis",
    no_motive_claim: "no_motive_claim",
    no_decision_substitution: "no_decision_substitution",
    no_practical_solution: "no_practical_solution",
    safety_recheck: "safety_recheck",
  };
  return mapping[code] ?? null;
}

export function directiveFromSupervisionCheckpoint(
  checkpoint: SupervisionCheckpoint | null,
  validForTurnNumber?: number,
): SupervisorDecision | null {
  if (!checkpoint) return null;
  const constraints = [...new Set(checkpoint.nextTurnBrief.hardConstraintCodes
    .map(compatibleConstraint)
    .filter((code): code is SupervisorConstraintCode => Boolean(code)))];
  const reasonCodes = checkpoint.nextTurnWarning?.codes ?? [];
  const decision: SupervisorDecision["decision"] = checkpoint.outcome === "hard_block"
    ? "decline"
    : constraints.length ? "proceed_limited" : "allow";
  return sanitizeSupervisorDecision({
    scope: constraints.length ? "binding" : "advisory",
    decision,
    reasonCodes,
    evidenceQuotes: [],
    reflection: {
      missedEvidence: checkpoint.review.evidence === "risk" ? checkpoint.review.observations : [],
      alternativeViews: [],
      interactionRisks: checkpoint.review.observations,
      nextMoveOptions: checkpoint.nextTurnBrief.suggestions,
    },
    constraints,
    validForTurnNumber: validForTurnNumber ?? checkpoint.reviewedThroughTurnNumber + 1,
  });
}

export function isNewerSupervisionCheckpoint(
  candidate: SupervisionCheckpoint | null,
  current: SupervisionCheckpoint | null,
) {
  if (!candidate) return false;
  if (!current) return true;
  if (candidate.conversationId !== current.conversationId) return false;
  if (candidate.reviewedThroughTurnNumber !== current.reviewedThroughTurnNumber) {
    return candidate.reviewedThroughTurnNumber > current.reviewedThroughTurnNumber;
  }
  if (candidate.reviewedContextVersion !== current.reviewedContextVersion) {
    return candidate.reviewedContextVersion > current.reviewedContextVersion;
  }
  return false;
}

export function splitConversationState(state: ConversationState): {
  coding: CodingState;
  supervision: SupervisionState;
} {
  const safe = sanitizeConversationState(state);
  return {
    coding: {
      stage: safe.stage,
      focus: safe.focus,
      missing: safe.missing,
      closureReadiness: safe.closureReadiness,
      assessedLayers: safe.assessedLayers,
      unresolvedLayers: safe.unresolvedLayers,
      updateHistory: safe.updateHistory,
      converged: safe.converged,
      topicClosure: safe.topicClosure,
      layerExploration: safe.layerExploration,
      formulationStatus: safe.formulationStatus,
      centralPattern: safe.centralPattern,
      pendingHypothesis: safe.pendingHypothesis,
      awaitingConfirmation: safe.awaitingConfirmation,
      lastAssistantProposition: safe.lastAssistantProposition,
      resolvedPropositionIds: safe.resolvedPropositionIds,
    },
    supervision: {
      engagement: safe.engagement,
      boundaryScope: safe.boundaryScope,
      declinedFocus: safe.declinedFocus,
      userAgency: safe.userAgency,
      lastMove: safe.lastMove,
      consecutiveQuestions: safe.consecutiveQuestions,
      awaitingResponse: safe.awaitingResponse,
      alreadyAnswered: safe.alreadyAnswered,
      lastQuestionFocus: safe.lastQuestionFocus,
      resolvedFocus: safe.resolvedFocus,
      forbiddenRestatements: safe.forbiddenRestatements,
      activeHardConstraints: safe.activeHardConstraints,
      supervisionQuestionPolicy: safe.supervisionQuestionPolicy,
      relationship: safe.relationship,
      semanticThread: safe.semanticThread,
      agenda: safe.agenda,
    },
  };
}

export function supervisionBriefPrompt(
  checkpoint: SupervisionCheckpoint | null,
  currentTurnNumber?: number,
) {
  if (!checkpoint) {
    return "本轮没有上一轮督查检查点。你是拥有自主权的咨询师，请根据当前对话自然决定回应、推进、追问和编码，不要为了填充流程而制造问题。";
  }
  const warning = checkpoint.nextTurnWarning && (
    typeof currentTurnNumber !== "number" || currentTurnNumber <= checkpoint.nextTurnWarning.expiresAfterTurn
  )
    ? checkpoint.nextTurnWarning
    : null;
  const warningControlsActive = Boolean(warning && typeof currentTurnNumber === "number");
  const singleTurnControlsActive = warningControlsActive || typeof currentTurnNumber !== "number" ||
    currentTurnNumber <= checkpoint.reviewedThroughTurnNumber + 1;
  const promptHardConstraints = singleTurnControlsActive
    ? checkpoint.nextTurnBrief.hardConstraintCodes
    : checkpoint.nextTurnBrief.hardConstraintCodes.filter((code) =>
        !["no_question", "stop_current_entry", "avoid_repetition", "no_new_probe"].includes(code)
      );
  const promptDialogueControl = warningControlsActive
    ? { ...checkpoint.dialogueControl, questionPolicy: warning?.questionPolicy ?? checkpoint.dialogueControl.questionPolicy }
    : singleTurnControlsActive
      ? checkpoint.dialogueControl
    : { ...checkpoint.dialogueControl, questionPolicy: "autonomous" as const };
  return [
    "上一轮后台督查提供议程控制。你拥有措辞和交流行为的自主权，但必须遵守硬约束、入口决策和提问策略。",
    `话题线程：${JSON.stringify(checkpoint.semanticThread)}`,
    `议程：${JSON.stringify(checkpoint.agenda)}`,
    `关系过程假设：${JSON.stringify(checkpoint.relationship)}`,
    `入口决策：${JSON.stringify(promptDialogueControl)}`,
    `边界与主动权：${JSON.stringify(checkpoint.boundary)}`,
    `督查观察：${checkpoint.review.observations.join("；") || "无"}`,
    `督查结果：${checkpoint.outcome}`,
    `下一轮可参考的主要目标：${checkpoint.nextTurnBrief.primaryAim || "由你根据上下文判断"}`,
    `可选表达建议：${checkpoint.nextTurnBrief.suggestions.join("；") || "无"}`,
    `避免：${checkpoint.nextTurnBrief.avoid.join("；") || "无"}`,
    `必须遵守的硬约束：${promptHardConstraints.join("、") || "无"}`,
    warning
      ? `下一轮一次性警告（仅用于调整本轮行为，不得原样说给用户）：${JSON.stringify(warning)}`
      : "当前没有尚未过期的一次性警告。",
    "软建议可以根据语境调整；硬约束、当前入口的关闭/切换决策和 no_question 不得忽略。一次性警告只约束下一轮的方向，不得生成固定模板、机械收尾或汇报督查内部状态。",
  ].join("\n");
}
