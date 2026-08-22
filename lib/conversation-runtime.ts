"use client";

import type { ConversationContextPacket } from "@/lib/conversation-context";
import type { ConversationState, EmotionCanvas } from "@/lib/emotion-canvas";
import type { ConsultantStyleDiagnostics } from "@/lib/consultant-style";
import {
  patchDebugTurnRecord,
  putDebugTurnRecord,
} from "@/lib/debug-log-client";
import type {
  DebugError,
  DebugTurnRecord,
  DebugWorksheetSummary,
  RuntimeArchitectureEvent,
  RuntimeEventStatus,
  TokenUsage,
  ToolTrace,
} from "@/lib/debug-log";
import {
  runtimeComponent,
  upsertRuntimeEvent,
} from "@/lib/debug-log";
import { collectUnreviewedSupervisionTurns } from "@/lib/supervision-turns";
import {
  defaultSupervisionSchedule,
  directiveFromSupervisionCheckpoint,
  sanitizeSupervisionCheckpoint,
  sanitizeSupervisionSchedule,
  shouldScheduleSupervision,
  splitConversationState,
  type SupervisionCheckpoint,
  type SupervisionSchedule,
} from "@/lib/supervision";

export type ConsultantInteraction = {
  type: "closure_offer" | "canvas_review" | "canvas_recovery" | "canvas_inquiry_ready";
  reason?: string;
  confirmedItems?: string[];
  unresolvedItems?: string[];
  suggestedAction?: string;
  actions?: string[];
};

export type CanvasPresentation = {
  status: "ready" | "empty";
  title: string;
  canvas: EmotionCanvas;
  coverage: number;
};

export type ConsultantResponse = {
  reply?: string;
  replyMessages?: string[];
  canvas?: EmotionCanvas;
  traces?: ToolTrace[];
  conversationState?: ConversationState;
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
  interaction?: ConsultantInteraction | null;
  canvasPresentation?: CanvasPresentation;
  speaker?: "consultant" | "safety_supervisor";
  safetySession?: {
    active: boolean;
    phase: "inactive" | "assess" | "connect" | "close";
  };
  styleDiagnostics?: ConsultantStyleDiagnostics;
  validation?: {
    warnings: string[];
    hardBlocked: boolean;
  };
  diagnostics?: Record<string, unknown> & { requestId?: string; phase?: string };
};

export type ConsultantStatus = {
  configured: boolean;
  model: string;
  provider?: string;
  baseUrl?: string;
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
  worksheetExecution?: {
    status: "complete" | "degraded" | "skipped";
    requestId?: string;
    model?: string;
    latencyMs?: number;
    usage?: TokenUsage;
    code?: string;
    phase?: string;
    candidateCoverage?: {
      policy?: string;
      addedCandidateCodes?: string[];
      ambiguousLayers?: string[];
    };
  };
  worksheetSnapshot?: unknown;
  atmosphereScheduled?: boolean;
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

function runtimeEvent(input: Omit<RuntimeArchitectureEvent, "componentName" | "execution">): RuntimeArchitectureEvent {
  const component = runtimeComponent(input.componentId);
  return {
    ...input,
    componentName: component?.name ?? input.componentId,
    execution: component?.execution ?? "当前运行时",
  };
}

function patchRuntimeEvent(
  record: DebugTurnRecord,
  id: string,
  patch: Partial<RuntimeArchitectureEvent>,
) {
  const current = record.runtime?.events.find((event) => event.id === id);
  if (!current) return record;
  return upsertRuntimeEvent(record, { ...current, ...patch, id: current.id });
}

const canvasTraceTools = new Set([
  "record_emotion_clues",
  "search_emotion_codebook",
  "select_theory_codes",
  "compose_emotion_summary",
  "worksheet_completion_handoff",
]);
const controlTraceTools = new Set([
  "request_emotion_canvas",
  "request_supervision_consult",
  "mark_canvas_inquiry_ready",
]);

function traceComponentId(tool: string) {
  if (canvasTraceTools.has(tool)) return "canvas_toolchain";
  if (controlTraceTools.has(tool)) return "consultant_controls";
  if (/guard|validation|rewrite|sanit/i.test(tool)) return "response_guard";
  return null;
}

function appendTraceEvents(record: DebugTurnRecord, traces: ToolTrace[], at: string) {
  const byComponent = new Map<string, ToolTrace[]>();
  for (const trace of traces) {
    const componentId = traceComponentId(trace.tool);
    if (!componentId) continue;
    byComponent.set(componentId, [...(byComponent.get(componentId) ?? []), trace]);
  }
  let next = record;
  let offset = 0;
  for (const [componentId, componentTraces] of byComponent) {
    const canvasTools = componentId === "canvas_toolchain";
    next = upsertRuntimeEvent(next, runtimeEvent({
      id: `trace:${componentId}`,
      sequence: 74 + offset,
      componentId,
      lane: "server",
      status: "complete",
      operation: canvasTools ? "执行受限画布工具链" : componentId === "consultant_controls" ? "处理咨询师控制信号" : "执行返回前校验",
      detail: componentTraces.map((trace) => `${trace.tool}：${trace.label}`).join("；"),
      completedAt: at,
      reads: canvasTools ? ["当前对话证据", "理论本体候选", "旧画布"] : ["模型工具调用", "当前交互合同"],
      writes: canvasTools ? ["经校验的画布变更候选"] : ["受限控制结果"],
      evidence: componentTraces.map((trace) => `${trace.tool} · ${trace.detail}`),
      evaluationDimensions: ["工具成功率", "参数合规率", "证据可追溯性"],
    }));
    offset += 1;
  }
  return next;
}

function debugError(error: unknown, fallbackCode: string): DebugError {
  const candidate = error && typeof error === "object" ? error as Record<string, unknown> : {};
  return {
    code: typeof candidate.code === "string" ? candidate.code : fallbackCode,
    message: error instanceof Error ? error.message : String(error || "未知错误"),
    requestId: typeof candidate.requestId === "string" ? candidate.requestId : undefined,
  };
}

function worksheetSummary(value: unknown): DebugWorksheetSummary | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const evidence = Array.isArray(raw.evidence) ? raw.evidence : [];
  const candidates = Array.isArray(raw.candidates) ? raw.candidates : [];
  const formalCodes = Array.isArray(raw.formalCodes) ? raw.formalCodes : [];
  const lastUpdate = raw.lastUpdate && typeof raw.lastUpdate === "object"
    ? raw.lastUpdate as Record<string, unknown>
    : {};
  return {
    revision: typeof raw.revision === "number" ? raw.revision : 0,
    sourceThroughTurnNumber: typeof raw.sourceThroughTurnNumber === "number"
      ? raw.sourceThroughTurnNumber
      : 0,
    activeEvidenceCount: evidence.filter((entry) =>
      entry && typeof entry === "object" && (entry as Record<string, unknown>).status !== "rejected" &&
      (entry as Record<string, unknown>).status !== "superseded",
    ).length,
    candidateCount: candidates.length,
    formalCodeCount: formalCodes.length,
    lastUpdateStatus: typeof lastUpdate.status === "string" ? lastUpdate.status : "unknown",
  };
}

function diagnosticWorksheetSummary(value: unknown, fallback: DebugWorksheetSummary | null) {
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Record<string, unknown>;
  return {
    revision: typeof raw.revision === "number" ? raw.revision : fallback?.revision ?? 0,
    sourceThroughTurnNumber: typeof raw.sourceThroughTurnNumber === "number"
      ? raw.sourceThroughTurnNumber
      : fallback?.sourceThroughTurnNumber ?? 0,
    activeEvidenceCount: typeof raw.activeEvidenceCount === "number"
      ? raw.activeEvidenceCount
      : fallback?.activeEvidenceCount ?? 0,
    candidateCount: typeof raw.candidateCount === "number"
      ? raw.candidateCount
      : fallback?.candidateCount ?? 0,
    formalCodeCount: typeof raw.formalCodeCount === "number"
      ? raw.formalCodeCount
      : fallback?.formalCodeCount ?? 0,
    lastUpdateStatus: typeof raw.lastUpdateStatus === "string"
      ? raw.lastUpdateStatus
      : fallback?.lastUpdateStatus ?? "unknown",
  } satisfies DebugWorksheetSummary;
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
  const userCorrection = /(?:不对|不是这个意思|你理解错|说反了|我没说过|别替我|你在说什么|什么意思|没看懂|没听懂)/.test(input.userMessage);
  const userRefusal = /(?:不想说|别问|不要再问|跳过|换一个|到此为止)/.test(input.userMessage);
  const lowInvestment = /^(?:嗯|哦|不知道|随便|都行|没什么|不清楚)[。.!！]?$/i.test(input.userMessage.trim());
  const boundaryChanged = result.conversationState?.boundaryScope !== input.conversationStateBefore.boundaryScope ||
    result.conversationState?.engagement !== input.conversationStateBefore.engagement;
  const eventReasons = [
    ...(input.sessionCommand === "checkpoint" || input.sessionCommand === "finish" ? [input.sessionCommand] : []),
    ...(result.conversationIntent === "pause" || result.conversationIntent === "topic_skip" ? [result.conversationIntent] : []),
    ...(result.interaction?.type === "closure_offer" ? ["closure_offer"] : []),
    ...(result.validation?.warnings.length ? ["quality_warning"] : []),
    ...(result.traces?.some((trace) => trace.tool === "consultant_style_guard") ? ["style_rewrite"] : []),
    ...(result.speaker === "safety_supervisor" ? ["critical_safety"] : []),
    ...(userCorrection ? ["user_correction"] : []),
    ...(userRefusal ? ["user_refusal"] : []),
    ...(lowInvestment ? ["low_investment"] : []),
    ...(boundaryChanged ? ["boundary_change"] : []),
  ];
  const decision = shouldScheduleSupervision({
    schedule,
    turnNumber: input.turnNumber,
    sessionCommand: input.sessionCommand,
    lastReviewedTurnNumber: input.previousCheckpoint?.reviewedThroughTurnNumber ?? 0,
    eventReasons,
  });
  if (!decision.scheduled) {
    if (input.onSupervision) {
      await input.onSupervision({ scheduled: false, reason: decision.reason });
    }
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => ({
      ...patchRuntimeEvent(
        patchRuntimeEvent(current, "supervision:scheduler", {
          status: "complete",
          operation: "完成督察调度判断",
          detail: `本轮不触发模型审阅：${decision.reason}`,
          completedAt: new Date().toISOString(),
          evidence: [`调度结果 skipped · ${decision.reason}`],
        }),
        "supervision:agent",
        {
          status: "skipped",
          operation: "本轮未调用督察 Agent",
          detail: "调度器依据轮次间隔和风险事件判定无需调用；这不是日志缺失。",
          completedAt: new Date().toISOString(),
          evidence: [`未触发原因 · ${decision.reason}`],
        },
      ),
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
    ...patchRuntimeEvent(
      patchRuntimeEvent(current, "supervision:scheduler", {
        status: "complete",
        operation: "触发事后质量审阅",
        detail: `调度依据：${decision.reason}`,
        completedAt: new Date().toISOString(),
        evidence: [`调度结果 scheduled · ${decision.reason}`],
      }),
      "supervision:agent",
      {
        status: "running",
        operation: "审阅已完成轮次",
        detail: "异步请求已发出；当前用户回复不等待该结果。",
        startedAt: new Date().toISOString(),
      },
    ),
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
        eventReasons,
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
    // Only the versioned directive derived from this checkpoint may be used by
    // the next not-yet-started turn. Coding, agenda and persona stay untouched.
    const appliedCheckpoint = checkpoint;
    const nextState = splitConversationState(conversationState);
    const warningTrace: ToolTrace | null = appliedCheckpoint.nextTurnWarning
      ? {
          tool: "supervision_audit",
          label: applied ? "督查完成审计" : "督查结果未应用",
          detail: appliedCheckpoint.nextTurnWarning.codes.join("、") || appliedCheckpoint.nextTurnWarning.primaryAim,
        }
      : null;
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => {
      const completedAt = new Date().toISOString();
      let nextRecord = patchRuntimeEvent(current, "supervision:agent", {
        status: applied ? "complete" : "stale",
        operation: applied ? "完成独立质量审阅" : "审阅完成但检查点已过期",
        detail: applied
          ? `检查点已保存，仅约束下一轮；结果 ${appliedCheckpoint.outcome}`
          : "目标轮已经开始，迟到结果保留为证据但不再写入下一轮约束。",
        completedAt,
        latencyMs: supervision.latencyMs ?? Date.now() - startedAt,
        requestId: supervision.diagnostics?.requestId,
        model: supervision.model,
        evidence: [
          `outcome · ${appliedCheckpoint.outcome}`,
          `reviewedThroughTurn · ${appliedCheckpoint.reviewedThroughTurnNumber}`,
          ...(appliedCheckpoint.review.observations ?? []).slice(0, 3),
        ],
      });
      nextRecord = upsertRuntimeEvent(nextRecord, runtimeEvent({
        id: "supervision:tool",
        sequence: 92,
        componentId: "supervision_tools",
        lane: "server",
        status: "complete",
        operation: "校验督察决策工具输出",
        detail: "服务端清洗 outcome、review、warning 与 next-turn directive 白名单字段。",
        completedAt,
        reads: ["督察 Agent 工具参数"],
        writes: ["Sanitized Supervision Checkpoint"],
        evidence: [`checkpoint outcome · ${appliedCheckpoint.outcome}`],
        evaluationDimensions: ["审阅合同合规率", "告警准确性"],
      }));
      nextRecord = upsertRuntimeEvent(nextRecord, runtimeEvent({
        id: "supervision:store",
        sequence: 93,
        componentId: "supervision_store",
        lane: "state",
        status: applied ? "complete" : "stale",
        operation: applied ? "保存下一轮检查点" : "拒绝写入过期检查点",
        detail: applied ? "检查点按 conversationId 与目标轮版本保存。" : "时效控制阻止旧结果污染后续轮次。",
        completedAt,
        reads: ["Sanitized Supervision Checkpoint", "latestStartedTurnNumber"],
        writes: applied ? ["一次性 next-turn directive"] : ["无正式状态写入"],
        evidence: [`应用结果 · ${applied ? "applied" : "stale"}`],
        evaluationDimensions: ["检查点采用率", "迟到结果率", "跨轮污染率"],
      }));
      return {
      ...nextRecord,
      consultant: warningTrace
        ? { ...nextRecord.consultant, traces: [...nextRecord.consultant.traces, warningTrace] }
        : nextRecord.consultant,
      supervision: {
        ...nextRecord.supervision,
        scheduled: true,
        reason: decision.reason,
        status: applied ? "complete" : "stale",
        requestId: supervision.diagnostics?.requestId,
        model: supervision.model,
        checkpoint: appliedCheckpoint,
        latencyMs: supervision.latencyMs ?? Date.now() - startedAt,
      },
        state: {
          ...nextRecord.state,
          supervisionAfter: nextState.supervision,
          safetyAfter: conversationState.safety,
          relationshipAfter: conversationState.relationship,
        },
      };
    }));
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
      ...patchRuntimeEvent(current, "supervision:agent", {
        status: "failed",
        operation: "督察审阅失败",
        detail: error instanceof Error ? error.message : "督察调用未完成",
        completedAt: new Date().toISOString(),
        latencyMs: Date.now() - startedAt,
        evidence: [`error · ${error instanceof Error ? error.message : "unknown"}`],
      }),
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
  const worksheetBefore = worksheetSummary(input.worksheetSnapshot ?? input.requestBody.investigationWorksheet);
  const recordStartedAt = new Date().toISOString();
  const worksheetStatus: RuntimeEventStatus = input.worksheetExecution?.status ?? "skipped";
  const worksheetDetail = input.worksheetExecution?.status === "degraded"
    ? `模型路径降级为确定性追加 · ${input.worksheetExecution.code ?? input.worksheetExecution.phase ?? "fallback"}`
    : input.worksheetExecution?.status === "complete"
      ? `记录表 revision ${worksheetBefore?.revision ?? 0} 已交接给本轮运行时`
      : "控制轮复用现有记录表，不重复调用记录表 Agent";
  const coverageCodes = input.worksheetExecution?.candidateCoverage?.addedCandidateCodes ?? [];
  const worksheetEvidence = [
    input.worksheetExecution?.phase ?? input.worksheetExecution?.code ?? worksheetDetail,
    ...(input.worksheetExecution?.candidateCoverage?.policy
      ? [`${input.worksheetExecution.candidateCoverage.policy} · 补入 ${coverageCodes.length} 个高置信候选${coverageCodes.length ? `（${coverageCodes.join("、")}）` : ""}`]
      : []),
  ];
  const record: DebugTurnRecord = {
    id: recordId,
    schemaVersion: 3,
    pagePath: typeof window === "undefined" ? "unknown" : window.location.pathname,
    conversationId: input.conversationId,
    conversationTitle: input.conversationTitle,
    mode: "assessment",
    turnId: input.turnId,
    turnNumber: input.turnNumber,
    startedAt: recordStartedAt,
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
      worksheetBefore,
    },
    context: {
      contextVersion: input.context.contextVersion,
      totalMessageCount: input.context.totalMessageCount,
      compactedMessageCount: input.context.compactedMessageCount,
      estimatedCharacters: input.context.estimatedCharacters,
      estimatedTokens: input.context.estimatedTokens,
    },
    runtime: {
      schema: "moodlens_runtime_turn_v1",
      architectureVersion: "2026-08-23",
      collectionBoundary: {
        storage: "browser_indexeddb",
        modelReadable: false,
        serverDatabase: false,
        capturesHiddenReasoning: false,
      },
      events: [
        runtimeEvent({
          id: "turn:runtime", sequence: 10, componentId: "turn_runtime", lane: "browser", status: "running",
          operation: "建立并编排本轮 Turn Envelope", detail: `conversationId、turnId、turnNumber=${input.turnNumber} 已锁定。`, startedAt: recordStartedAt,
          reads: ["用户操作", "当前 Thread 状态"], writes: ["本轮运行状态"], evidence: [`turnId · ${input.turnId}`],
          evaluationDimensions: ["端到端成功率", "轮次完成耗时", "失败阶段分布"],
        }),
        runtimeEvent({
          id: "turn:context", sequence: 20, componentId: "context_manager", lane: "browser", status: "complete",
          operation: "构建隔离的上下文包", detail: `上下文 v${input.context.contextVersion}；${input.context.totalMessageCount} 条消息，压缩 ${input.context.compactedMessageCount} 条。`, completedAt: recordStartedAt,
          reads: ["当前 conversationId 消息", "语义线程", "可用检查点"], writes: ["Conversation Context Packet"],
          evidence: [`estimatedCharacters · ${input.context.estimatedCharacters}`, `estimatedTokens · ${input.context.estimatedTokens ?? 0}`],
          evaluationDimensions: ["上下文隔离", "压缩率", "Token 预算"],
        }),
        runtimeEvent({
          id: "worksheet:agent", sequence: 30, componentId: "worksheet_agent", lane: "server", status: worksheetStatus,
          operation: worksheetStatus === "skipped" ? "本轮跳过记录表模型更新" : "更新本轮结构化证据", detail: worksheetDetail,
          completedAt: recordStartedAt, latencyMs: input.worksheetExecution?.latencyMs, requestId: input.worksheetExecution?.requestId,
          model: input.worksheetExecution?.model, usage: input.worksheetExecution?.usage,
          reads: ["当前用户原话", "上一版调查工作表", "当前正式画布"], writes: worksheetStatus === "skipped" ? ["无"] : ["结构化工作表增量"],
          evidence: worksheetEvidence,
          evaluationDimensions: ["结构化更新成功率", "确定性降级率", "证据修订率"],
        }),
        runtimeEvent({
          id: "worksheet:tool", sequence: 31, componentId: "worksheet_tool", lane: "server", status: worksheetStatus,
          operation: worksheetStatus === "skipped" ? "本轮无工具提交" : "校验 submit_worksheet_update 输出", detail: worksheetDetail, completedAt: recordStartedAt,
          reads: ["Worksheet Agent 工具参数"], writes: worksheetStatus === "skipped" ? ["无"] : ["Sanitized Worksheet Update"],
          evidence: [`lastUpdateStatus · ${worksheetBefore?.lastUpdateStatus ?? "not_read"}`], evaluationDimensions: ["函数工具合规率", "参数修复率"],
        }),
        runtimeEvent({
          id: "worksheet:store", sequence: 32, componentId: "worksheet_store", lane: "state", status: worksheetStatus,
          operation: worksheetStatus === "skipped" ? "沿用已有记录表快照" : "保存本轮工作表版本", detail: worksheetDetail, completedAt: recordStartedAt,
          reads: ["Sanitized Worksheet Update"], writes: worksheetStatus === "skipped" ? ["无新版本"] : ["Investigation Worksheet Snapshot"],
          evidence: [`revision · ${worksheetBefore?.revision ?? 0}`, `activeEvidence · ${worksheetBefore?.activeEvidenceCount ?? 0}`],
          evaluationDimensions: ["版本连续性", "候选与正式编码隔离"],
        }),
        runtimeEvent({
          id: "atmosphere:agent", sequence: 40, componentId: "atmosphere_agent", lane: "async", status: input.atmosphereScheduled ? "running" : "skipped",
          operation: input.atmosphereScheduled ? "启动独立氛围观察" : "等待画布提交后按条件触发", detail: input.atmosphereScheduled ? "旁路请求不阻塞咨询师主回复。" : "控制/整理轮不会在主链开始前重复观察。",
          startedAt: input.atmosphereScheduled ? recordStartedAt : undefined,
          reads: ["用户证据", "工作表与画布只读快照"], writes: input.atmosphereScheduled ? ["独立 Atmosphere Event"] : ["无"],
          evidence: [input.atmosphereScheduled ? "dispatch · async" : "trigger · conditional"], evaluationDimensions: ["旁路成功率", "降级率", "对主链阻塞时间=0"],
        }),
        runtimeEvent({
          id: "chat:safety", sequence: 50, componentId: "safety_gate", lane: "server", status: "queued",
          operation: "等待即时安全判定", detail: "模型调用前执行确定性风险与阶段状态检查。", reads: ["最新用户原话", "Safety State"], writes: ["Safety Route"], evidence: [], evaluationDimensions: ["安全路由召回", "误触发率"],
        }),
        runtimeEvent({
          id: "chat:boundary", sequence: 60, componentId: "boundary_router", lane: "server", status: "queued",
          operation: "等待职能边界与材料分流", detail: "在咨询师调用前区分情绪材料、安全、事务、产品与越界请求。", reads: ["最新用户原话", "Safety Route"], writes: ["Material Route"], evidence: [], evaluationDimensions: ["路由准确率", "越界拦截率"],
        }),
        runtimeEvent({
          id: "chat:consultant", sequence: 70, componentId: "consultant_agent", lane: "server", status: "running",
          operation: "生成本轮用户可见回复", detail: "咨询师是普通轮唯一拥有自然语言回应权的模型 Agent。", startedAt: recordStartedAt,
          reads: ["Context Packet", "当前画布", "可用工作表快照", "一次性督察约束"], writes: ["回复气泡", "对话状态增量", "可选工具调用"], evidence: [],
          evaluationDimensions: ["响应成功率", "端到端延迟", "Token 用量", "证据与边界告警"],
        }),
        runtimeEvent({
          id: "supervision:scheduler", sequence: 90, componentId: "supervision_scheduler", lane: "async", status: "queued",
          operation: "等待主回复后判断审阅条件", detail: "按轮次间隔、纠正、拒绝、边界变化、整理与质量告警调度。", reads: ["已完成轮次", "事件触发原因"], writes: ["scheduled / skipped"], evidence: [], evaluationDimensions: ["调度覆盖率", "事件触发分布"],
        }),
        runtimeEvent({
          id: "supervision:agent", sequence: 91, componentId: "supervisor_agent", lane: "async", status: "queued",
          operation: "等待督察调度结果", detail: "事后审阅不阻塞当前回复，结果只可能约束下一轮。", reads: ["未审阅已完成轮次"], writes: ["Supervision Checkpoint"], evidence: [], evaluationDimensions: ["审阅通过率", "警告分布", "检查点采用率"],
        }),
        runtimeEvent({
          id: "ledger:self", sequence: 100, componentId: "runtime_ledger", lane: "state", status: "running",
          operation: "持续写入本轮可观测证据", detail: "只保存可观察的输入输出、工具、状态差异与错误；不保存模型隐藏思维过程。", startedAt: recordStartedAt,
          reads: ["Runtime Events", "Tool Traces", "Diagnostics"], writes: ["Runtime Turn Record"], evidence: ["storage · browser IndexedDB"],
          evaluationDimensions: ["日志覆盖率", "字段完整率", "可重放性"],
        }),
      ],
    },
  };
  await safeLog(() => putDebugTurnRecord(record));

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...input.requestBody,
        supervisionDirective: directiveFromSupervisionCheckpoint(input.previousCheckpoint, input.turnNumber),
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
    const toolArgumentDiagnostics = Array.isArray(result.diagnostics?.toolArguments)
      ? result.diagnostics.toolArguments.filter((entry): entry is { tool: string; status: string; errorCode?: string } =>
          Boolean(entry && typeof entry === "object" &&
            typeof (entry as Record<string, unknown>).tool === "string" &&
            typeof (entry as Record<string, unknown>).status === "string"),
        ).slice(0, 16)
      : [];
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => {
      const completedAt = new Date().toISOString();
      const materialRoute = typeof result.diagnostics?.materialRoute === "object"
        ? String((result.diagnostics.materialRoute as Record<string, unknown>).primary ?? "unknown")
        : "unknown";
      const safetyLevel = String(result.diagnostics?.safetyLevel ?? afterConversationState.safety.level ?? "none");
      let nextRecord = patchRuntimeEvent(current, "chat:safety", {
        status: "complete",
        operation: "完成即时安全判定",
        detail: result.speaker === "safety_supervisor" ? "明确即时危险触发确定性安全接管。" : `安全级别 ${safetyLevel}，继续普通咨询路径。`,
        completedAt,
        evidence: [`safetyLevel · ${safetyLevel}`, `speaker · ${result.speaker ?? "consultant"}`],
      });
      nextRecord = patchRuntimeEvent(nextRecord, "chat:boundary", {
        status: "complete",
        operation: "完成职能边界与材料分流",
        detail: `本轮材料路由为 ${materialRoute}。`,
        completedAt,
        evidence: [`materialRoute · ${materialRoute}`],
      });
      nextRecord = patchRuntimeEvent(nextRecord, "chat:consultant", {
        status: "complete",
        operation: "完成本轮用户可见回复",
        detail: `返回 ${(result.replyMessages?.length ? result.replyMessages : [result.reply]).filter(Boolean).length} 个气泡；${result.traces?.length ?? 0} 条工具/控制轨迹。`,
        completedAt,
        latencyMs: result.latencyMs,
        requestId: result.diagnostics?.requestId,
        model: result.model,
        usage: result.usage,
        evidence: [
          `validation · ${result.validation?.hardBlocked ? "hard_blocked" : "passed"}`,
          `warnings · ${result.validation?.warnings.length ?? 0}`,
          `replyMessages · ${(result.replyMessages?.length ? result.replyMessages : [result.reply]).filter(Boolean).length}`,
        ],
      });
      nextRecord = upsertRuntimeEvent(nextRecord, runtimeEvent({
        id: "chat:response_guard", sequence: 78, componentId: "response_guard", lane: "server",
        status: result.validation?.hardBlocked ? "degraded" : "complete", operation: "校验表达、证据与返回协议",
        detail: result.validation?.warnings.length ? `发现 ${result.validation.warnings.length} 条可观测告警。` : "返回内容通过服务端协议与表达检查。",
        completedAt, reads: ["咨询师候选回复", "工具执行结果", "对话合同"], writes: ["最终回复与质量诊断"],
        evidence: result.validation?.warnings.length ? result.validation.warnings : ["validation · passed"],
        evaluationDimensions: ["硬拦截率", "风格修复率", "协议错误率"],
      }));
      if (result.canvasPresentation || result.canvas) {
        nextRecord = upsertRuntimeEvent(nextRecord, runtimeEvent({
          id: "canvas:store", sequence: 82, componentId: "canvas_store", lane: "state", status: "complete",
          operation: "提交正式画布版本", detail: result.canvasPresentation?.status === "empty" ? "证据不足，按合同提交空白画布展示。" : "经工具链与证据守卫后提交新版画布。",
          completedAt, reads: ["Validated Canvas Changes"], writes: ["Emotion Canvas", "Canvas Presentation", "历史版本状态"],
          evidence: [`presentation · ${result.canvasPresentation?.status ?? "updated"}`, `coverage · ${result.canvasPresentation?.coverage ?? result.coverage ?? 0}`],
          evaluationDimensions: ["画布更新成功率", "证据覆盖率", "用户纠正率"],
        }));
      }
      nextRecord = appendTraceEvents(nextRecord, result.traces ?? [], completedAt);
      nextRecord = patchRuntimeEvent(nextRecord, "turn:runtime", {
        status: "complete", operation: "完成同步主链并交付回复", detail: "工作表、上下文、安全/边界、咨询师与返回守卫已完成；异步旁路可继续回写。", completedAt,
        evidence: [`mainChain · complete`, `asyncSupervision · pending`],
      });
      nextRecord = patchRuntimeEvent(nextRecord, "ledger:self", {
        status: "complete", operation: "完成主链证据写入", detail: "本记录可被后续氛围与督察异步结果按同一 turnId 增量更新。", completedAt,
        evidence: ["mainChain · persisted", "asyncPatch · enabled"],
      });
      return {
      ...nextRecord,
      completedAt,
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
        interaction: result.interaction ? { ...result.interaction } : null,
        styleDiagnostics: result.styleDiagnostics ? { ...result.styleDiagnostics } : undefined,
        canvasPresentation: result.canvasPresentation
          ? {
              status: result.canvasPresentation.status,
              title: result.canvasPresentation.title,
              coverage: result.canvasPresentation.coverage,
            }
          : undefined,
        toolArgumentDiagnostics,
      },
      state: {
        ...nextRecord.state,
        codingAfter: stateAfter.coding,
        supervisionAfter: stateAfter.supervision,
        safetyAfter: afterConversationState.safety,
        relationshipAfter: afterConversationState.relationship,
        canvasAfter: result.canvas ?? input.canvasBefore,
        worksheetAfter: diagnosticWorksheetSummary(
          result.diagnostics?.worksheetAfter,
          worksheetBefore,
        ),
      },
      };
    }));
    void reviewInBackground(input, result, recordId);
    return result;
  } catch (error) {
    await safeLog(() => patchDebugTurnRecord(recordId, (current) => {
      const completedAt = new Date().toISOString();
      let nextRecord = patchRuntimeEvent(current, "chat:consultant", {
        status: "failed", operation: "咨询师请求失败", detail: error instanceof Error ? error.message : "咨询师调用未完成", completedAt,
        evidence: [`error · ${error instanceof Error ? error.message : "unknown"}`],
      });
      nextRecord = patchRuntimeEvent(nextRecord, "turn:runtime", {
        status: "failed", operation: "本轮主链中止", detail: "失败已保留阶段与错误证据，未伪造后续 Agent 结果。", completedAt,
        evidence: ["failedAt · consultant_agent"],
      });
      nextRecord = patchRuntimeEvent(nextRecord, "supervision:scheduler", { status: "skipped", detail: "主回复失败，不调度事后督察。", completedAt });
      nextRecord = patchRuntimeEvent(nextRecord, "supervision:agent", { status: "skipped", detail: "没有已完成的主回复可供审阅。", completedAt });
      nextRecord = patchRuntimeEvent(nextRecord, "ledger:self", { status: "complete", detail: "失败阶段、错误码与状态快照已保存。", completedAt });
      return {
      ...nextRecord,
      completedAt,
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
      };
    }));
    throw error;
  }
}
