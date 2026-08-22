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

export type RuntimeEventStatus =
  | "queued"
  | "running"
  | "complete"
  | "degraded"
  | "failed"
  | "skipped"
  | "stale";

export type RuntimeEventLane = "browser" | "server" | "async" | "state";

export type RuntimeArchitectureEvent = {
  id: string;
  sequence: number;
  componentId: string;
  componentName: string;
  lane: RuntimeEventLane;
  status: RuntimeEventStatus;
  operation: string;
  execution: string;
  detail: string;
  startedAt?: string;
  completedAt?: string;
  latencyMs?: number;
  requestId?: string;
  model?: string;
  usage?: TokenUsage;
  reads: string[];
  writes: string[];
  evidence: string[];
  evaluationDimensions: string[];
};

export type RuntimeLogEnvelope = {
  schema: "moodlens_runtime_turn_v1";
  architectureVersion: "2026-08-23";
  events: RuntimeArchitectureEvent[];
  collectionBoundary: {
    storage: "browser_indexeddb";
    modelReadable: false;
    serverDatabase: false;
    capturesHiddenReasoning: false;
  };
};

export type DebugTurnRecord = {
  id: string;
  schemaVersion: 1 | 2 | 3;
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
  runtime?: RuntimeLogEnvelope;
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

export const runtimeArchitectureComponents = [
  { id: "turn_runtime", name: "统一对话运行时", index: "O1", kind: "运行编排", execution: "浏览器 React 客户端" },
  { id: "context_manager", name: "单对话上下文管理器", index: "O2", kind: "上下文装置", execution: "浏览器确定性代码" },
  { id: "worksheet_agent", name: "调查工作表 Agent", index: "A2", kind: "模型 Agent", execution: "Cloudflare Worker · /api/worksheet" },
  { id: "worksheet_tool", name: "记录表提交工具", index: "T3", kind: "函数工具合同", execution: "服务端强制工具调用" },
  { id: "worksheet_store", name: "调查工作表状态", index: "S2", kind: "状态装置", execution: "线程内 localStorage" },
  { id: "atmosphere_agent", name: "氛围观察 Agent", index: "A4", kind: "模型 Agent", execution: "Cloudflare Worker · /api/atmosphere-observation" },
  { id: "atmosphere_tools", name: "氛围查询与事件工具", index: "T5", kind: "函数工具合同", execution: "服务端受限工具循环" },
  { id: "atmosphere_store", name: "对话氛围状态", index: "S5", kind: "状态装置", execution: "线程内 localStorage" },
  { id: "safety_gate", name: "即时安全门与安全状态机", index: "K1", kind: "确定性护栏", execution: "/api/chat 模型调用前" },
  { id: "boundary_router", name: "职能边界与材料路由器", index: "K2", kind: "确定性路由", execution: "/api/chat 模型调用前" },
  { id: "consultant_agent", name: "咨询师 Agent", index: "A1", kind: "模型 Agent", execution: "Cloudflare Worker · /api/chat" },
  { id: "consultant_controls", name: "咨询师控制工具", index: "T1", kind: "函数工具合同", execution: "/api/chat 本地执行" },
  { id: "canvas_toolchain", name: "正式画布四段工具链", index: "T2", kind: "条件工具链", execution: "/api/chat 整理/结束路径" },
  { id: "evidence_guard", name: "证据与画布写入守卫", index: "K3", kind: "确定性校验", execution: "/api/chat 工具执行器" },
  { id: "response_guard", name: "表达、语义与协议守卫", index: "K4", kind: "确定性校验", execution: "/api/chat 返回前" },
  { id: "canvas_store", name: "正式画布与版本状态", index: "S3", kind: "状态装置", execution: "线程内 localStorage" },
  { id: "supervision_scheduler", name: "督察调度与时效控制", index: "O4", kind: "异步调度", execution: "浏览器运行时" },
  { id: "supervisor_agent", name: "督察 Agent", index: "A3", kind: "模型 Agent", execution: "Cloudflare Worker · /api/supervision" },
  { id: "supervision_tools", name: "督察决策工具", index: "T4", kind: "函数工具合同", execution: "服务端强制工具调用" },
  { id: "supervision_store", name: "督察检查点状态", index: "S4", kind: "状态装置", execution: "线程内 localStorage" },
  { id: "runtime_ledger", name: "系统运行账本", index: "S6", kind: "可观测状态", execution: "浏览器 IndexedDB" },
] as const;

export function runtimeComponent(componentId: string) {
  return runtimeArchitectureComponents.find((component) => component.id === componentId);
}

export function upsertRuntimeEvent(
  record: DebugTurnRecord,
  event: RuntimeArchitectureEvent,
): DebugTurnRecord {
  const currentEvents = record.runtime?.events ?? [];
  return {
    ...record,
    schemaVersion: 3,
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
        ...currentEvents.filter((current) => current.id !== event.id),
        event,
      ].sort((left, right) => left.sequence - right.sequence),
    },
  };
}
