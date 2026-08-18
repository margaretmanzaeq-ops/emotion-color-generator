"use client";

import type { ConversationContextPacket } from "@/lib/conversation-context";
import type { ConversationState, EmotionCanvas } from "@/lib/emotion-canvas";
import {
  patchDebugTurnRecord,
  putDebugTurnRecord,
} from "@/lib/debug-log-client";
import type { DebugError, DebugTurnRecord, TokenUsage, ToolTrace } from "@/lib/debug-log";
import { collectUnreviewedSupervisionTurns } from "@/lib/supervision-turns";
import {
  defaultSupervisionSchedule,
  applySupervisionCheckpoint,
  sanitizeSupervisionCheckpoint,
  sanitizeSupervisionSchedule,
  shouldScheduleSupervision,
  splitConversationState,
  type SupervisionCheckpoint,
  type SupervisionSchedule,
} from "@/lib/supervision";

export type ConsultantResponse = {
  reply?: string;
  replyMessages?: string[];
  canvas?: EmotionCanvas;
  traces?: ToolTrace[];
  conversationState?: ConversationState;
  preferenceSuggestion?: string | null;
  model?: string;
  latencyMs?: number;
  usage?: TokenUsage;
  sessionComplete?: boolean;
  coverage?: number;
  error?: string;
  code?: string;
  errorCode?: string;
  conversationIntent?: string;
  convergenceReminder?: boolean;
  validation?: {
    warnings: string[];
    hardBlocked: boolean;
  };
  diagnostics?: Record<string, unknown> & { requestId?: string; phase?: string };
};

export type ConsultantStatus = {
  configured: boolean;
  model: string;
  knowledgeChannel?: string;
  knowledgeRuleCount?: number;
  demoMode?: boolean;
};

export type SupervisionResponse = {
  scheduled: boolean;
  reason: string;
  checkpoint?: SupervisionCheckpoint;
  model?: string;
  latencyMs?: number;
  usage?: TokenUsage;
  diagnostics?: Record<string, unknown> & { requestId?: string };
  error?: string;
  code?: string;
};

type RuntimeInput = {
  conversationId: string;
  conversationTitle: string;
  mode: string;
  turnId: string;
  turnNumber: number;
  userMessage: string;
  conversationMessages: Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
  }>;
  context: ConversationContextPacket;
  requestBody: Record<string, unknown>;
  conversationStateBefore: ConversationState;
  canvasBefore: EmotionCanvas;
  previousCheckpoint: SupervisionCheckpoint | null;
  sessionCommand?: "start" | "checkpoint" | "finish" | "continue";
  onSupervision?: (
    response: SupervisionResponse,
  ) => boolean | SupervisionCheckpoint | Promise<boolean | SupervisionCheckpoint>;
};

let cachedSchedule: Promise<SupervisionSchedule> | null = null;

async function safeLog(operation: () => Promise<void>) {
  try {
    await operation();
  } catch (error) {
    console.warn("debug_log_write_failed", error);
  }
}

function debugError(error: unknown, fallbackCode: string): DebugError {
  const candidate = error && typeof error === "object" ? error as Record<string, unknown> : {};
  return {
    code: typeof candidate.code === "string" ? candidate.code : fallbackCode,
    message: error instanceof Error ? error.message : String(error || "未知错误"),
    requestId: typeof candidate.requestId === "string" ? candidate.requestId : undefined,
  };
}

async function supervisionSchedule() {
  if (!cachedSchedule) {
    cachedSchedule = fetch("/api/supervision", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as { schedule?: unknown };
        return response.ok
          ? sanitizeSupervisionSchedule(body.schedule)
          : defaultSupervisionSchedule();
      })
      .catch(() => defaultSupervisionSchedule());
  }
  return cachedSchedule;
}

export async function getConsultantStatus(): Promise<ConsultantStatus> {
  const response = await fetch("/api/chat", { cache: "no-store" });
  if (!response.ok) throw new Error("无法读取咨询师 API 状态");
  return response.json() as Promise<ConsultantStatus>;
}

async function reviewInBackground(
  input: RuntimeInput,
  result: ConsultantResponse,
  recordId: string,
) {
  const schedule = await supervisionSchedule();
  const decision = shouldScheduleSupervision({
    schedule,
    turnNumber: input.turnNumber,
    sessionCommand: input.sessionCommand,
    lastReviewedTurnNumber: input.previousCheckpoint?.reviewedThroughTurnNumber ?? 0,
  });
  if (!decision.scheduled) {
    if (input.onSupervision) {
      await input.onSupervision({ scheduled: false, reason: decision.reason });
    }
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => ({
      ...current,
      supervision: {
        ...current.supervision,
        scheduled: false,
        reason: decision.reason,
        status: "skipped",
      },
    })));
    return;
  }

  await safeLog(() => patchDebugTurnRecord(recordId, (current) => ({
    ...current,
    supervision: {
      ...current.supervision,
      scheduled: true,
      reason: decision.reason,
      status: "pending",
    },
  })));

  const replyMessages = (result.replyMessages?.length ? result.replyMessages : [result.reply ?? ""])
    .filter(Boolean);
  const conversationState = result.conversationState ?? input.conversationStateBefore;
  const completedTurns = collectUnreviewedSupervisionTurns({
    messages: input.conversationMessages,
    currentTurnId: input.turnId,
    currentUserMessage: input.userMessage,
    currentReply: replyMessages,
    currentCodingChanges: result.traces ?? [],
    turnNumber: input.turnNumber,
    lastReviewedTurnNumber: input.previousCheckpoint?.reviewedThroughTurnNumber ?? 0,
  });
  const startedAt = Date.now();
  try {
    const response = await fetch("/api/supervision", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: input.conversationId,
        turnId: input.turnId,
        turnNumber: input.turnNumber,
        contextVersion: input.context.contextVersion,
        sessionCommand: input.sessionCommand ?? "continue",
        completedTurns,
        context: input.context,
        conversationState,
        previousCheckpoint: input.previousCheckpoint,
      }),
    });
    const supervision = await response.json().catch(() => ({})) as SupervisionResponse;
    if (!response.ok || !supervision.checkpoint) {
      const error = new Error(supervision.error || "督查没有返回有效检查点") as Error & {
        code?: string;
        requestId?: string;
      };
      error.code = supervision.code || "supervision_failed";
      error.requestId = supervision.diagnostics?.requestId;
      throw error;
    }
    const checkpoint = sanitizeSupervisionCheckpoint(supervision.checkpoint);
    if (!checkpoint) throw new Error("督查检查点格式无效");
    const normalized = { ...supervision, checkpoint };
    const application = input.onSupervision ? await input.onSupervision(normalized) : true;
    const applied = application !== false;
    const appliedCheckpoint = typeof application === "object"
      ? sanitizeSupervisionCheckpoint(application) ?? checkpoint
      : checkpoint;
    const appliedConversationState = applySupervisionCheckpoint(conversationState, appliedCheckpoint);
    const nextState = splitConversationState(appliedConversationState);
    const warningTrace: ToolTrace | null = appliedCheckpoint.nextTurnWarning
      ? {
          tool: "supervision_warning",
          label: applied ? "督查警告已写入下一轮" : "督查警告因检查点过期未应用",
          detail: appliedCheckpoint.nextTurnWarning.codes.join("、") || appliedCheckpoint.nextTurnWarning.primaryAim,
        }
      : null;
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => ({
      ...current,
      consultant: warningTrace
        ? { ...current.consultant, traces: [...current.consultant.traces, warningTrace] }
        : current.consultant,
      supervision: {
        ...current.supervision,
        scheduled: true,
        reason: decision.reason,
        status: applied ? "complete" : "stale",
        requestId: supervision.diagnostics?.requestId,
        model: supervision.model,
        checkpoint: appliedCheckpoint,
        latencyMs: supervision.latencyMs ?? Date.now() - startedAt,
      },
        state: {
          ...current.state,
          supervisionAfter: nextState.supervision,
          safetyAfter: appliedConversationState.safety,
          relationshipAfter: appliedConversationState.relationship,
        },
    })));
  } catch (error) {
    if (input.onSupervision) {
      await input.onSupervision({
        scheduled: true,
        reason: "review_failed",
        error: error instanceof Error ? error.message : "督查失败",
        code: "supervision_failed",
      });
    }
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => ({
      ...current,
      supervision: {
        ...current.supervision,
        scheduled: true,
        reason: decision.reason,
        status: "failed",
        latencyMs: Date.now() - startedAt,
        error: debugError(error, "supervision_failed"),
      },
    })));
  }
}

export async function runConversationTurn(input: RuntimeInput): Promise<ConsultantResponse> {
  const recordId = `${input.conversationId}:${input.turnId}`;
  const stateBefore = splitConversationState(input.conversationStateBefore);
  const record: DebugTurnRecord = {
    id: recordId,
    schemaVersion: 2,
    pagePath: typeof window === "undefined" ? "unknown" : window.location.pathname,
    conversationId: input.conversationId,
    conversationTitle: input.conversationTitle,
    mode: input.mode,
    turnId: input.turnId,
    turnNumber: input.turnNumber,
    startedAt: new Date().toISOString(),
    userMessage: input.userMessage,
    consultant: {
      status: "pending",
      replyMessages: [],
      traces: [],
    },
    supervision: {
      scheduled: false,
      reason: "awaiting_consultant",
      status: "pending",
    },
    state: {
      codingBefore: stateBefore.coding,
      supervisionBefore: stateBefore.supervision,
      safetyBefore: input.conversationStateBefore.safety,
      relationshipBefore: input.conversationStateBefore.relationship,
      canvasBefore: input.canvasBefore,
    },
    context: {
      contextVersion: input.context.contextVersion,
      totalMessageCount: input.context.totalMessageCount,
      compactedMessageCount: input.context.compactedMessageCount,
      estimatedCharacters: input.context.estimatedCharacters,
      estimatedTokens: input.context.estimatedTokens,
    },
  };
  await safeLog(() => putDebugTurnRecord(record));

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...input.requestBody,
        supervisionCheckpoint: input.previousCheckpoint,
      }),
    });
    const result = await response.json().catch(() => ({})) as ConsultantResponse;
    if (!response.ok || !result.reply) {
      const error = new Error(result.error || "这次没有收到有效回复") as Error & {
        code?: string;
        requestId?: string;
      };
      error.code = result.code || result.errorCode || (response.status >= 500 ? "server_error" : "invalid_response");
      error.requestId = result.diagnostics?.requestId;
      throw error;
    }
    const afterConversationState = result.conversationState ?? input.conversationStateBefore;
    const stateAfter = splitConversationState(afterConversationState);
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => ({
      ...current,
      completedAt: new Date().toISOString(),
      consultant: {
        status: "complete",
        requestId: result.diagnostics?.requestId,
        model: result.model,
        replyMessages: (result.replyMessages?.length ? result.replyMessages : [result.reply!]).filter(Boolean),
        usage: result.usage,
        latencyMs: result.latencyMs,
        traces: result.traces ?? [],
        validation: result.validation,
        diagnostics: result.diagnostics,
      },
      state: {
        ...current.state,
        codingAfter: stateAfter.coding,
        supervisionAfter: stateAfter.supervision,
        safetyAfter: afterConversationState.safety,
        relationshipAfter: afterConversationState.relationship,
        canvasAfter: result.canvas ?? input.canvasBefore,
      },
    })));
    void reviewInBackground(input, result, recordId);
    return result;
  } catch (error) {
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => ({
      ...current,
      completedAt: new Date().toISOString(),
      consultant: {
        ...current.consultant,
        status: "failed",
        error: debugError(error, "consultant_failed"),
      },
      supervision: {
        ...current.supervision,
        reason: "consultant_failed",
        status: "skipped",
      },
    })));
    throw error;
  }
}
