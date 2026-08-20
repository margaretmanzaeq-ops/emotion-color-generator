import type { ConversationState } from "@/lib/emotion-canvas";
import type { InvestigationWorksheet } from "@/lib/investigation-worksheet";

export type ConsultantWorkBalance = {
  version: 1;
  dialogueWeight: number;
  codingWeight: number;
};

export type ConsultantWorkPriority = "dialogue_support" | "coding_clarification";

export type ConsultantWorkDecision = {
  priority: ConsultantWorkPriority;
  allowNewCodingProbe: boolean;
  dialogueNeed: number;
  codingValue: number;
  dialogueScore: number;
  codingScore: number;
  reasonCodes: string[];
};

export const defaultConsultantWorkBalance: ConsultantWorkBalance = {
  version: 1,
  dialogueWeight: 0.6,
  codingWeight: 0.4,
};

function nonNegative(value: unknown, fallback: number) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}

export function sanitizeConsultantWorkBalance(
  value: unknown,
  fallback: ConsultantWorkBalance = defaultConsultantWorkBalance,
): ConsultantWorkBalance {
  const raw = value && typeof value === "object" ? value as Partial<ConsultantWorkBalance> : {};
  const dialogue = nonNegative(raw.dialogueWeight, fallback.dialogueWeight);
  const coding = nonNegative(raw.codingWeight, fallback.codingWeight);
  const total = dialogue + coding;
  if (total <= 0) return fallback;
  return {
    version: 1,
    dialogueWeight: Number((dialogue / total).toFixed(4)),
    codingWeight: Number((coding / total).toFixed(4)),
  };
}

export function consultantWorkBalanceFromEnvironment(bindings: Record<string, string | undefined>) {
  return sanitizeConsultantWorkBalance({
    dialogueWeight: bindings.CONSULTANT_DIALOGUE_WEIGHT,
    codingWeight: bindings.CONSULTANT_CODING_WEIGHT,
  });
}

function worksheetHasOpenConnections(worksheet: InvestigationWorksheet | null) {
  return Boolean(worksheet?.anchors.some((anchor) =>
    anchor.connections.some((connection) => connection.status === "open"),
  ));
}

export function decideConsultantWork(input: {
  balance?: ConsultantWorkBalance;
  state: ConversationState;
  worksheet: InvestigationWorksheet | null;
  intent: "continue" | "topic_skip" | "handoff" | "pause" | "checkpoint" | "finish";
  correction?: boolean;
  responseBurden?: "low" | "medium" | "high";
  recentQuestionTurns?: number;
}) {
  const balance = sanitizeConsultantWorkBalance(input.balance);
  const recentQuestionTurns = Math.max(input.recentQuestionTurns ?? 0, input.state.consecutiveQuestions);
  const forcedDialogue = input.intent === "pause" || input.intent === "topic_skip" || input.correction ||
    input.responseBurden === "high" || input.state.engagement === "overloaded" || recentQuestionTurns >= 2;
  const reasonCodes: string[] = [];
  let dialogueNeed = 0.72;
  if (input.state.engagement === "low_bandwidth" || input.responseBurden === "medium") dialogueNeed = 0.86;
  if (input.intent === "handoff") dialogueNeed = 0.52;
  if (forcedDialogue) dialogueNeed = 1;

  let codingValue = 0.2;
  const hasOpenConnections = worksheetHasOpenConnections(input.worksheet);
  if (hasOpenConnections) codingValue = 0.55;
  if (input.state.unresolvedLayers.length > 0 && hasOpenConnections) codingValue = 0.8;
  if (input.intent === "handoff" && hasOpenConnections) codingValue = 1;
  if (input.intent === "checkpoint" || input.intent === "finish") codingValue = 1;

  if (forcedDialogue) reasonCodes.push("dialogue_protection");
  if (recentQuestionTurns >= 2) reasonCodes.push("question_burden");
  if (input.correction) reasonCodes.push("user_correction");
  if (hasOpenConnections) reasonCodes.push("worksheet_open_is_evidence_state_only");
  if (input.state.unresolvedLayers.length > 0) reasonCodes.push("material_understanding_gap");

  const dialogueScore = balance.dialogueWeight * dialogueNeed;
  const codingScore = balance.codingWeight * codingValue;
  const explicitCompletion = input.intent === "checkpoint" || input.intent === "finish";
  const allowNewCodingProbe = !forcedDialogue && !explicitCompletion && codingScore > dialogueScore &&
    input.responseBurden !== "high" && recentQuestionTurns < 2;
  return {
    priority: allowNewCodingProbe ? "coding_clarification" : "dialogue_support",
    allowNewCodingProbe,
    dialogueNeed,
    codingValue,
    dialogueScore: Number(dialogueScore.toFixed(4)),
    codingScore: Number(codingScore.toFixed(4)),
    reasonCodes,
  } satisfies ConsultantWorkDecision;
}

export function consultantWorkDirective(decision: ConsultantWorkDecision) {
  return JSON.stringify({
    schema: "consultant_work_priority_v1",
    priority: decision.priority,
    allowNewCodingProbe: decision.allowNewCodingProbe,
    worksheetCreatesAgenda: false,
    unknownConnectionMeans: "evidence_not_established",
  });
}
