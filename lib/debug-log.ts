import type { EmotionCanvas } from "@/lib/emotion-canvas";
import type {
  CodingState,
  SupervisionCheckpoint,
  SupervisionState,
} from "@/lib/supervision";
import type { RelationalProcessState } from "@/lib/relationship-process";
import type { SafetyState } from "@/lib/safety-state";

export type TokenUsage = {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
};

export type ToolTrace = {
  tool: string;
  label: string;
  detail: string;
};

export type DebugError = {
  code: string;
  message: string;
  requestId?: string;
};

export type DebugWorksheetSummary = {
  revision: number;
  sourceThroughTurnNumber: number;
  activeEvidenceCount: number;
  candidateCount: number;
  formalCodeCount: number;
  lastUpdateStatus: string;
};

export type DebugTurnRecord = {
  id: string;
  schemaVersion: 1 | 2;
  pagePath: string;
  conversationId: string;
  conversationTitle: string;
  mode: string;
  turnId: string;
  turnNumber: number;
  startedAt: string;
  completedAt?: string;
  userMessage: string;
  consultant: {
    status: "pending" | "complete" | "failed";
    requestId?: string;
    model?: string;
    replyMessages: string[];
    usage?: TokenUsage;
    latencyMs?: number;
    traces: ToolTrace[];
    validation?: {
      warnings: string[];
      hardBlocked: boolean;
    };
    diagnostics?: Record<string, unknown>;
    interaction?: Record<string, unknown> | null;
    styleDiagnostics?: Record<string, unknown>;
    canvasPresentation?: {
      status: "ready" | "empty";
      title: string;
      coverage: number;
    };
    toolArgumentDiagnostics?: Array<{
      tool: string;
      status: string;
      errorCode?: string;
    }>;
    error?: DebugError;
  };
  supervision: {
    scheduled: boolean;
    reason: string;
    status: "skipped" | "pending" | "complete" | "failed" | "stale";
    requestId?: string;
    model?: string;
    checkpoint?: SupervisionCheckpoint;
    latencyMs?: number;
    error?: DebugError;
  };
  state: {
    codingBefore: CodingState;
    codingAfter?: CodingState;
    supervisionBefore: SupervisionState;
    supervisionAfter?: SupervisionState;
    safetyBefore: SafetyState;
    safetyAfter?: SafetyState;
    relationshipBefore: RelationalProcessState;
    relationshipAfter?: RelationalProcessState;
    canvasBefore: EmotionCanvas;
    canvasAfter?: EmotionCanvas;
    worksheetBefore?: DebugWorksheetSummary | null;
    worksheetAfter?: DebugWorksheetSummary | null;
  };
  context: {
    contextVersion: number;
    totalMessageCount: number;
    compactedMessageCount: number;
    estimatedCharacters: number;
    estimatedTokens?: number;
  };
};

export type DebugLogQuery = {
  pagePath?: string;
  conversationId?: string;
  mode?: string;
  status?: "all" | "complete" | "failed" | "pending";
  model?: string;
  requestId?: string;
  keyword?: string;
  from?: string;
  to?: string;
};

export const debugLogRetention = {
  days: 90,
  maxTurns: 5_000,
} as const;
