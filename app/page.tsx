"use client";

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { toBlob as nodeToPngBlob } from "html-to-image";
import {
  conversationStageLabels,
  createConversationState,
  createEmptyCanvas,
  entryByCode,
  layerTheoryRules,
  layerIds,
  layerLabels,
  sanitizeCanvas,
  sanitizeConversationState,
  theoryReferences,
  type ColorEntry,
  type CanvasItem,
  type CanvasItemRelation,
  type CanvasItemStatus,
  type ConversationState,
  type EmotionCanvas,
  type LayerId,
  type UserPreferences,
} from "@/lib/emotion-canvas";
import {
  buildConversationContextPacket,
  contextCheckpoint,
  type ConversationContextCheckpoint,
} from "@/lib/conversation-context";
import {
  getConsultantStatus,
  runConversationTurn,
  type ConsultantInteraction,
  type SupervisionResponse,
} from "@/lib/conversation-runtime";
import {
  deleteConversationDebugLogs,
  getDebugTurnRecord,
  patchDebugTurnRecord,
} from "@/lib/debug-log-client";
import {
  runtimeComponent,
  upsertRuntimeEvent,
  type RuntimeArchitectureEvent,
  type TokenUsage,
} from "@/lib/debug-log";
import {
  sanitizeSupervisionCheckpoint,
  type SupervisionCheckpoint,
} from "@/lib/supervision";
import {
  createLocalWorkspaceSupervisionCheckpointStore,
  type SupervisionCheckpointStatus,
} from "@/lib/supervision-checkpoint-store";
import {
  consultantPersonaDescriptions,
  consultantPersonaIds,
  consultantPersonaLabels,
  createConsultantStyleSnapshot,
  sanitizeConsultantStyleSnapshot,
  styleSnapshotForPreset,
  updateConsultantStyleSnapshot,
  type ConsultantPersonaId,
  type ConsultantStyleProfile,
} from "@/lib/consultant-style";
import {
  createInvestigationWorksheet,
  deterministicWorksheetAppend,
  migrateLegacyUnderstanding,
  sanitizeInvestigationWorksheet,
  syncWorksheetFormalCodes,
  type InvestigationWorksheet,
  type WorksheetCandidateCoverageAudit,
} from "@/lib/investigation-worksheet";
import {
  createCanvasInquiry,
  markCanvasInquiryReady,
  markCanvasInquiryUpdating,
  sanitizeCanvasInquiry,
  type CanvasInquiry,
} from "@/lib/canvas-inquiry";
import {
  applyAtmosphereEvent,
  buildAtmosphereObservationPacket,
  createConversationAtmosphereState,
  dismissAtmosphereSignal,
  recordAtmosphereRequestDiagnostic,
  requestAtmosphereObservation,
  sanitizeConversationAtmosphereState,
  setAtmosphereEchoFeedback,
  type AtmosphereMotionPreference,
  type ConversationAtmosphereState,
  type ResponsePhase,
} from "@/lib/atmosphere-ui";
import {
  AtmosphereDock,
  AtmosphereEcho,
  AtmosphereInspector,
  ConversationEnvironment,
  ResponsePresence,
} from "@/app/components/environment/conversation-environment";
import type { AtmosphereEvent, AtmosphereObservationMode } from "@/lib/atmosphere-observer-core";
import {
  generatedImageStyleLabels,
  generatedImageStyles,
  sanitizeGeneratedImageMetadata,
  type GeneratedImageMetadata,
  type GeneratedImageResponse,
  type GeneratedImageSelection,
  type GeneratedImageStyle,
} from "@/lib/generated-image";
import {
  base64ImageBlob,
  deleteGeneratedImageAssets,
  readGeneratedImageAsset,
  saveGeneratedImageAsset,
} from "@/lib/generated-image-assets";
import {
  conversationCaptureFilename,
  conversationCapturePlan,
} from "@/lib/conversation-capture";
import { canvasCommandIntent } from "@/lib/canvas-command";

type ExperienceMode = "assessment";
type ConversationMode = "assessment";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sentAt?: string;
  kind?: "text" | "canvas" | "summary" | "canvas_event" | "image";
  canvasSnapshot?: EmotionCanvas;
  canvasStatus?: "ready" | "empty";
  speaker?: "consultant" | "safety_supervisor";
  summaryStatus?: "current" | "outdated";
  canvasVersionStatus?: "current" | "outdated";
  generatedImage?: GeneratedImageMetadata;
};

type CanvasTombstone = {
  layer: LayerId;
  code: string;
  createdAt: string;
};

type CanvasHistoryItem = {
  id: string;
  label: string;
  detail: string;
  createdAt: string;
  operation?: "confirm" | "correct" | "delete" | "system_update";
  layer?: LayerId;
  code?: string;
  before?: CanvasItem;
  after?: CanvasItem;
};

type ApiState = {
  checked: boolean;
  configured: boolean;
  model: string;
  knowledgeChannel?: string;
  knowledgeRuleCount?: number;
  demoMode?: boolean;
};

type ImageGenerationClientState = {
  checked: boolean;
  configured: boolean;
  enabled: boolean;
  usage: {
    attempts: number;
    successes: number;
    unknown: number;
    totalTokens: number;
    dailyLimit: number;
    warningAt: number;
  };
};

type ConversationSession = {
  messages: ChatMessage[];
  input: string;
  userTurnCount: number;
  sessionComplete: boolean;
  conversationState: ConversationState;
  consultantInteraction: ConsultantInteraction | null;
};

type ConversationThread = ConversationSession & {
  id: string;
  mode: ConversationMode;
  title: string;
  createdAt: string;
  updatedAt: string;
  canvas: EmotionCanvas;
  canvasHistory: CanvasHistoryItem[];
  canvasTombstones: CanvasTombstone[];
  preferences: UserPreferences;
  contextVersion: number;
  checkpoint: ConversationContextCheckpoint;
  supervisionCheckpoint: SupervisionCheckpoint | null;
  supervisionStatus: SupervisionCheckpointStatus;
  investigationWorksheet: InvestigationWorksheet;
  canvasInquiry: CanvasInquiry | null;
  atmosphere: ConversationAtmosphereState;
};

type ConversationWorkspace = {
  threads: Record<string, ConversationThread>;
  order: string[];
  activeByMode: Record<ConversationMode, string>;
};

type ChatRequestError = Error & {
  code?: string;
  requestId?: string;
};

const supervisionCheckpointStore = createLocalWorkspaceSupervisionCheckpointStore<
  ConversationThread,
  ConversationWorkspace
>();

const modeMeta = {
  assessment: {
    index: "01",
    title: "自我理解对话",
    description: "围绕一件具体的事，辨认体验、意义、需要和下一步，不替你下结论。",
  },
} satisfies Record<ExperienceMode, { index: string; title: string; description: string }>;

const assessmentWelcome: ChatMessage[] = [
  {
    id: "assessment-welcome-1",
    role: "assistant",
    content: "我们先抓住一件具体的事。",
  },
  {
    id: "assessment-welcome-2",
    role: "assistant",
    content: "最近哪件事最牵动你？",
  },
];

const defaultPreferences: UserPreferences = {
  focus: "梳理",
  customInstruction: "",
  style: createConsultantStyleSnapshot("calm_analyst", false),
};

const firstVisitDemoTimestamp = "2026-08-23T03:40:00";
const firstVisitDemoCanvasMessageId = "first-visit-demo-canvas";

function firstVisitDemoCanvasItem(
  id: string,
  code: string,
  evidenceQuote: string,
  rationale: string,
  status: CanvasItemStatus = "user_confirmed",
): CanvasItem {
  return {
    id,
    code,
    evidence: evidenceQuote,
    source: "user",
    relation: "enacted",
    evidenceQuotes: [evidenceQuote],
    confidence: "high",
    rationale,
    status,
    sourceTurnIds: ["first-visit-demo-user-1", "first-visit-demo-user-2"],
    updatedAt: firstVisitDemoTimestamp,
  };
}

const firstVisitDemoCanvas: EmotionCanvas = {
  "1": [firstVisitDemoCanvasItem(
    "first-visit-demo-1",
    "1.03.01",
    "我能察觉到这些状态的起伏，也知道这些情绪的来源",
    "用户能够辨认状态变化及其来源，因此记录当前体验的清晰程度。",
  )],
  "2": [firstVisitDemoCanvasItem(
    "first-visit-demo-2",
    "2.02.01",
    "在写完的一瞬间，这些紧绷感也有所松绑",
    "原话直接呈现持续紧绷及书写后的变化，只记录身体与注意力难以松开的部分。",
  )],
  "3": [firstVisitDemoCanvasItem(
    "first-visit-demo-3",
    "3.05.04",
    "我害怕自己不受控将这些依赖重演，并搞砸一些在意的关系或者事情",
    "用户明确使用“害怕”描述可能伤及重要关系的体验。",
  )],
  "4": [firstVisitDemoCanvasItem(
    "first-visit-demo-4",
    "4.03.02",
    "害怕自己不受控将这些依赖重演，并搞砸一些在意的关系或者事情",
    "用户担心重要关系在未来受损，记录为可能失去，不把尚未发生的结果写成事实。",
  )],
  "5": [firstVisitDemoCanvasItem(
    "first-visit-demo-5",
    "5.06.00",
    "压力大时会反复确认对方是不是还在意我",
    "用户修正了“依赖”的表述，保留其对关系回应和稳定连接的需要。",
    "user_corrected",
  )],
  "6": [firstVisitDemoCanvasItem(
    "first-visit-demo-6",
    "6.02.01",
    "我现在能做的就是把这些历程记录下来，给你看一看",
    "用户已经通过书写把经历外化，并明确感到紧绷有所松动。",
  )],
};

const firstVisitDemoPreferences: UserPreferences = {
  ...defaultPreferences,
  style: createConsultantStyleSnapshot("calm_analyst", true),
};

const firstVisitDemoMessages: ChatMessage[] = [
  {
    id: "first-visit-demo-welcome",
    role: "assistant",
    content: "你可以先把这段经历完整放在这里。我会把原话、暂定理解和仍不确定的部分分开。",
    sentAt: "2026-08-23T03:40:00",
    speaker: "consultant",
  },
  {
    id: "first-visit-demo-user-1",
    role: "user",
    content: "我发现我最近状态非常差，但我能察觉到这些状态的起伏，也知道这些情绪的来源。似乎自己知道这些来源，暂时也摆脱不了，因为我还在这些环境下奔着某个目标前进。自己只能在这样低压、负面的状态下找个平衡，让自己暂时稳住。\n\n在这种状态里，我也能发现自己对人际关系抱有负面和悲观的想法，并且会潜移默化地影响我的关系。我确实害怕把这些情绪在没有得到正向引导的情况下倾倒给他人，对他人产生一种情绪缓解、强求回应和认同的依赖。这些我都能意识到，也害怕自己不受控地将这些依赖重演，搞砸一些在意的关系或者事情，让自己负面交加，陷入循环直至绝望。\n\n我现在能做的就是把这些历程记录下来，给你看一看。在写完的一瞬间，这些紧绷感也有所松绑。",
    sentAt: "2026-08-23T03:41:00",
  },
  {
    id: "first-visit-demo-assistant-1",
    role: "assistant",
    content: "你说自己知道这些情绪从哪里来，却暂时离不开那个环境，还要继续往目标走。明白原因没有让压力立刻松开，所以你一边往前，一边努力把自己稳住。写下来以后，紧绷感确实松了一点，这个变化值得先留在这里。\n\n现在最牵动你的，还是担心自己把对回应的需要压到在意的人身上吗？",
    sentAt: "2026-08-23T03:42:00",
    speaker: "consultant",
  },
  {
    id: "first-visit-demo-user-2",
    role: "user",
    content: "最担心的是把对回应和认同的需要压到在意的人身上。“依赖”这个词太重了，我更愿意说，我在压力大时会反复确认对方是不是还在意我。",
    sentAt: "2026-08-23T03:43:00",
  },
  {
    id: "first-visit-demo-assistant-2",
    role: "assistant",
    content: "你把“依赖”改成了“压力大时会反复确认对方是不是还在意我”。这个词的分寸很重要：你在意这段关系，也在意自己别让确认变成对方的负担。\n\n现在已经可以先整理一次。你可以继续说，也可以先看画布。",
    sentAt: "2026-08-23T03:44:00",
    speaker: "consultant",
  },
  {
    id: "first-visit-demo-revision",
    role: "assistant",
    kind: "canvas_event",
    content: "已将“情绪缓解依赖”调整为“压力升高时反复确认关系是否稳定”；用户修正和原话证据均已保留。",
    sentAt: "2026-08-23T03:44:30",
    speaker: "consultant",
  },
  {
    id: "first-visit-demo-summary",
    role: "assistant",
    kind: "summary",
    content: "【此时此刻的完整描述】\n你说，自己知道这些状态从哪里来，却还得留在原来的环境里继续往目标走。明白原因没有让处境立刻松开，你只能一边往前，一边把自己稳住。压力升高时，你会反复确认对方是不是还在意你，同时担心确认太多会给这段关系添负担。你想保住关系，也想保住自己的分寸。把这些写下来时，紧绷感确实松了一点；“依赖”这个词已经按你的修正撤下，后面仍可以继续改。",
    sentAt: "2026-08-23T03:45:00",
    speaker: "consultant",
  },
  {
    id: firstVisitDemoCanvasMessageId,
    role: "assistant",
    kind: "canvas",
    content: "根据原话与一次用户修正形成的当前版本",
    canvasSnapshot: firstVisitDemoCanvas,
    canvasStatus: "ready",
    canvasVersionStatus: "current",
    sentAt: "2026-08-23T03:45:30",
    speaker: "consultant",
  },
];

const legacyPreferenceStorageKey = "emotion-canvas-preferences-v1";
const legacyWorkspaceStorageKey = "moodlens-local-workspace-v2";
const oldestWorkspaceStorageKey = "moodlens-local-workspace-v7";
const olderWorkspaceStorageKey = "moodlens-local-workspace-v8";
const previousWorkspaceStorageKey = "moodlens-local-workspace-v9";
const immediatePreviousWorkspaceStorageKey = "moodlens-local-workspace-v10";
const v11WorkspaceStorageKey = "moodlens-local-workspace-v11";
const v12WorkspaceStorageKey = "moodlens-local-workspace-v12";
const workspaceStorageKey = "moodlens-local-workspace-v13";
const atmosphereMotionStorageKey = "moodlens-atmosphere-motion-v1";
const supersededWorkspaceStorageKeys = [
  legacyWorkspaceStorageKey,
  oldestWorkspaceStorageKey,
  olderWorkspaceStorageKey,
  previousWorkspaceStorageKey,
  immediatePreviousWorkspaceStorageKey,
  v11WorkspaceStorageKey,
  v12WorkspaceStorageKey,
];

function emptyCheckpoint(): ConversationContextCheckpoint {
  return {
    contextVersion: 1,
    compactedMessageCount: 0,
    recentMessageCount: 0,
    estimatedCharacters: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

function formatConversationTitle(value: Date | string = new Date()) {
  const parsed = value instanceof Date ? value : new Date(value);
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const part = (number: number) => String(number).padStart(2, "0");
  return `${part(date.getMonth() + 1)}${part(date.getDate())}${part(date.getHours())}${part(date.getMinutes())}`;
}

function createConversationThread(id: string): ConversationThread {
  const now = new Date();
  return {
    id,
    mode: "assessment",
    title: formatConversationTitle(now),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    messages: [],
    input: "",
    userTurnCount: 0,
    sessionComplete: false,
    conversationState: createConversationState(),
    consultantInteraction: null,
    canvas: createEmptyCanvas(),
    canvasHistory: [],
    canvasTombstones: [],
    preferences: {
      ...defaultPreferences,
      style: createConsultantStyleSnapshot("calm_analyst", false),
    },
    contextVersion: 1,
    checkpoint: emptyCheckpoint(),
    supervisionCheckpoint: null,
    supervisionStatus: "idle",
    investigationWorksheet: createInvestigationWorksheet(id),
    canvasInquiry: null,
    atmosphere: createConversationAtmosphereState(),
  };
}

function createConversationWorkspace(): ConversationWorkspace {
  const assessment = createConversationThread("assessment-default");
  return {
    threads: {
      [assessment.id]: assessment,
    },
    order: [assessment.id],
    activeByMode: {
      assessment: assessment.id,
    },
  };
}

function sanitizeChatMessages(value: unknown, fallback: ChatMessage[]) {
  if (!Array.isArray(value)) return fallback;
  const sanitizePersistedContent = (content: string) => {
    const text = content.trim();
    const leakedProviderFailure = /【本轮处理未完成】/.test(text) &&
      /invoke model error|codec StatusCode|forward bad request|Unterminated string|BadRequestError/.test(text);
    return leakedProviderFailure
      ? "【本轮处理未完成】\n这次回复没有完整生成。\n\n已经保留此前的对话和画布记录，你可以直接重试。"
      : text.slice(0, 4000);
  };
  const messages = value.flatMap((rawMessage) => {
    if (!rawMessage || typeof rawMessage !== "object") return [];
    const message = rawMessage as Partial<ChatMessage>;
    if (
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string" ||
      !message.content.trim()
    ) {
      return [];
    }
    const isCanvasMessage = message.kind === "canvas" && message.role === "assistant";
    const generatedImage = message.kind === "image" && message.role === "assistant"
      ? sanitizeGeneratedImageMetadata(message.generatedImage)
      : null;
    const kind = isCanvasMessage
      ? "canvas" as const
      : message.kind === "summary" && message.role === "assistant"
        ? "summary" as const
        : message.kind === "canvas_event" && message.role === "assistant"
          ? "canvas_event" as const
          : generatedImage ? "image" as const : "text" as const;
    return [{
      id: typeof message.id === "string" ? message.id : makeId(message.role),
      role: message.role,
      content: sanitizePersistedContent(message.content),
      sentAt: typeof message.sentAt === "string" ? message.sentAt.slice(0, 40) : undefined,
      kind,
      canvasSnapshot: isCanvasMessage && message.canvasSnapshot
        ? sanitizeCanvas(message.canvasSnapshot)
        : undefined,
      canvasStatus: isCanvasMessage
        ? message.canvasStatus === "empty" ? "empty" as const : "ready" as const
        : undefined,
      speaker: message.speaker === "safety_supervisor" ? "safety_supervisor" as const : "consultant" as const,
      summaryStatus: kind === "summary" && message.summaryStatus === "outdated" ? "outdated" as const : undefined,
      canvasVersionStatus: isCanvasMessage && message.canvasVersionStatus === "outdated"
        ? "outdated" as const
        : isCanvasMessage ? "current" as const : undefined,
      generatedImage: generatedImage ?? undefined,
    }];
  });
  return messages.length ? messages : fallback;
}

function sanitizeConsultantInteraction(value: unknown): ConsultantInteraction | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<ConsultantInteraction>;
  if (
    raw.type !== "closure_offer" && raw.type !== "canvas_review" &&
    raw.type !== "canvas_recovery" && raw.type !== "canvas_inquiry_ready"
  ) {
    return null;
  }
  const stringList = (items: unknown, limit: number) => Array.isArray(items)
    ? items
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
        .map((item) => item.trim().slice(0, 240))
        .slice(0, limit)
    : [];
  const validActions = new Set([
    "clarify_unknowns",
    "generate_canvas",
    "continue_chat",
    "generate_and_finish",
    "update_canvas",
    "continue_inquiry",
    "auto_update_canvas",
  ]);
  return {
    type: raw.type,
    reason: typeof raw.reason === "string" ? raw.reason.trim().slice(0, 240) : undefined,
    confirmedItems: stringList(raw.confirmedItems, 4),
    unresolvedItems: stringList(raw.unresolvedItems, 4),
    suggestedAction: typeof raw.suggestedAction === "string"
      ? raw.suggestedAction.trim().slice(0, 80)
      : undefined,
    actions: stringList(raw.actions, 4).filter((action) => validActions.has(action)),
  };
}

function sanitizeConversationSession(
  value: unknown,
  fallback: ConversationSession,
): ConversationSession {
  const raw = value && typeof value === "object" ? value as Partial<ConversationSession> : {};
  const messages = sanitizeChatMessages(raw.messages, fallback.messages);
  const conversationState = sanitizeConversationState(raw.conversationState, fallback.conversationState);
  return {
    messages,
    input: typeof raw.input === "string" ? raw.input.slice(0, 4000) : "",
    userTurnCount:
      typeof raw.userTurnCount === "number"
        ? Math.max(0, Math.min(999, Math.floor(raw.userTurnCount)))
        : fallback.userTurnCount,
    sessionComplete: Boolean(raw.sessionComplete),
    conversationState,
    consultantInteraction: sanitizeConsultantInteraction(raw.consultantInteraction),
  };
}

function sanitizeCanvasHistory(value: unknown): CanvasHistoryItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((rawItem) => {
    if (!rawItem || typeof rawItem !== "object") return [];
    const item = rawItem as Partial<CanvasHistoryItem>;
    if (typeof item.label !== "string" || typeof item.detail !== "string") return [];
    return [{
      id: typeof item.id === "string" ? item.id : makeId("history"),
      label: item.label.slice(0, 100),
      detail: item.detail.slice(0, 300),
      createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
      operation: item.operation === "confirm" || item.operation === "correct" ||
        item.operation === "delete" ? item.operation : "system_update" as const,
      layer: layerIds.includes(item.layer as LayerId) ? item.layer as LayerId : undefined,
      code: typeof item.code === "string" ? item.code.slice(0, 40) : undefined,
      before: item.before ? sanitizeCanvas({
        "1": item.layer === "1" ? [item.before] : [],
        "2": item.layer === "2" ? [item.before] : [],
        "3": item.layer === "3" ? [item.before] : [],
        "4": item.layer === "4" ? [item.before] : [],
        "5": item.layer === "5" ? [item.before] : [],
        "6": item.layer === "6" ? [item.before] : [],
      })[item.layer as LayerId]?.[0] : undefined,
      after: item.after ? sanitizeCanvas({
        "1": item.layer === "1" ? [item.after] : [],
        "2": item.layer === "2" ? [item.after] : [],
        "3": item.layer === "3" ? [item.after] : [],
        "4": item.layer === "4" ? [item.after] : [],
        "5": item.layer === "5" ? [item.after] : [],
        "6": item.layer === "6" ? [item.after] : [],
      })[item.layer as LayerId]?.[0] : undefined,
    }];
  }).slice(0, 60);
}

function sanitizeCanvasTombstones(value: unknown): CanvasTombstone[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((rawItem) => {
    if (!rawItem || typeof rawItem !== "object") return [];
    const item = rawItem as Partial<CanvasTombstone>;
    if (!layerIds.includes(item.layer as LayerId) || typeof item.code !== "string") return [];
    return [{
      layer: item.layer as LayerId,
      code: item.code.slice(0, 40),
      createdAt: typeof item.createdAt === "string" ? item.createdAt.slice(0, 40) : new Date().toISOString(),
    }];
  }).slice(-120);
}

function sanitizePreferences(value: unknown, lockedFallback = false): UserPreferences {
  const raw = value && typeof value === "object" ? value as Partial<UserPreferences> & {
    tone?: unknown;
    remember?: unknown;
  } : {};
  const legacyPreset = raw.tone === "温和"
    ? "warm_close"
    : raw.tone === "直接" ? "candid_partner" : "calm_analyst";
  const styleFallback = createConsultantStyleSnapshot(legacyPreset, lockedFallback);
  const style = sanitizeConsultantStyleSnapshot(raw.style, styleFallback);
  return {
    focus: raw.focus === "倾听" || raw.focus === "行动" ? raw.focus : "梳理",
    customInstruction: typeof raw.customInstruction === "string"
      ? raw.customInstruction.slice(0, 800)
      : "",
    style: lockedFallback ? { ...style, locked: true } : style,
  };
}

function sanitizeCheckpoint(value: unknown): ConversationContextCheckpoint {
  const raw = value && typeof value === "object"
    ? value as Partial<ConversationContextCheckpoint>
    : {};
  return {
    contextVersion: typeof raw.contextVersion === "number"
      ? Math.max(1, Math.min(1_000_000, Math.floor(raw.contextVersion)))
      : 1,
    compactedMessageCount: typeof raw.compactedMessageCount === "number"
      ? Math.max(0, Math.min(240, Math.floor(raw.compactedMessageCount)))
      : 0,
    recentMessageCount: typeof raw.recentMessageCount === "number"
      ? Math.max(0, Math.min(240, Math.floor(raw.recentMessageCount)))
      : 0,
    estimatedCharacters: typeof raw.estimatedCharacters === "number"
      ? Math.max(0, Math.min(120_000, Math.floor(raw.estimatedCharacters)))
      : 0,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.slice(0, 40) : new Date(0).toISOString(),
  };
}

function sanitizeConversationThread(
  value: unknown,
  fallback: ConversationThread,
): ConversationThread {
  const raw = value && typeof value === "object" ? value as Partial<ConversationThread> : {};
  const session = sanitizeConversationSession(raw, fallback);
  const canvas = sanitizeCanvas(raw.canvas);
  const legacyUnderstanding = raw.conversationState && typeof raw.conversationState === "object"
    ? (raw.conversationState as Record<string, unknown>).internalUnderstanding
    : null;
  const worksheetFallback = migrateLegacyUnderstanding(legacyUnderstanding, fallback.id, canvas);
  const createdAt = typeof raw.createdAt === "string" ? raw.createdAt.slice(0, 40) : fallback.createdAt;
  return {
    ...session,
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.slice(0, 120) : fallback.id,
    mode: "assessment",
    title: formatConversationTitle(createdAt),
    createdAt,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.slice(0, 40) : fallback.updatedAt,
    canvas,
    canvasHistory: sanitizeCanvasHistory(raw.canvasHistory),
    canvasTombstones: sanitizeCanvasTombstones(raw.canvasTombstones),
    preferences: sanitizePreferences(raw.preferences, session.userTurnCount > 0),
    contextVersion: typeof raw.contextVersion === "number"
      ? Math.max(1, Math.min(1_000_000, Math.floor(raw.contextVersion)))
      : fallback.contextVersion,
    checkpoint: sanitizeCheckpoint(raw.checkpoint),
    supervisionCheckpoint: sanitizeSupervisionCheckpoint(raw.supervisionCheckpoint),
    supervisionStatus: raw.supervisionStatus === "pending" || raw.supervisionStatus === "ready" ||
      raw.supervisionStatus === "stale" || raw.supervisionStatus === "failed"
      ? raw.supervisionStatus
      : "idle",
    investigationWorksheet: sanitizeInvestigationWorksheet(
      raw.investigationWorksheet,
      worksheetFallback,
    ),
    canvasInquiry: sanitizeCanvasInquiry(raw.canvasInquiry, canvas),
    atmosphere: sanitizeConversationAtmosphereState(raw.atmosphere),
  };
}

function sanitizeConversationWorkspace(value: unknown): ConversationWorkspace {
  const fallback = createConversationWorkspace();
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Partial<ConversationWorkspace>;
  const rawThreads = raw.threads && typeof raw.threads === "object"
    ? raw.threads as Record<string, unknown>
    : {};
  const threads = Object.fromEntries(
    Object.entries(rawThreads).flatMap(([id, threadValue]) => {
      if (!threadValue || typeof threadValue !== "object") return [];
      if ((threadValue as { mode?: unknown }).mode === "roleplay") return [];
      const threadFallback = createConversationThread(id);
      const thread = sanitizeConversationThread(threadValue, threadFallback);
      return thread.id ? [[thread.id, thread]] : [];
    }),
  );
  const validOrder = Array.isArray(raw.order)
    ? raw.order.filter((id): id is string => typeof id === "string" && Boolean(threads[id]))
    : [];
  const order = [...new Set([...validOrder, ...Object.keys(threads)])].slice(-30);

  if (!order.some((id) => threads[id]?.mode === "assessment")) {
    const thread = fallback.threads[fallback.activeByMode.assessment];
    threads[thread.id] = thread;
    order.push(thread.id);
  }

  const requested = raw.activeByMode?.assessment;
  const activeByMode = {
    assessment: typeof requested === "string" && threads[requested]?.mode === "assessment"
      ? requested
      : order.findLast((id) => threads[id]?.mode === "assessment")!,
  };

  return { threads, order, activeByMode };
}

function migrateLegacyWorkspace(
  value: Record<string, unknown>,
  legacyPreferences: UserPreferences,
) {
  const workspace = createConversationWorkspace();
  const legacyCanvas = sanitizeCanvas(value.canvas);
  const legacyHistory = sanitizeCanvasHistory(value.canvasHistory);
  const rawSessions = value.sessions && typeof value.sessions === "object"
    ? value.sessions as Record<string, unknown>
    : {};
  const id = workspace.activeByMode.assessment;
  const fallback = workspace.threads[id];
  const session = sanitizeConversationSession(rawSessions.assessment ?? value, fallback);
  workspace.threads[id] = {
    ...fallback,
    ...session,
    mode: "assessment",
    canvas: legacyCanvas,
    canvasHistory: legacyHistory,
    canvasTombstones: [],
    canvasInquiry: null,
    atmosphere: createConversationAtmosphereState(),
    preferences: legacyPreferences,
    title: session.userTurnCount ? "已迁移的自我理解对话" : fallback.title,
  };
  return {
    workspace,
    activeConversationId: workspace.activeByMode.assessment,
  };
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatMessageTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

function messageDelay(
  content: string,
  index: number,
  count: number,
  elapsedMs: number,
  immediate: boolean,
) {
  if (immediate) return index === 0 ? 0 : 80;
  const totalBudget = elapsedMs < 2_000 ? 1_000 : elapsedMs < 6_000 ? 700 : 400;
  if (elapsedMs >= 6_000 && index === 0) return 0;
  const range = elapsedMs < 2_000 ? [180, 500] : elapsedMs < 6_000 ? [120, 320] : [80, 180];
  return Math.min(
    Math.floor(totalBudget / Math.max(1, count)),
    range[1],
    Math.max(range[0], 80 + content.length * 3),
  );
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
}

type WorksheetApiResponse = {
  worksheet?: InvestigationWorksheet;
  degraded?: boolean;
  code?: string;
  model?: string;
  latencyMs?: number;
  usage?: TokenUsage;
  diagnostics?: {
    requestId?: string;
    phase?: string;
    candidateCoverage?: WorksheetCandidateCoverageAudit;
  };
};

type WorksheetUpdateResult = {
  worksheet: InvestigationWorksheet;
  degraded?: boolean;
  code?: string;
  model?: string;
  latencyMs?: number;
  usage?: TokenUsage;
  requestId?: string;
  phase?: string;
  candidateCoverage?: WorksheetCandidateCoverageAudit;
};

async function updateInvestigationWorksheetViaApi(input: {
  conversationId: string;
  turnId: string;
  turnNumber: number;
  userMessage: string;
  worksheet: InvestigationWorksheet;
  canvas: EmotionCanvas;
}): Promise<WorksheetUpdateResult> {
  const fallback = deterministicWorksheetAppend(input.worksheet, {
    conversationId: input.conversationId,
    turnId: input.turnId,
    turnNumber: input.turnNumber,
    userText: input.userMessage,
    canvas: input.canvas,
  });
  try {
    const response = await fetch("/api/worksheet", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const result = await response.json().catch(() => ({})) as WorksheetApiResponse;
    return {
      worksheet: sanitizeInvestigationWorksheet(result.worksheet, fallback),
      degraded: !response.ok || result.degraded === true,
      code: result.code,
      model: result.model,
      latencyMs: result.latencyMs,
      usage: result.usage,
      requestId: result.diagnostics?.requestId,
      phase: result.diagnostics?.phase,
      candidateCoverage: result.diagnostics?.candidateCoverage,
    };
  } catch {
    return {
      worksheet: fallback,
      degraded: true,
      code: "worksheet_request_unavailable",
      phase: "client_deterministic_fallback",
    };
  }
}

function atmosphereRuntimeEvent(
  componentId: "atmosphere_agent" | "atmosphere_tools" | "atmosphere_store",
  input: Omit<RuntimeArchitectureEvent, "componentId" | "componentName" | "execution">,
): RuntimeArchitectureEvent {
  const component = runtimeComponent(componentId);
  return {
    ...input,
    componentId,
    componentName: component?.name ?? componentId,
    execution: component?.execution ?? "当前运行时",
  };
}

async function patchRuntimeEventsWithRetry(
  recordId: string,
  events: RuntimeArchitectureEvent[],
  attempt = 0,
): Promise<void> {
  const record = await getDebugTurnRecord(recordId).catch(() => null);
  if (!record && attempt < 3) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 120 * (attempt + 1)));
    return patchRuntimeEventsWithRetry(recordId, events, attempt + 1);
  }
  if (!record) return;
  await patchDebugTurnRecord(recordId, (current) =>
    events.reduce((next, event) => upsertRuntimeEvent(next, event), current),
  );
}

function pointAt(cx: number, cy: number, radius: number, angle: number) {
  const radians = ((angle - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

function polygonRadius(radius: number, angle: number, sides = 12) {
  const sector = 360 / sides;
  const local = ((((angle + sector / 2) % sector) + sector) % sector) - sector / 2;
  return (radius * Math.cos(Math.PI / sides)) / Math.cos((local * Math.PI) / 180);
}

function stableNumber(value: number) {
  return Number(value.toFixed(3));
}

function ornamentPath(inner: number, outer: number, start: number, end: number) {
  const points = ornamentPoints(inner, outer, start, end);
  const printPoints = (pathPoints: Array<{ x: number; y: number }>) =>
    pathPoints.map((point) => `${stableNumber(point.x)} ${stableNumber(point.y)}`).join(" L ");
  return `M ${printPoints(points)} Z`;
}

function ornamentPoints(inner: number, outer: number, start: number, end: number) {
  const steps = Math.max(4, Math.ceil((end - start) / 7));
  const angles = Array.from(
    { length: steps + 1 },
    (_, index) => start + ((end - start) * index) / steps,
  );
  const outerPoints = angles.map((angle) =>
    pointAt(200, 200, polygonRadius(outer, angle), angle),
  );
  const innerPoints = [...angles]
    .reverse()
    .map((angle) => pointAt(200, 200, polygonRadius(inner, angle), angle));
  return [...outerPoints, ...innerPoints];
}

type EmblemSegment = Pick<ColorEntry, "code" | "label" | "hex">;

function emblemBands(canvas: EmotionCanvas): EmblemSegment[][] {
  return layerIds.map((layer) => {
    const selected = canvas[layer].flatMap((item) => {
      const entry = entryByCode.get(item.code);
      return entry ? [{ code: entry.code, label: entry.label, hex: entry.hex }] : [];
    });
    return selected.length
      ? selected
      : [{ code: `empty-${layer}`, label: "未记录", hex: "#d9deda" }];
  });
}

function emblemSvgMarkup(canvas: EmotionCanvas) {
  const paths = emblemBands(canvas).flatMap((band, index) => {
    const outer = 192 - index * 28;
    const inner = outer - 22;
    const share = 360 / band.length;
    const phase = index % 2 === 0 ? 0 : 15;
    return band.map((entry, segmentIndex) =>
      `<path d="${ornamentPath(inner, outer, phase + segmentIndex * share, phase + (segmentIndex + 1) * share)}" fill="${entry.hex}"/>`,
    );
  }).join("");
  return `<svg class="printEmblem" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img" aria-label="六层情绪颜色纹章">${paths}<polygon class="printEmblemCenter" points="200,166 229,183 229,217 200,234 171,217 171,183"/></svg>`;
}

function drawEmblemToCanvas(
  context: CanvasRenderingContext2D,
  canvas: EmotionCanvas,
  x: number,
  y: number,
  size: number,
) {
  context.save();
  context.translate(x, y);
  context.scale(size / 400, size / 400);
  context.lineJoin = "bevel";
  context.lineWidth = 1.5;
  for (const [index, band] of emblemBands(canvas).entries()) {
    const outer = 192 - index * 28;
    const inner = outer - 22;
    const share = 360 / band.length;
    const phase = index % 2 === 0 ? 0 : 15;
    band.forEach((entry, segmentIndex) => {
      const points = ornamentPoints(
        inner,
        outer,
        phase + segmentIndex * share,
        phase + (segmentIndex + 1) * share,
      );
      context.beginPath();
      points.forEach((point, pointIndex) => {
        if (pointIndex === 0) context.moveTo(point.x, point.y);
        else context.lineTo(point.x, point.y);
      });
      context.closePath();
      context.fillStyle = entry.hex;
      context.fill();
      context.strokeStyle = "rgba(29, 42, 44, 0.76)";
      context.stroke();
    });
  }
  const center = [
    { x: 200, y: 166 }, { x: 229, y: 183 }, { x: 229, y: 217 },
    { x: 200, y: 234 }, { x: 171, y: 217 }, { x: 171, y: 183 },
  ];
  context.beginPath();
  center.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.closePath();
  context.fillStyle = "#fafbf7";
  context.fill();
  context.strokeStyle = "#315f5a";
  context.lineWidth = 2;
  context.stroke();
  context.restore();
}

function Emblem({ canvas }: { canvas: EmotionCanvas }) {
  const bands = emblemBands(canvas);

  return (
    <svg className="emblem" viewBox="0 0 400 400" role="img" aria-label="六层情绪颜色画布">
      <title>正在形成的情绪画布</title>
      {bands.map((band, index) => {
        const outer = 192 - index * 28;
        const inner = outer - 22;
        const share = 360 / band.length;
        const phase = index % 2 === 0 ? 0 : 15;
        return (
          <g key={layerIds[index]}>
            {band.map((entry, segmentIndex) => (
              <path
                key={entry.code}
                d={ornamentPath(
                  inner,
                  outer,
                  phase + segmentIndex * share,
                  phase + (segmentIndex + 1) * share,
                )}
                fill={entry.hex}
              >
                <title>{entry.label}</title>
              </path>
            ))}
          </g>
        );
      })}
      <polygon
        className="emblemCenter"
        points="200,166 229,183 229,217 200,234 171,217 171,183"
      />
    </svg>
  );
}

function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*.*?\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={`${part}-${index}`}>{part.slice(2, -2)}</strong>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    ),
  );
}

function MessageContent({ content }: { content: string }) {
  return (
    <div className="messageContent">
      {content.split(/\r?\n/).map((rawLine, index) => {
        const line = rawLine.trim();
        if (!line) return <span className="bubbleGap" key={`gap-${index}`} />;
        if (/^【.+】$/.test(line) || /^#{1,3}\s+/.test(line)) {
          return <h3 key={`heading-${index}`}>{renderInline(line.replace(/^#{1,3}\s+/, ""))}</h3>;
        }
        const bullet = line.match(/^[-•]\s*(.+)$/);
        if (bullet) {
          return <p className="bubbleBullet" key={`bullet-${index}`}>{renderInline(bullet[1])}</p>;
        }
        const numbered = line.match(/^(\d+)[.、]\s*(.+)$/);
        if (numbered) {
          return (
            <p className="bubbleNumber" key={`number-${index}`}>
              <b>{numbered[1]}</b>{renderInline(numbered[2])}
            </p>
          );
        }
        return <p key={`line-${index}`}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

const canvasRelationLabels: Record<CanvasItemRelation, string> = {
  enacted: "正向发生",
  opposed: "反向发生",
  considered: "考虑过",
  inhibited: "想做但受阻",
};

function canvasRelationDisplayLabel(layer: LayerId, relation: CanvasItemRelation) {
  return layer === "6" ? canvasRelationLabels[relation] : "证据记录";
}

const canvasStatusLabels: Record<CanvasItemStatus, string> = {
  proposed: "待你确认",
  user_confirmed: "你已确认",
  user_corrected: "你已修正",
  user_rejected: "你已否定",
};

function canvasItemDisplayEvidence(item: CanvasItem) {
  return item.userNote || item.evidenceQuotes[0] || item.evidence ||
    (item.source === "user" ? "由你直接加入" : "尚未保存证据摘录");
}

function ChatAvatar({ role, speaker }: { role: ChatMessage["role"]; speaker?: ChatMessage["speaker"] }) {
  const safety = role === "assistant" && speaker === "safety_supervisor";
  return <span className={`chatAvatar avatar-${role}${safety ? " avatar-safety" : ""}`}>{safety ? "安" : role === "assistant" ? "M" : "我"}</span>;
}

function CanvasChatSnapshot({
  message,
  onInspect,
  onDownload,
  onGenerateImage,
  imageGenerationPending = false,
}: {
  message: ChatMessage;
  onInspect: (layer: LayerId, item: CanvasItem) => void;
  onDownload: () => void;
  onGenerateImage?: () => void;
  imageGenerationPending?: boolean;
}) {
  const snapshot = message.canvasSnapshot ?? createEmptyCanvas();
  const coverage = layerIds.filter((layer) => snapshot[layer].length > 0).length;
  return (
    <section className={`canvasMessage canvasMessage-${message.canvasStatus ?? "ready"}${message.canvasVersionStatus === "outdated" ? " canvasMessage-outdated" : ""}`} aria-label="六层情绪画布">
      <header>
        <div>
          <span>六层编码画布</span>
          <strong>{message.content}</strong>
        </div>
        <b>{message.canvasVersionStatus === "outdated" ? "已有新版" : `${coverage}/6 层`}</b>
      </header>
      <div className="canvasMessageBody">
        <div className="canvasMessageEmblem">
          <Emblem canvas={snapshot} />
          <span>{coverage ? `${coverage}/6 层形成纹章` : "当前无正式编码，纹章保留为空白基底"}</span>
        </div>
        <div className="canvasMessageLayers">
          {layerIds.map((layer) => (
            <section className={snapshot[layer].length ? "canvasMessageLayer hasCanvasCodes" : "canvasMessageLayer"} key={layer}>
              <header>
                <b>{layer}</b>
                <strong>{layerLabels[layer]}</strong>
              </header>
              {snapshot[layer].length ? (
                <ul>
                  {snapshot[layer].map((item) => {
                    const entry = entryByCode.get(item.code);
                    return (
                      <li key={item.id || item.code}>
                        <button type="button" onClick={() => onInspect(layer, item)}>
                          <div>
                            <code>{item.code}</code><strong>{entry?.label || item.code}</strong>
                            {layer === "6" && <span>{canvasRelationDisplayLabel(layer, item.relation)}</span>}
                          </div>
                          <p>{canvasItemDisplayEvidence(item)}</p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="canvasMessageEmpty">未记录</p>}
            </section>
          ))}
        </div>
      </div>
      <footer>
        <span>只呈现有原话证据的内容；空白层不会被推断补齐。</span>
        <div className="canvasMessageActions">
          <button type="button" onClick={onDownload}>下载画布</button>
          {onGenerateImage && (
            <button className="canvasGenerateImageAction" type="button" onClick={onGenerateImage} disabled={imageGenerationPending || coverage === 0}>
              {imageGenerationPending ? "正在生成…" : "生成意象图"}
            </button>
          )}
        </div>
      </footer>
    </section>
  );
}

function GeneratedImageCard({
  message,
  imageUrl,
  onDownload,
}: {
  message: ChatMessage;
  imageUrl: string | null | undefined;
  onDownload: (metadata: GeneratedImageMetadata, imageUrl: string) => void;
}) {
  const metadata = message.generatedImage;
  if (!metadata) return null;
  return (
    <section className="generatedImageMessage" aria-label="AI 生成情绪意象图">
      <header>
        <div><span>AI 生成意象</span><strong>{generatedImageStyleLabels[metadata.style]}</strong></div>
        <b>{metadata.model}</b>
      </header>
      {imageUrl ? (
        // Blob URLs come from the device-local IndexedDB asset store and cannot use next/image.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={`根据 ${metadata.selectedCodes.map((item) => item.label).join("、")} 生成的情绪意象图`} />
      ) : imageUrl === null ? (
        <div className="generatedImageMissing" role="status">本机图片资产已缺失，当前不会用外部临时地址替代。</div>
      ) : (
        <div className="generatedImageMissing" role="status">正在从本机资产库读取图片…</div>
      )}
      <div className="generatedImagePalette" aria-label="生成使用的颜色和编码">
        {metadata.selectedCodes.map((item) => (
          <span key={item.code} title={`${item.code} ${item.label}`}><i style={{ background: item.hex }} />{item.label} · {item.code}</span>
        ))}
      </div>
      <footer>
        <span>{new Date(metadata.createdAt).toLocaleString("zh-CN")} · {metadata.totalTokens.toLocaleString("zh-CN")} tokens · 不是诊断</span>
        <button type="button" disabled={!imageUrl} onClick={() => imageUrl && onDownload(metadata, imageUrl)}>下载原图</button>
      </footer>
    </section>
  );
}

function ConversationTranscript({
  messages,
  preferences,
  imageUrls,
  onInspectCanvas,
  onDownloadCanvas,
  onGenerateImage,
  imageGenerationPending = false,
  onDownloadImage,
  endRef,
  exportMode = false,
  inlineAfterMessageId,
  inlineContent,
  children,
}: {
  messages: ChatMessage[];
  preferences: UserPreferences;
  imageUrls: Record<string, string | null>;
  onInspectCanvas: (layer: LayerId, item: CanvasItem) => void;
  onDownloadCanvas: () => void;
  onGenerateImage?: () => void;
  imageGenerationPending?: boolean;
  onDownloadImage: (metadata: GeneratedImageMetadata, imageUrl: string) => void;
  endRef?: RefObject<HTMLDivElement | null>;
  exportMode?: boolean;
  inlineAfterMessageId?: string;
  inlineContent?: ReactNode;
  children?: ReactNode;
}) {
  const latestCanvasMessageId = messages.findLast((message) => message.kind === "canvas")?.id;
  return (
    <div className={`messageList${exportMode ? " conversationExportMessages" : ""}`} aria-live={exportMode ? "off" : "polite"}>
      {messages.map((message) => (
        <Fragment key={message.id}>
        <article className={`message message-${message.role}${message.kind === "canvas" ? " message-canvas" : ""}${message.kind === "canvas_event" ? " message-canvas-event" : ""}${message.kind === "image" ? " message-image" : ""}${message.speaker === "safety_supervisor" ? " message-safety" : ""}`} data-message-id={message.id}>
          <ChatAvatar role={message.role} speaker={message.speaker} />
          <div className="messageBody">
            <span className="messageName">
              <span>{message.role === "assistant" ? (message.speaker === "safety_supervisor" ? "安全督察" : consultantPersonaLabels[preferences.style.preset]) : "我"}</span>
              {message.sentAt && <time dateTime={message.sentAt}>{formatMessageTime(message.sentAt)}</time>}
            </span>
            <div className="messageBubble">
              {message.kind === "canvas"
                ? <CanvasChatSnapshot
                    message={message}
                    onInspect={onInspectCanvas}
                    onDownload={onDownloadCanvas}
                    onGenerateImage={!exportMode && message.id === latestCanvasMessageId ? onGenerateImage : undefined}
                    imageGenerationPending={imageGenerationPending}
                  />
                : message.kind === "canvas_event"
                  ? <div className="canvasRevisionMessage"><strong>画布修订</strong><p>{message.content}</p></div>
                  : message.kind === "image"
                    ? <GeneratedImageCard
                        message={message}
                        imageUrl={message.generatedImage ? imageUrls[message.generatedImage.assetId] : null}
                        onDownload={onDownloadImage}
                      />
                    : <>
                        {message.summaryStatus === "outdated" && <span className="outdatedSummaryBadge">依据旧版画布</span>}
                        <MessageContent content={message.content} />
                      </>}
            </div>
          </div>
        </article>
        {message.id === inlineAfterMessageId && inlineContent}
        </Fragment>
      ))}
      {children}
      {endRef && <div ref={endRef} />}
    </div>
  );
}

function CanvasRecordDetail({
  layer,
  item,
  inquiryActive,
  readOnly = false,
  onBack,
  onConfirm,
  onDiscuss,
  onDelete,
}: {
  layer: LayerId;
  item: CanvasItem;
  inquiryActive: boolean;
  readOnly?: boolean;
  onBack: () => void;
  onConfirm: () => void;
  onDiscuss: () => void;
  onDelete: () => void;
}) {
  const entry = entryByCode.get(item.code);
  if (!entry) return null;
  const references = entry.references.map((reference) => theoryReferences[reference]).filter(Boolean);
  const confidenceLabel = item.confidence === "high"
    ? "较充分"
    : item.confidence === "medium" ? "部分匹配" : "未经过自我理解助手匹配";
  return (
    <div className="canvasRecordDetail">
      <button className="detailBack" type="button" onClick={onBack}>返回全部编码</button>
      <header>
        <i style={{ backgroundColor: entry.hex }} />
        <div><code>{item.code}</code><h3>{entry.label}</h3></div>
      </header>
      <div className="recordBadges">
        <span className={`relationBadge relation-${item.relation}`}>{canvasRelationDisplayLabel(layer, item.relation)}</span>
        <span>{canvasStatusLabels[item.status]}</span>
        <span>理论匹配：{confidenceLabel}</span>
      </div>

      <section>
        <h4>实际记录</h4>
        <p>{canvasItemDisplayEvidence(item)}</p>
      </section>
      <section>
        <h4>用户原话证据</h4>
        {item.evidenceQuotes.length
          ? item.evidenceQuotes.map((quote, index) => <blockquote key={`${item.id}-quote-${index}`}>{quote}</blockquote>)
          : <p className="detailEmpty">这条记录没有单独保存原话摘录。</p>}
        <small className="immutableEvidenceNote">原话作为对话证据保留，不会在画布详情中改写。</small>
      </section>
      <section>
        <h4>理论描述</h4>
        <p>{entry.definition}</p>
        <dl>
          <div><dt>元含义</dt><dd>{entry.coreMeaning}</dd></div>
          <div><dt>相近项边界</dt><dd>{entry.boundary}</dd></div>
          <div><dt>本层选择规则</dt><dd>{layerTheoryRules[layer].selectionRule}</dd></div>
        </dl>
      </section>
      <section>
        <h4>理论选择根据</h4>
        <p>{item.rationale || (item.source === "user" ? "这项由你直接选择，尚未经过自我理解助手的理论匹配。" : "没有单独保存选择理由。")}</p>
      </section>
      {references.length > 0 && <small className="recordReferences">理论来源：{references.slice(0, 3).join("；")}</small>}
      {readOnly ? (
        <p className="recordReadOnlyNote">固定案例仅展示证据、编码与修正结果；不会写入你的工作区。</p>
      ) : (
        <div className="recordDetailActions">
          {item.status !== "user_confirmed" && <button type="button" onClick={onConfirm}>确认记录</button>}
          <button className="discussRecordAction" type="button" onClick={onDiscuss}>
            {inquiryActive ? "返回对话继续探讨" : "对此有疑问，继续谈"}
          </button>
          <button className="dangerAction" type="button" onClick={onDelete}>撤下记录</button>
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const [firstVisitDemo, setFirstVisitDemo] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>(firstVisitDemoMessages);
  const [input, setInput] = useState("");
  const [canvas, setCanvas] = useState<EmotionCanvas>(firstVisitDemoCanvas);
  const [preferences, setPreferences] = useState<UserPreferences>(firstVisitDemoPreferences);
  const [conversationState, setConversationState] = useState<ConversationState>(() => createConversationState());
  const [supervisionCheckpoint, setSupervisionCheckpoint] = useState<SupervisionCheckpoint | null>(null);
  const [supervisionStatus, setSupervisionStatus] = useState<ConversationThread["supervisionStatus"]>("idle");
  const [investigationWorksheet, setInvestigationWorksheet] = useState<InvestigationWorksheet>(
    () => createInvestigationWorksheet("assessment-default"),
  );
  const [userTurnCount, setUserTurnCount] = useState(0);
  const [sessionComplete, setSessionComplete] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [responsePhase, setResponsePhase] = useState<ResponsePhase>("idle");
  const [responseStartedAt, setResponseStartedAt] = useState<number | null>(null);
  const [atmosphere, setAtmosphere] = useState<ConversationAtmosphereState>(
    createConversationAtmosphereState,
  );
  const [atmosphereInspectorOpen, setAtmosphereInspectorOpen] = useState(false);
  const [atmospherePendingEventIds, setAtmospherePendingEventIds] = useState<string[]>([]);
  const [atmosphereMotion, setAtmosphereMotion] = useState<AtmosphereMotionPreference>("gentle");
  const [showConvergenceActions, setShowConvergenceActions] = useState(false);
  const [consultantInteraction, setConsultantInteraction] = useState<ConsultantInteraction | null>(null);
  const [failedCanvasCommand, setFailedCanvasCommand] = useState<"checkpoint" | "finish" | "inquiry" | null>(null);
  const [canvasHistory, setCanvasHistory] = useState<CanvasHistoryItem[]>([]);
  const [canvasTombstones, setCanvasTombstones] = useState<CanvasTombstone[]>([]);
  const [canvasInquiry, setCanvasInquiry] = useState<CanvasInquiry | null>(null);
  const [canvasInspectorOpen, setCanvasInspectorOpen] = useState(false);
  const [canvasInspectorTab, setCanvasInspectorTab] = useState<"current" | "history">("current");
  const [selectedCanvasRecord, setSelectedCanvasRecord] = useState<{ layer: LayerId; code: string } | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"pdf" | "png" | "json">("pdf");
  const [exportDetails, setExportDetails] = useState(true);
  const [exportHistory, setExportHistory] = useState(false);
  const [exportSummary, setExportSummary] = useState(false);
  const [exportGeneratedImage, setExportGeneratedImage] = useState(false);
  const [conversationExportOpen, setConversationExportOpen] = useState(false);
  const [conversationExportRendering, setConversationExportRendering] = useState(false);
  const [conversationExportMirrorOpen, setConversationExportMirrorOpen] = useState(false);
  const [imageGenerationDialogOpen, setImageGenerationDialogOpen] = useState(false);
  const [imageGenerationStyle, setImageGenerationStyle] = useState<GeneratedImageStyle>("abstract");
  const [imageGenerationSelections, setImageGenerationSelections] = useState<string[]>([]);
  const [imageGenerationPending, setImageGenerationPending] = useState(false);
  const [generatedImageUrls, setGeneratedImageUrls] = useState<Record<string, string | null>>({});
  const [imageGenerationState, setImageGenerationState] = useState<ImageGenerationClientState>({
    checked: false,
    configured: false,
    enabled: false,
    usage: { attempts: 0, successes: 0, unknown: 0, totalTokens: 0, dailyLimit: 10, warningAt: 8 },
  });
  const [unseenCanvasUpdates, setUnseenCanvasUpdates] = useState(0);
  const [apiState, setApiState] = useState<ApiState>({
    checked: false,
    configured: false,
    model: "deepseek-v4-flash",
  });
  const [notice, setNotice] = useState("每个对话都有独立画布与上下文");
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState("assessment-default");
  const [conversationWorkspace, setConversationWorkspace] = useState<ConversationWorkspace>(
    createConversationWorkspace,
  );
  const messageEndRef = useRef<HTMLDivElement>(null);
  const conversationExportRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const conversationWorkspaceRef = useRef<ConversationWorkspace>(conversationWorkspace);
  const activeConversationIdRef = useRef(activeConversationId);
  const activeAtmosphereRef = useRef(atmosphere);
  const sendingRef = useRef(false);
  const automaticCanvasUpdatesRef = useRef<Set<string>>(new Set());
  const canvasInquiryUpdateRunnerRef = useRef<(trigger: "agreement" | "user_end") => void>(() => undefined);
  const startedTurnNumbersRef = useRef<Record<string, number>>({});
  const atmosphereRequestControllersRef = useRef<Record<string, AbortController>>({});
  const responseSettleTimerRef = useRef<number | null>(null);
  const responsePhaseRef = useRef<ResponsePhase>("idle");

  useEffect(() => {
    activeAtmosphereRef.current = atmosphere;
  }, [atmosphere]);

  function setResponseStage(phase: ResponsePhase) {
    responsePhaseRef.current = phase;
    setResponsePhase(phase);
  }

  useEffect(() => () => {
    Object.values(atmosphereRequestControllersRef.current).forEach((controller) => controller.abort());
    if (responseSettleTimerRef.current !== null) window.clearTimeout(responseSettleTimerRef.current);
  }, []);

  const conversationThreads = useMemo(() => {
    return conversationWorkspace.order
      .map((id) => conversationWorkspace.threads[id])
      .filter((thread): thread is ConversationThread => Boolean(thread) && thread.mode === "assessment")
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }, [conversationWorkspace]);

  const activeThread = conversationWorkspace.threads[activeConversationId];
  const latestAssistantSpeaker = useMemo(
    () => [...messages].reverse().find((message) => message.role === "assistant")?.speaker ?? "consultant",
    [messages],
  );
  const safetySupervisorVisible = conversationState.safety.supervisorActive || latestAssistantSpeaker === "safety_supervisor";

  function installConversationWorkspace(workspace: ConversationWorkspace) {
    conversationWorkspaceRef.current = workspace;
    setConversationWorkspace(workspace);
  }

  function captureActiveThread(): ConversationThread | null {
    const existing = conversationWorkspaceRef.current.threads[activeConversationId];
    if (!existing) return null;
    return {
      ...existing,
      messages,
      input,
      userTurnCount,
      sessionComplete,
      conversationState,
      consultantInteraction,
      supervisionCheckpoint,
      supervisionStatus,
      investigationWorksheet,
      canvasInquiry,
      canvas,
      canvasHistory,
      canvasTombstones,
      atmosphere,
      preferences,
      updatedAt: new Date().toISOString(),
    };
  }

  function commitActiveThread() {
    const thread = captureActiveThread();
    if (!thread) return conversationWorkspaceRef.current;
    const workspace = conversationWorkspaceRef.current;
    const nextWorkspace = {
      ...workspace,
      threads: { ...workspace.threads, [thread.id]: thread },
      activeByMode: { ...workspace.activeByMode, [thread.mode]: thread.id },
    };
    installConversationWorkspace(nextWorkspace);
    return nextWorkspace;
  }

  function loadConversationThread(thread: ConversationThread) {
    activeConversationIdRef.current = thread.id;
    setActiveConversationId(thread.id);
    setMessages(thread.messages);
    setInput(thread.input);
    setUserTurnCount(thread.userTurnCount);
    setSessionComplete(thread.sessionComplete);
    setConversationState(thread.conversationState);
    setConsultantInteraction(thread.consultantInteraction);
    setSupervisionCheckpoint(thread.supervisionCheckpoint);
    setSupervisionStatus(thread.supervisionStatus);
    setInvestigationWorksheet(thread.investigationWorksheet);
    setCanvasInquiry(thread.canvasInquiry);
    setCanvas(thread.canvas);
    setCanvasHistory(thread.canvasHistory);
    setCanvasTombstones(thread.canvasTombstones);
    activeAtmosphereRef.current = thread.atmosphere;
    setAtmosphere(thread.atmosphere);
    setAtmosphereInspectorOpen(false);
    setPreferences(thread.preferences);
    setCanvasInspectorOpen(false);
    setSelectedCanvasRecord(null);
    setShowConvergenceActions(thread.consultantInteraction?.type === "closure_offer");
  }

  const selectedCount = useMemo(
    () => layerIds.reduce((total, layer) => total + canvas[layer].length, 0),
    [canvas],
  );
  const coverage = useMemo(
    () => layerIds.filter((layer) => canvas[layer].length > 0).length,
    [canvas],
  );
  const selectedCanvasItem = useMemo(() => {
    if (!selectedCanvasRecord) return null;
    return canvas[selectedCanvasRecord.layer].find((item) => item.code === selectedCanvasRecord.code) ?? null;
  }, [canvas, selectedCanvasRecord]);
  const generatedAssetIds = useMemo(() => messages.flatMap((message) =>
    message.kind === "image" && message.generatedImage ? [message.generatedImage.assetId] : []), [messages]);
  const generatedAssetKey = generatedAssetIds.join("|");
  const latestGeneratedImage = useMemo(() =>
    messages.findLast((message) => message.kind === "image" && Boolean(message.generatedImage))?.generatedImage,
  [messages]);
  const latestGeneratedImageUrl = latestGeneratedImage
    ? generatedImageUrls[latestGeneratedImage.assetId]
    : undefined;
  const imageGenerationCandidates = useMemo(() => layerIds.flatMap((layer) =>
    canvas[layer].filter((item) => item.status !== "user_rejected").map((item) => ({ layer, item }))), [canvas]);

  async function refreshImageGenerationState() {
    try {
      const response = await fetch("/api/image-generation/config", { cache: "no-store" });
      const body = await response.json().catch(() => ({})) as Partial<ImageGenerationClientState>;
      if (!response.ok || !body.usage) throw new Error("image_generation_status_unavailable");
      setImageGenerationState({
        checked: true,
        configured: Boolean(body.configured),
        enabled: Boolean(body.enabled),
        usage: body.usage,
      });
    } catch {
      setImageGenerationState((current) => ({ ...current, checked: true, configured: false, enabled: false }));
    }
  }

  useEffect(() => {
    const storedMotion = window.localStorage.getItem(atmosphereMotionStorageKey);
    const restoredMotion = storedMotion === "full" || storedMotion === "gentle" || storedMotion === "off"
      ? storedMotion
      : "gentle";
    queueMicrotask(() => setAtmosphereMotion(restoredMotion));
    window.localStorage.removeItem("moodlens-review-mode-v1");
    const currentStoredWorkspace = window.localStorage.getItem(workspaceStorageKey);
    const previousStoredWorkspace = currentStoredWorkspace
      ? null
      : window.localStorage.getItem(v12WorkspaceStorageKey) ??
        window.localStorage.getItem(v11WorkspaceStorageKey) ??
        window.localStorage.getItem(immediatePreviousWorkspaceStorageKey) ??
        window.localStorage.getItem(previousWorkspaceStorageKey) ??
        window.localStorage.getItem(olderWorkspaceStorageKey) ??
        window.localStorage.getItem(oldestWorkspaceStorageKey);
    const storedWorkspace = currentStoredWorkspace ?? previousStoredWorkspace;
    if (storedWorkspace) {
      try {
        const saved = JSON.parse(storedWorkspace) as Record<string, unknown>;
        const workspace = sanitizeConversationWorkspace(saved.workspace);
        const requestedId = typeof saved.activeConversationId === "string"
          ? saved.activeConversationId
          : workspace.activeByMode.assessment;
        const activeId = workspace.threads[requestedId]
          ? requestedId
          : workspace.activeByMode.assessment;
        const thread = workspace.threads[activeId];
        conversationWorkspaceRef.current = workspace;
        queueMicrotask(() => {
          setFirstVisitDemo(false);
          setConversationWorkspace(workspace);
          loadConversationThread(thread);
          setWorkspaceHydrated(true);
          setNotice(previousStoredWorkspace
             ? "旧工作区已迁移；画布词条现在可以回到原对话继续探讨"
            : "已恢复当前对话；其他对话保持独立");
        });
      } catch {
        window.localStorage.removeItem(workspaceStorageKey);
        queueMicrotask(() => setWorkspaceHydrated(true));
      }
    } else {
      const legacyStored = window.localStorage.getItem(legacyWorkspaceStorageKey);
      if (legacyStored) {
        try {
          const legacy = JSON.parse(legacyStored) as Record<string, unknown>;
          const legacyPreferences = sanitizePreferences(
            JSON.parse(window.localStorage.getItem(legacyPreferenceStorageKey) || "{}"),
          );
          const migrated = migrateLegacyWorkspace(legacy, legacyPreferences);
          conversationWorkspaceRef.current = migrated.workspace;
          const thread = migrated.workspace.threads[migrated.activeConversationId];
          queueMicrotask(() => {
            setFirstVisitDemo(false);
            setConversationWorkspace(migrated.workspace);
            loadConversationThread(thread);
            setWorkspaceHydrated(true);
            setNotice("旧工作区已迁移为相互隔离的对话线程");
          });
        } catch {
          queueMicrotask(() => setWorkspaceHydrated(true));
        }
      } else {
        queueMicrotask(() => setWorkspaceHydrated(true));
      }
    }

    getConsultantStatus()
      .then((state) => setApiState({ ...state, checked: true }))
      .catch(() => setApiState((current) => ({ ...current, checked: true })));
    queueMicrotask(() => void refreshImageGenerationState());
  }, []);

  useEffect(() => {
    window.localStorage.setItem(atmosphereMotionStorageKey, atmosphereMotion);
  }, [atmosphereMotion]);

  useEffect(() => {
    if (!workspaceHydrated || firstVisitDemo) return;
    const existing = conversationWorkspace.threads[activeConversationId];
    if (!existing) return;
    const thread: ConversationThread = {
      ...existing,
      messages,
      input,
      userTurnCount,
      sessionComplete,
      conversationState,
      consultantInteraction,
      supervisionCheckpoint,
      supervisionStatus,
      investigationWorksheet,
      canvasInquiry,
      canvas,
      canvasHistory,
      canvasTombstones,
      atmosphere,
      preferences,
      updatedAt: new Date().toISOString(),
    };
    const workspace: ConversationWorkspace = {
      ...conversationWorkspace,
      threads: { ...conversationWorkspace.threads, [thread.id]: thread },
      activeByMode: { ...conversationWorkspace.activeByMode, [thread.mode]: thread.id },
    };
    conversationWorkspaceRef.current = workspace;
    const saveTimer = window.setTimeout(() => {
      window.localStorage.setItem(
        workspaceStorageKey,
        JSON.stringify({
          version: 13,
          activeConversationId,
          workspace,
        }),
      );
      supersededWorkspaceStorageKeys.forEach((key) => window.localStorage.removeItem(key));
    }, 120);
    return () => window.clearTimeout(saveTimer);
  }, [
    workspaceHydrated,
    firstVisitDemo,
    canvas,
    canvasHistory,
    canvasTombstones,
    atmosphere,
    messages,
    input,
    userTurnCount,
    sessionComplete,
    conversationState,
    consultantInteraction,
    supervisionCheckpoint,
    supervisionStatus,
    investigationWorksheet,
    canvasInquiry,
    preferences,
    activeConversationId,
    conversationWorkspace,
  ]);

  useEffect(() => {
    let active = true;
    const objectUrls: string[] = [];
    if (!generatedAssetIds.length) {
      queueMicrotask(() => active && setGeneratedImageUrls({}));
      return () => { active = false; };
    }
    void Promise.all(generatedAssetIds.map(async (assetId) => {
      try {
        const asset = await readGeneratedImageAsset(assetId);
        if (!asset) return [assetId, null] as const;
        const url = URL.createObjectURL(asset.blob);
        objectUrls.push(url);
        return [assetId, url] as const;
      } catch {
        return [assetId, null] as const;
      }
    })).then((entries) => {
      if (active) setGeneratedImageUrls(Object.fromEntries(entries));
    });
    return () => {
      active = false;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [generatedAssetIds, generatedAssetKey]);

  useEffect(() => {
    if (messages[0]?.id === "first-visit-demo-welcome") return;
    messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, isSending, showConvergenceActions, consultantInteraction]);

  useEffect(() => {
    if (!canvasInspectorOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setCanvasInspectorOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [canvasInspectorOpen]);

  function updatePreferences(patch: Partial<UserPreferences>) {
    setPreferences((current) => current.style.locked ? current : ({ ...current, ...patch }));
  }

  function selectConsultantPersona(preset: ConsultantPersonaId) {
    setPreferences((current) => current.style.locked
      ? current
      : { ...current, style: styleSnapshotForPreset(preset, false) });
  }

  function updateConsultantStyle(patch: Partial<ConsultantStyleProfile>) {
    setPreferences((current) => ({
      ...current,
      style: updateConsultantStyleSnapshot(current.style, patch),
    }));
  }

  function startAssessmentConversation() {
    if (preferences.style.locked || isSending) return;
    const lockedStyle = { ...preferences.style, locked: true };
    setPreferences((current) => ({ ...current, style: lockedStyle }));
    setMessages(assessmentWelcome.map((message) => ({
      ...message,
      id: makeId("assessment-welcome"),
      sentAt: new Date().toISOString(),
      speaker: "consultant" as const,
    })));
    setNotice(`已使用“${consultantPersonaLabels[lockedStyle.preset]}”开始；本次对话中的人格保持不变`);
  }

  function recordCanvasEvents(events: Array<{
    label: string;
    detail: string;
    operation?: CanvasHistoryItem["operation"];
    layer?: LayerId;
    code?: string;
    before?: CanvasItem;
    after?: CanvasItem;
  }>) {
    if (!events.length) return;
    const createdAt = new Date().toISOString();
    const historyItems = events.map((event) => ({
      id: makeId("history"),
      label: event.label,
      detail: event.detail,
      createdAt,
      operation: event.operation ?? "system_update",
      layer: event.layer,
      code: event.code,
      before: event.before,
      after: event.after,
    }));
    setCanvasHistory((current) => [...historyItems, ...current].slice(0, 60));
    if (!canvasInspectorOpen) {
      setUnseenCanvasUpdates((current) => current + historyItems.length);
    }
  }

  function openCanvasInspector(tab: "current" | "history" = "current") {
    setAtmosphereInspectorOpen(false);
    setCanvasInspectorTab(tab);
    setCanvasInspectorOpen(true);
    setUnseenCanvasUpdates(0);
  }

  function openAtmosphereInspector() {
    setCanvasInspectorOpen(false);
    setSelectedCanvasRecord(null);
    setAtmosphereInspectorOpen(true);
  }

  function inspectCanvasItem(layer: LayerId, item: CanvasItem) {
    setSelectedCanvasRecord({ layer, code: item.code });
    openCanvasInspector("current");
  }

  function beginCanvasInquiry(layer: LayerId, item: CanvasItem) {
    if (conversationState.safety.supervisorPhase === "close") {
      setNotice("安全流程已经关闭这段对话，不能在其中恢复普通咨询");
      return;
    }
    if (activeThread?.mode !== "assessment") {
      setNotice("编码探讨需要回到产生这份画布的自我理解对话");
      return;
    }
    const sameInquiry = canvasInquiry?.layer === layer && canvasInquiry.code === item.code;
    setCanvasInquiry(sameInquiry ? canvasInquiry : createCanvasInquiry(layer, item, userTurnCount));
    setSessionComplete(false);
    setShowConvergenceActions(false);
    setConsultantInteraction(null);
    setCanvasInspectorOpen(false);
    setSelectedCanvasRecord(null);
    setNotice(`已回到原对话，接下来只集中讨论“${entryByCode.get(item.code)?.label || item.code}”这条理解`);
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  function appendCanvasRevisionMessage(content: string) {
    setMessages((current) => [
      ...current.map((message) => (
        message.kind === "summary" || /^【(?:最终整理|此时此刻的完整描述)/.test(message.content)
          ? { ...message, summaryStatus: "outdated" as const }
          : message
      )),
      {
        id: makeId("canvas-event"),
        role: "assistant" as const,
        kind: "canvas_event" as const,
        content,
        sentAt: new Date().toISOString(),
        speaker: "consultant" as const,
      },
    ]);
  }

  function syncLatestCanvasMessage(nextCanvas: EmotionCanvas) {
    setMessages((current) => {
      const latestCanvasIndex = current.findLastIndex((message) => message.kind === "canvas");
      if (latestCanvasIndex < 0) return current;
      return current.map((message, index) => index === latestCanvasIndex
        ? {
            ...message,
            content: "当前六层编码画布 · 已由你修订",
            canvasSnapshot: nextCanvas,
            canvasStatus: layerIds.some((layer) => nextCanvas[layer].length) ? "ready" as const : "empty" as const,
          }
        : message);
    });
  }

  function updateCanvasItem(
    layer: LayerId,
    code: string,
    patch: Partial<Pick<CanvasItem, "relation" | "status" | "userNote" | "evidence" | "evidenceQuotes">>,
    historyDetail: string,
  ) {
    const now = new Date().toISOString();
    const before = canvas[layer].find((item) => item.code === code);
    const nextCanvas: EmotionCanvas = {
      ...canvas,
      [layer]: canvas[layer].map((item) => item.code === code
        ? { ...item, ...patch, source: "user" as const, updatedAt: now }
        : item),
    };
    setCanvas(nextCanvas);
    syncLatestCanvasMessage(nextCanvas);
    const entry = entryByCode.get(code);
    const after = nextCanvas[layer].find((item) => item.code === code);
    recordCanvasEvents([{
      label: "你修正了画布",
      detail: historyDetail,
      operation: patch.status === "user_confirmed" ? "confirm" : "correct",
      layer,
      code,
      before,
      after,
    }]);
    appendCanvasRevisionMessage(
      `画布记录已更新：${code} ${entry?.label || code}，${historyDetail}。此前生成的整理仍保留，但需要按当前画布重新生成。`,
    );
  }

  function confirmCanvasItem(layer: LayerId, item: CanvasItem) {
    updateCanvasItem(
      layer,
      item.code,
      { status: "user_confirmed" },
      `确认 ${canvasRelationDisplayLabel(layer, item.relation)} · ${entryByCode.get(item.code)?.label || item.code}`,
    );
    setNotice("这条记录已确认；后续自我理解助手会使用确认后的画布");
  }

  function switchConversation(threadId: string) {
    if (threadId === activeConversationId || isSending) return;
    const workspace = commitActiveThread();
    const thread = workspace.threads[threadId];
    if (!thread) return;
    const nextWorkspace = {
      ...workspace,
      activeByMode: { ...workspace.activeByMode, [thread.mode]: thread.id },
    };
    installConversationWorkspace(nextWorkspace);
    loadConversationThread(thread);
    setNotice("已切换对话；上下文、画布和交流设定均来自这一对话");
  }

  function createNewConversation() {
    if (isSending) return;
    const workspace = commitActiveThread();
    const id = makeId("conversation");
    const thread = createConversationThread(id);
    const nextWorkspace: ConversationWorkspace = {
      threads: { ...workspace.threads, [id]: thread },
      order: [...workspace.order, id].slice(-30),
      activeByMode: { assessment: id },
    };
    installConversationWorkspace(nextWorkspace);
    loadConversationThread(thread);
    setNotice("已新建空白对话；不会读取其他对话的消息、画布或总结");
  }

  function startOwnConversation() {
    if (isSending) return;
    const workspace = createConversationWorkspace();
    const threadId = workspace.activeByMode.assessment;
    const baseThread = workspace.threads[threadId];
    const now = new Date().toISOString();
    const thread: ConversationThread = {
      ...baseThread,
      title: formatConversationTitle(now),
      createdAt: now,
      updatedAt: now,
      messages: assessmentWelcome.map((message) => ({
        ...message,
        id: makeId("assessment-welcome"),
        sentAt: now,
        speaker: "consultant" as const,
      })),
      preferences: {
        ...defaultPreferences,
        style: createConsultantStyleSnapshot("calm_analyst", true),
      },
    };
    const nextWorkspace: ConversationWorkspace = {
      ...workspace,
      threads: { [thread.id]: thread },
    };
    setFirstVisitDemo(false);
    installConversationWorkspace(nextWorkspace);
    loadConversationThread(thread);
    setNotice("已进入你的独立对话；固定案例没有写入工作区");
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  function showFirstVisitDemoCanvas() {
    document.querySelector(`[data-message-id="${firstVisitDemoCanvasMessageId}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function deleteActiveConversation() {
    if (isSending || !activeThread) return;
    if (!window.confirm(`删除“${activeThread.title}”及其本地上下文？此操作无法撤销。`)) return;
    const deletedConversationId = activeThread.id;
    const deletedImageAssetIds = activeThread.messages.flatMap((message) =>
      message.kind === "image" && message.generatedImage ? [message.generatedImage.assetId] : []);
    Object.entries(atmosphereRequestControllersRef.current).forEach(([eventId, controller]) => {
      if (!eventId.startsWith(`${deletedConversationId}:`)) return;
      controller.abort();
      delete atmosphereRequestControllersRef.current[eventId];
    });
    delete startedTurnNumbersRef.current[deletedConversationId];
    const deleteDebugLogs = window.confirm("同时删除这个对话的运行日志？\n\n选择“确定”删除日志；选择“取消”仅删除正式对话。");
    const workspace = commitActiveThread();
    const remainingIds = workspace.order.filter((id) => id !== activeThread.id);
    const remainingSameMode = remainingIds.filter((id) => workspace.threads[id]?.mode === activeThread.mode);
    let replacement = remainingSameMode.at(-1)
      ? workspace.threads[remainingSameMode.at(-1)!]
      : null;
    const threads = { ...workspace.threads };
    delete threads[activeThread.id];
    if (!replacement) {
      replacement = createConversationThread(makeId("conversation"));
      threads[replacement.id] = replacement;
      remainingIds.push(replacement.id);
    }
    const nextWorkspace: ConversationWorkspace = {
      threads,
      order: remainingIds,
      activeByMode: { ...workspace.activeByMode, [activeThread.mode]: replacement.id },
    };
    installConversationWorkspace(nextWorkspace);
    loadConversationThread(replacement);
    if (deleteDebugLogs) void deleteConversationDebugLogs(deletedConversationId);
    if (deletedImageAssetIds.length) void deleteGeneratedImageAssets(deletedImageAssetIds);
    setNotice(deleteDebugLogs
      ? "该对话、上下文及关联运行日志已从本机删除"
      : "该对话及上下文已删除；运行日志仍保留");
  }

  function applyAtmosphereToConversation(conversationId: string, event: AtmosphereEvent) {
    const workspace = conversationWorkspaceRef.current;
    const target = workspace.threads[conversationId];
    if (!target || event.conversationId !== conversationId) return;
    const base = activeConversationIdRef.current === conversationId
      ? activeAtmosphereRef.current
      : target.atmosphere;
    const nextAtmosphere = applyAtmosphereEvent(base, event);
    if (nextAtmosphere === base) return;
    const nextThread = { ...target, atmosphere: nextAtmosphere, updatedAt: new Date().toISOString() };
    installConversationWorkspace({
      ...workspace,
      threads: { ...workspace.threads, [conversationId]: nextThread },
    });
    if (activeConversationIdRef.current === conversationId) {
      activeAtmosphereRef.current = nextAtmosphere;
      setAtmosphere(nextAtmosphere);
    }
  }

  function recordAtmosphereDegradation(
    conversationId: string,
    diagnostic: Parameters<typeof recordAtmosphereRequestDiagnostic>[1],
  ) {
    const workspace = conversationWorkspaceRef.current;
    const target = workspace.threads[conversationId];
    if (!target) return;
    const base = activeConversationIdRef.current === conversationId
      ? activeAtmosphereRef.current
      : target.atmosphere;
    const nextAtmosphere = recordAtmosphereRequestDiagnostic(base, diagnostic);
    installConversationWorkspace({
      ...workspace,
      threads: {
        ...workspace.threads,
        [conversationId]: { ...target, atmosphere: nextAtmosphere, updatedAt: diagnostic.recordedAt },
      },
    });
    if (activeConversationIdRef.current === conversationId) {
      activeAtmosphereRef.current = nextAtmosphere;
      setAtmosphere(nextAtmosphere);
    }
  }

  function observeAtmosphere(input: {
    mode: AtmosphereObservationMode;
    conversationId: string;
    turnId: string;
    turnNumber: number;
    currentUserTurn?: { content: string; sentAt: string };
    conversationWindow: ChatMessage[];
    worksheet: InvestigationWorksheet;
    canvas: EmotionCanvas;
    closureSnapshot?: {
      fullUserEvidence: Array<{ turnId: string; quote: string }>;
      finalCanvasRevision: number;
    };
  }) {
    const target = conversationWorkspaceRef.current.threads[input.conversationId];
    const sourceAtmosphere = activeConversationIdRef.current === input.conversationId
      ? activeAtmosphereRef.current
      : target?.atmosphere ?? createConversationAtmosphereState();
    const packet = buildAtmosphereObservationPacket({
      ...input,
      conversationWindow: input.conversationWindow.flatMap((message) =>
        message.kind === "canvas" || message.kind === "canvas_event" || message.kind === "image"
          ? []
          : [{
              id: message.id,
              role: message.role,
              content: message.content,
              sentAt: message.sentAt,
            }],
      ),
      recentEvents: sourceAtmosphere.events,
    });
    const controller = new AbortController();
    atmosphereRequestControllersRef.current[packet.eventId]?.abort();
    atmosphereRequestControllersRef.current[packet.eventId] = controller;
    setAtmospherePendingEventIds((current) => [...new Set([...current, packet.eventId])]);
    const requestStartedAt = Date.now();
    const runtimeRecordId = `${input.conversationId}:${input.turnId}`;
    void patchRuntimeEventsWithRetry(runtimeRecordId, [atmosphereRuntimeEvent("atmosphere_agent", {
      id: "atmosphere:agent",
      sequence: 40,
      lane: "async",
      status: "running",
      operation: `执行${input.mode === "user_turn" ? "用户轮" : input.mode === "closure" ? "结束轮" : "画布提交"}氛围观察`,
      detail: "旁路请求已启动，不阻塞咨询师主回复，也不能修改正式画布。",
      startedAt: new Date(requestStartedAt).toISOString(),
      reads: ["用户证据", "工作表与画布只读快照", "近期氛围事件"],
      writes: ["候选 Atmosphere Event"],
      evidence: [`eventId · ${packet.eventId}`, `mode · ${packet.mode}`],
      evaluationDimensions: ["旁路成功率", "降级率", "延迟", "证据引用完整率"],
    })]);
    void requestAtmosphereObservation(
      packet,
      input.mode === "closure" ? 20_000 : 14_000,
      controller.signal,
    ).then((result) => {
      if (result.event) applyAtmosphereToConversation(input.conversationId, result.event);
      else recordAtmosphereDegradation(input.conversationId, {
        eventId: packet.eventId,
        code: result.code,
        degraded: result.degraded,
        latencyMs: result.diagnostics?.latencyMs ?? Date.now() - requestStartedAt,
        recordedAt: new Date().toISOString(),
      });
      const completedAt = new Date().toISOString();
      const eventStatus = result.degraded ? "degraded" as const : "complete" as const;
      const diagnostics = result.event?.diagnostics ?? result.diagnostics;
      void patchRuntimeEventsWithRetry(runtimeRecordId, [
        atmosphereRuntimeEvent("atmosphere_agent", {
        id: "atmosphere:agent",
        sequence: 40,
        lane: "async",
        status: eventStatus,
        operation: result.event ? "完成独立氛围观察" : "氛围观察降级结束",
        detail: result.event
          ? `决策 ${result.event.decision}；${result.event.signals.length} 条经验证视觉信号。`
          : `没有生成可应用事件；诊断码 ${result.code}。`,
        startedAt: new Date(requestStartedAt).toISOString(),
        completedAt,
        latencyMs: diagnostics?.latencyMs ?? Date.now() - requestStartedAt,
        requestId: diagnostics?.requestId,
        model: result.event?.diagnostics.model,
        reads: ["用户证据", "工作表与画布只读快照", "近期氛围事件"],
        writes: result.event ? ["Verified Atmosphere Event"] : ["降级诊断"],
        evidence: [
          `code · ${result.code}`,
          `decision · ${result.event?.decision ?? "none"}`,
          `signals · ${result.event?.signals.length ?? 0}`,
        ],
        evaluationDimensions: ["旁路成功率", "降级率", "延迟", "证据引用完整率"],
        }),
        atmosphereRuntimeEvent("atmosphere_tools", {
        id: "atmosphere:tools",
        sequence: 41,
        lane: "server",
        status: eventStatus,
        operation: "执行码本查询与事件校验",
        detail: result.event
          ? `工具调用 ${result.event.diagnostics.toolCalls} 次；未查询编码和无效证据不会进入事件。`
          : "工具循环未产出可应用事件，保留诊断而不伪造视觉状态。",
        completedAt,
        reads: ["氛围码本", "Agent 工具参数", "用户引文白名单"],
        writes: result.event ? ["Verified Atmosphere Event"] : ["无正式事件"],
        evidence: [
          `toolCalls · ${result.event?.diagnostics.toolCalls ?? 0}`,
          ...(result.event?.diagnostics.validationWarnings ?? []).slice(0, 3),
        ],
        evaluationDimensions: ["工具循环成功率", "事件拒绝率", "编码越界率"],
        }),
        atmosphereRuntimeEvent("atmosphere_store", {
        id: "atmosphere:store",
        sequence: 42,
        lane: "state",
        status: result.event ? "complete" : "skipped",
        operation: result.event ? "更新独立视觉状态" : "保持上一版氛围状态",
        detail: result.event ? "事件只写入 conversation atmosphere state，不写正式画布或工作表。" : "降级结果没有状态写入。",
        completedAt,
        reads: ["Verified Atmosphere Event", "当前氛围状态"],
        writes: result.event ? ["CSS Visual State", "Atmosphere Inspector"] : ["无"],
        evidence: [`stateWrite · ${result.event ? "applied" : "none"}`],
        evaluationDimensions: ["事件采用率", "旧事件覆盖阻断率", "用户撤下率"],
        }),
      ]);
    }).finally(() => {
      setAtmospherePendingEventIds((current) => current.filter((eventId) => eventId !== packet.eventId));
      if (atmosphereRequestControllersRef.current[packet.eventId] === controller) {
        delete atmosphereRequestControllersRef.current[packet.eventId];
      }
    });
  }

  function dismissActiveAtmosphereSignal(signalId: string) {
    const next = dismissAtmosphereSignal(activeAtmosphereRef.current, signalId);
    activeAtmosphereRef.current = next;
    setAtmosphere(next);
    setNotice("已撤下这条不贴近的环境观察；正式画布没有改变");
  }

  function updateAtmosphereEchoFeedback(feedback: "accepted" | "rejected" | "undecided") {
    const next = setAtmosphereEchoFeedback(activeAtmosphereRef.current, feedback);
    activeAtmosphereRef.current = next;
    setAtmosphere(next);
  }

  async function runTurn(
    text: string,
    options: {
      command?: "start" | "checkpoint" | "finish";
      displayText?: string;
      hideUserMessage?: boolean;
      skipWorksheetUpdate?: boolean;
      canvasInquiryUpdate?: boolean;
    } = {},
  ) {
    const content = text.trim();
    if (!content || sendingRef.current || sessionComplete || !preferences.style.locked) return;
    const turnStartedAt = Date.now();
    if (responseSettleTimerRef.current !== null) {
      window.clearTimeout(responseSettleTimerRef.current);
      responseSettleTimerRef.current = null;
    }
    const command = options.command ?? canvasCommandIntent(content) ?? undefined;
    sendingRef.current = true;
    setFailedCanvasCommand(null);

    const shownContent = options.displayText?.trim() || content;
    const userMessage: ChatMessage = {
      id: makeId("user"),
      role: "user",
      content: shownContent,
      sentAt: new Date().toISOString(),
    };
    const requestMessages = [...messages, userMessage];
    const nextMessages = options.hideUserMessage ? messages : requestMessages;
    const contextMessages = requestMessages.filter(
      (message) => message.kind !== "canvas" && message.kind !== "canvas_event" && message.kind !== "image",
    );
    const nextTurn = command ? userTurnCount : userTurnCount + 1;
    const runtimeTurnNumber = Math.max(
      0,
      contextMessages.filter((message) => message.role === "user").length - (options.hideUserMessage ? 1 : 0),
    );
    startedTurnNumbersRef.current[activeConversationId] = runtimeTurnNumber;
    const currentThread = conversationWorkspaceRef.current.threads[activeConversationId];
    // The latest completed review may contribute one versioned directive to
    // this turn; it never replaces the consultant's coding or persona state.
    const runtimeCheckpoint = supervisionCheckpoint;
    const runtimeConversationState = conversationState;
    const runtimeCanvasInquiry = canvasInquiry;
    const contextPacket = buildConversationContextPacket({
      conversationId: activeConversationId,
      turnId: userMessage.id,
      contextVersion: (currentThread?.contextVersion ?? 1) + 1,
      messages: contextMessages,
      fullHistory: command === "checkpoint" || command === "finish",
      semanticThread: runtimeConversationState.semanticThread,
    });
    setMessages(nextMessages);
    setInput("");
    setIsSending(true);
    setResponseStartedAt(turnStartedAt);
    setResponseStage("received");
    window.setTimeout(() => {
      if (responsePhaseRef.current === "received") setResponseStage("contextualizing");
    }, 280);
    setSupervisionStatus("pending");
    setShowConvergenceActions(false);
    setConsultantInteraction(null);
    setNotice(
      options.canvasInquiryUpdate
        ? `正在根据刚才的一致结果更新“${runtimeCanvasInquiry?.label || "当前词条"}”及关联画布…`
        : command === "finish"
        ? "正在核对证据并生成最终完整描述…"
        : command === "checkpoint"
          ? "正在按当前证据生成阶段完整描述，不会结束对话…"
          : "自我理解助手正在根据六层理论理解这段话…",
    );

    try {
      const turnConversationId = activeConversationId;
      const worksheetUpdate: WorksheetUpdateResult = options.skipWorksheetUpdate
        ? { worksheet: investigationWorksheet }
        : await updateInvestigationWorksheetViaApi({
            conversationId: turnConversationId,
            turnId: userMessage.id,
            turnNumber: runtimeTurnNumber,
            userMessage: content,
            worksheet: investigationWorksheet,
            canvas,
          });
      const nextWorksheet = worksheetUpdate.worksheet;
      setInvestigationWorksheet(nextWorksheet);
      const worksheetThread = conversationWorkspaceRef.current.threads[turnConversationId];
      if (worksheetThread) {
        installConversationWorkspace({
          ...conversationWorkspaceRef.current,
          threads: {
            ...conversationWorkspaceRef.current.threads,
            [turnConversationId]: {
              ...worksheetThread,
              investigationWorksheet: nextWorksheet,
              updatedAt: new Date().toISOString(),
            },
          },
        });
      }
      setResponseStage("forming_response");
      if (!command) {
        observeAtmosphere({
          mode: "user_turn",
          conversationId: turnConversationId,
          turnId: userMessage.id,
          turnNumber: runtimeTurnNumber,
          currentUserTurn: { content, sentAt: userMessage.sentAt! },
          conversationWindow: contextMessages,
          worksheet: nextWorksheet,
          canvas,
        });
      }
      const consultantReadsWorksheet = Boolean(command) || (nextTurn > 0 && nextTurn % 2 === 0);
      const result = await runConversationTurn({
        conversationId: turnConversationId,
        conversationTitle: currentThread?.title || shownContent.slice(0, 42) || "未命名对话",
        turnId: userMessage.id,
        turnNumber: runtimeTurnNumber,
        userMessage: content,
        conversationMessages: contextMessages,
        context: contextPacket,
        conversationStateBefore: runtimeConversationState,
        canvasBefore: canvas,
        previousCheckpoint: runtimeCheckpoint,
        sessionCommand: command ?? "continue",
        worksheetExecution: options.skipWorksheetUpdate
          ? { status: "skipped" }
          : {
              status: worksheetUpdate.degraded ? "degraded" : "complete",
              requestId: worksheetUpdate.requestId,
              model: worksheetUpdate.model,
              latencyMs: worksheetUpdate.latencyMs,
              usage: worksheetUpdate.usage,
              code: worksheetUpdate.code,
              phase: worksheetUpdate.phase,
              candidateCoverage: worksheetUpdate.candidateCoverage,
            },
        worksheetSnapshot: nextWorksheet,
        atmosphereScheduled: !command,
        requestBody: {
          messages: contextPacket.recentMessages.map(({ role, content: messageContent }) => ({
            role,
            content: messageContent,
          })),
          context: contextPacket,
          canvas,
          canvasTombstones,
          preferences,
          styleSnapshot: preferences.style,
          turnNumber: runtimeTurnNumber,
          conversationState: runtimeConversationState,
          sessionCommand: command,
          investigationWorksheet: consultantReadsWorksheet ? nextWorksheet : undefined,
          worksheetReadRevision: consultantReadsWorksheet ? nextWorksheet.revision : null,
          canvasInquiry: runtimeCanvasInquiry,
        },
        onSupervision: async (supervision: SupervisionResponse) => {
          const workspace = conversationWorkspaceRef.current;
          const target = workspace.threads[turnConversationId];
          if (!target) return false;
          if (supervision.error) {
            const nextThread = { ...target, supervisionStatus: "failed" as const };
            installConversationWorkspace({
              ...workspace,
              threads: { ...workspace.threads, [turnConversationId]: nextThread },
            });
            if (activeConversationIdRef.current === turnConversationId) setSupervisionStatus("failed");
            return true;
          }
          if (!supervision.scheduled || !supervision.checkpoint) {
            const nextThread = { ...target, supervisionStatus: "idle" as const };
            installConversationWorkspace({
              ...workspace,
              threads: { ...workspace.threads, [turnConversationId]: nextThread },
            });
            if (activeConversationIdRef.current === turnConversationId) setSupervisionStatus("idle");
            return true;
          }
          const startedTurn = startedTurnNumbersRef.current[turnConversationId] ?? 0;
          const saved = supervisionCheckpointStore.saveIfNewer({
            workspace,
            conversationId: turnConversationId,
            checkpoint: supervision.checkpoint,
            latestStartedTurnNumber: startedTurn,
          });
          installConversationWorkspace(saved.workspace);
          if (activeConversationIdRef.current === turnConversationId) {
            if (saved.applied && saved.checkpoint) setSupervisionCheckpoint(saved.checkpoint);
            setSupervisionStatus(saved.status);
          }
          return saved.applied;
        },
      });
      if (!result.reply) throw new Error("这次没有收到有效回复");

      setResponseStage("reply_ready");

      setUserTurnCount(nextTurn);
      const worksheetAfterTurn = result.canvas
        ? syncWorksheetFormalCodes(nextWorksheet, result.canvas)
        : nextWorksheet;
      setInvestigationWorksheet(worksheetAfterTurn);
      const latestThread = conversationWorkspaceRef.current.threads[activeConversationId];
      if (latestThread) {
        installConversationWorkspace({
          ...conversationWorkspaceRef.current,
          threads: {
            ...conversationWorkspaceRef.current.threads,
            [activeConversationId]: {
              ...latestThread,
              contextVersion: contextPacket.contextVersion,
              checkpoint: contextCheckpoint(contextPacket),
              supervisionStatus: "pending",
              investigationWorksheet: worksheetAfterTurn,
              updatedAt: new Date().toISOString(),
            },
          },
        });
      }
      if (result.canvas) setCanvas(result.canvas);
      const nextTraces = result.traces ?? [];
      recordCanvasEvents(nextTraces);
      setApiState((current) => ({
        ...current,
        configured: true,
        model: result.model ?? current.model,
      }));
      const replyMessages = (result.replyMessages?.length ? result.replyMessages : [result.reply])
        .filter((message): message is string => typeof message === "string" && Boolean(message.trim()))
        .slice(0, 4);
      setResponseStage("revealing");
      const responseElapsedMs = Date.now() - turnStartedAt;
      const revealImmediately = result.speaker === "safety_supervisor" || atmosphereMotion === "off";
      for (let index = 0; index < replyMessages.length; index += 1) {
        const messageContent = replyMessages[index].trim();
        await wait(messageDelay(
          messageContent,
          index,
          replyMessages.length,
          responseElapsedMs,
          revealImmediately,
        ));
        setMessages((current) => [
          ...current,
          {
            id: makeId("assistant"),
            role: "assistant",
            kind: result.canvasPresentation ? "summary" as const : "text" as const,
            content: messageContent,
            sentAt: new Date().toISOString(),
            speaker: result.speaker === "safety_supervisor" ? "safety_supervisor" : "consultant",
          },
        ]);
      }
      if (result.canvasPresentation) {
        const snapshot = sanitizeCanvas(result.canvasPresentation.canvas);
        setMessages((current) => [
          ...current.map((message) => message.kind === "canvas"
            ? { ...message, canvasVersionStatus: "outdated" as const }
            : message),
          {
            id: makeId("canvas"),
            role: "assistant",
            kind: "canvas",
            content: result.canvasPresentation!.title,
            canvasSnapshot: snapshot,
            canvasStatus: result.canvasPresentation!.status,
            canvasVersionStatus: "current",
            sentAt: new Date().toISOString(),
          },
        ]);
      }
      const nextConversationState = sanitizeConversationState(
        result.conversationState,
        conversationState,
      );
      const nextInteraction = sanitizeConsultantInteraction(result.interaction);
      setConversationState(nextConversationState);
      setConsultantInteraction(nextInteraction);
      if (nextInteraction?.type === "canvas_inquiry_ready" && runtimeCanvasInquiry) {
        setCanvasInquiry(markCanvasInquiryReady(runtimeCanvasInquiry, nextInteraction.reason));
      } else if (result.canvasPresentation && runtimeCanvasInquiry) {
        setCanvasInquiry(null);
      }
      setShowConvergenceActions(Boolean(
        result.convergenceReminder || nextInteraction?.type === "closure_offer",
      ));
      setSessionComplete(Boolean(result.sessionComplete));
      if (command === "checkpoint" || command === "finish") {
        const controlFreeWindow = contextMessages.filter((message) => message.id !== userMessage.id);
        observeAtmosphere({
          mode: command === "finish" ? "closure" : "canvas_commit",
          conversationId: turnConversationId,
          turnId: userMessage.id,
          turnNumber: runtimeTurnNumber,
          conversationWindow: controlFreeWindow,
          worksheet: worksheetAfterTurn,
          canvas: result.canvas ?? canvas,
          closureSnapshot: command === "finish" ? {
            fullUserEvidence: worksheetAfterTurn.evidence.flatMap((evidence) =>
              evidence.status === "active" ? [{ turnId: evidence.turnId, quote: evidence.quote }] : [],
            ),
            finalCanvasRevision: worksheetAfterTurn.revision,
          } : undefined,
        });
      }
      setNotice(
        options.canvasInquiryUpdate && result.canvasPresentation
          ? `“${runtimeCanvasInquiry?.label || "当前词条"}”的讨论结果已写入新版画布`
          : result.canvasPresentation?.status === "empty"
          ? "整理已完成，但没有足够证据写入六层编码；空白层已如实展示"
          : result.sessionComplete
          ? "本次信息收集已结束；你仍可修正右侧画布"
          : nextConversationState.closureReadiness === "ready"
            ? "当前话题已经稳定，可以整理、继续或结束"
            : nextConversationState.closureReadiness === "nearly_ready"
              ? "当前话题接近阶段稳定；仍可继续补充或直接整理"
          : nextTraces.some((trace) => trace.tool === "consultant_autonomy")
            ? "自我理解助手已回应；本轮未动态编码，选择整理后会生成六层画布"
          : result.traces?.length
            ? `已写入本轮线索 · 当前覆盖 ${result.coverage ?? coverage}/6 层`
            : "本轮没有足够依据写入新线索",
      );
      setResponseStage("settling");
      responseSettleTimerRef.current = window.setTimeout(() => {
        setResponseStage("idle");
        setResponseStartedAt(null);
        responseSettleTimerRef.current = null;
      }, atmosphereMotion === "off" ? 120 : 1_000);
    } catch (error) {
      if (options.canvasInquiryUpdate) setFailedCanvasCommand("inquiry");
      else if (command === "checkpoint" || command === "finish") setFailedCanvasCommand(command);
      setSupervisionStatus("failed");
      const requestError = error as ChatRequestError;
      const message = error instanceof Error ? error.message : "这轮处理没有完成";
      const code = requestError?.code || "unknown";
      const diagnostic = requestError?.requestId ? `\n\n诊断编号：${requestError.requestId}` : "";
      const failureCopy = code === "not_configured"
        ? `【尚未配置模型 API】\n${message}\n\n请先完成本地 API 配置，再重新发送。${diagnostic}`
        : code === "consultant_configuration_failed"
          ? `【主对话 API 配置未通过检测】\n${message}\n\n系统没有回退到其它模型；请在本地 API 配置页查看失败代码并重新检测。${diagnostic}`
        : code === "model_api_unavailable"
          ? `【模型服务暂时不可用】\n${message}\n\n本轮没有更新画布，稍后可以直接重试。${diagnostic}`
          : `【本轮处理未完成】\n${message}\n\n已经保留此前的对话和画布记录，你可以直接重试。${diagnostic}`;
      setMessages((current) => [
        ...current,
        {
          id: makeId("assistant-error"),
          role: "assistant",
          content: failureCopy,
          sentAt: new Date().toISOString(),
        },
      ]);
      setNotice(
        code === "not_configured" || code === "consultant_configuration_failed"
          ? "需要先修复主对话模型 API 配置"
          : "本轮未完成，已有记录保持不变",
      );
      setResponseStage("failed");
      responseSettleTimerRef.current = window.setTimeout(() => {
        setResponseStage("idle");
        setResponseStartedAt(null);
        responseSettleTimerRef.current = null;
      }, 2_400);
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }

  function submitMessage(event: FormEvent) {
    event.preventDefault();
    void runTurn(input);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void runTurn(input);
    }
  }

  function finishConversation() {
    setConsultantInteraction(null);
    setShowConvergenceActions(false);
    void runTurn("请先核对整段对话与当前画布，补充遗漏、修正冲突，再按固定证据协议生成完整描述并结束本次对话。", {
      command: "finish",
      displayText: "整理六层画布并结束本次对话",
    });
  }

  function createCheckpoint() {
    setConsultantInteraction(null);
    setShowConvergenceActions(false);
    void runTurn("请核对整段对话与当前画布，按固定证据协议生成当前完整描述；不要结束对话，整理后继续交流。", {
      command: "checkpoint",
      displayText: "整理六层画布并继续对话",
    });
  }

  function updateCanvasFromInquiry(trigger: "agreement" | "user_end" = "user_end") {
    if (!canvasInquiry || sendingRef.current) return;
    const reason = trigger === "agreement"
      ? "用户与咨询师已形成有原话支持的一致结果"
      : "用户主动结束当前词条讨论并要求同步画布";
    setCanvasInquiry(markCanvasInquiryUpdating(canvasInquiry, reason));
    setConsultantInteraction(null);
    setShowConvergenceActions(false);
    void runTurn("请核对当前词条讨论、原对话与现有画布，重新判断被质疑的编码应当保留、撤下、替换还是补充，并在原画布基础上生成更新后的画布；证据不足时保留原记录或明确留空，不要强行改码。", {
      command: "checkpoint",
      hideUserMessage: true,
      skipWorksheetUpdate: true,
      canvasInquiryUpdate: true,
    });
  }

  useEffect(() => {
    canvasInquiryUpdateRunnerRef.current = updateCanvasFromInquiry;
  });

  useEffect(() => {
    if (
      isSending || canvasInquiry?.status !== "ready_to_update" ||
      consultantInteraction?.type !== "canvas_inquiry_ready" ||
      !consultantInteraction.actions?.includes("auto_update_canvas") ||
      automaticCanvasUpdatesRef.current.has(canvasInquiry.id)
    ) return;
    automaticCanvasUpdatesRef.current.add(canvasInquiry.id);
    queueMicrotask(() => canvasInquiryUpdateRunnerRef.current("agreement"));
  }, [canvasInquiry, consultantInteraction, isSending]);

  function continueAfterClosureOffer() {
    setShowConvergenceActions(false);
    setConsultantInteraction(null);
    setSessionComplete(false);
    setNotice("可以继续；直接说你还想展开的部分，不会重新从头问起");
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  function clarifyClosureUnknowns() {
    const firstUnknown = consultantInteraction?.unresolvedItems?.[0]?.trim();
    setInput(firstUnknown ? `关于“${firstUnknown}”，` : "我想先补充：");
    setShowConvergenceActions(false);
    setConsultantInteraction(null);
    setSessionComplete(false);
    setNotice("请直接补充你愿意说的部分；不需要逐项回答");
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  function keepEmptyCanvas() {
    setShowConvergenceActions(false);
    setConsultantInteraction(null);
    setNotice(sessionComplete
      ? "本次已结束；六层画布按现有证据保持空白"
      : "画布已按现有证据保持空白，可以继续交流");
  }

  function removeCanvasItem(layer: LayerId, code: string) {
    const label = entryByCode.get(code)?.label || code;
    const before = canvas[layer].find((item) => item.code === code);
    const nextCanvas = {
      ...canvas,
      [layer]: canvas[layer].filter((item) => item.code !== code),
    };
    setCanvas(nextCanvas);
    syncLatestCanvasMessage(nextCanvas);
    setCanvasTombstones((current) => [
      ...current.filter((item) => !(item.layer === layer && item.code === code)),
      { layer, code, createdAt: new Date().toISOString() },
    ].slice(-120));
    recordCanvasEvents([{
      label: "你修正了画布",
      detail: `移除 ${layerLabels[layer]}·${label}`,
      operation: "delete",
      layer,
      code,
      before,
    }]);
    appendCanvasRevisionMessage(
      `画布记录已撤回：${code} ${label}。此前生成的整理仍保留，但需要按当前画布重新生成。`,
    );
    setSelectedCanvasRecord(null);
    if (canvasInquiry?.layer === layer && canvasInquiry.code === code) {
      setCanvasInquiry(null);
      if (consultantInteraction?.type === "canvas_inquiry_ready") setConsultantInteraction(null);
    }
    setNotice("你已纠正这条编码；后续对话会使用修正后的画布");
  }

  function resetAll() {
    if (firstVisitDemo) {
      startOwnConversation();
      return;
    }
    createNewConversation();
    setUnseenCanvasUpdates(0);
    setNotice("已新建独立对话；之前的对话仍保留在对话列表中");
  }

  async function copyCanvas() {
    await navigator.clipboard.writeText(JSON.stringify({ canvas, preferences }, null, 2));
    setNotice("本次结构化记录已复制");
  }

  function openCanvasExportDialog() {
    setExportGeneratedImage(false);
    setExportDialogOpen(true);
  }

  function latestConsultantSummary() {
    const canvasIndex = messages.findLastIndex((message) => message.kind === "canvas");
    if (canvasIndex < 0) return "";
    for (let index = canvasIndex - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (/^【(?:最终整理|此时此刻的完整描述)/.test(message.content)) return message.content;
    }
    const summaryParts: string[] = [];
    for (let index = canvasIndex - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message.kind !== "summary") break;
      summaryParts.unshift(message.content);
    }
    return summaryParts.join("\n\n");
  }

  function canvasExportData() {
    const detailCanvas = Object.fromEntries(layerIds.map((layer) => [
      layer,
      canvas[layer].map((item) => {
        const entry = entryByCode.get(item.code);
        return {
          ...item,
          layerLabel: layerLabels[layer],
          theoryLabel: entry?.label,
          ...(exportDetails ? {
            theoryDescription: entry?.definition,
            theoryMeaning: entry?.coreMeaning,
            theoryBoundary: entry?.boundary,
            layerSelectionRule: layerTheoryRules[layer].selectionRule,
          } : {}),
        };
      }),
    ]));
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      conversationId: activeConversationId,
      theoryVersion: "emotion-layers-v0.1",
      canvas: detailCanvas,
      ...(exportHistory ? { revisionHistory: canvasHistory, deletedRecords: canvasTombstones } : {}),
      ...(exportSummary ? {
        consultantSummary: {
          label: "自我理解助手整理（包含可修正理解）",
          status: "not_equivalent_to_confirmed_canvas_facts",
          text: latestConsultantSummary(),
        },
      } : {}),
    };
  }

  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  function downloadGeneratedImage(metadata: GeneratedImageMetadata, imageUrl: string) {
    void fetch(imageUrl)
      .then((response) => response.blob())
      .then((blob) => downloadBlob(blob, `MoodLens-意象图-${metadata.createdAt.slice(0, 10)}.${metadata.mimeType === "image/jpeg" ? "jpg" : "png"}`))
      .catch(() => setNotice("本机图片资产暂时无法读取，请刷新后重试"));
  }

  function openImageGenerationDialog() {
    if (!imageGenerationState.checked || !imageGenerationState.enabled) {
      setNotice("线上生图服务当前未启用；可在 Agent API 配置页查看运行状态");
      return;
    }
    if (!imageGenerationCandidates.length) {
      setNotice("当前画布还没有可用于生成意象图的编码");
      return;
    }
    const defaultCodes = imageGenerationCandidates
      .filter(({ item }) => item.status === "user_confirmed" || item.status === "user_corrected")
      .map(({ item }) => item.code)
      .slice(0, 12);
    setImageGenerationSelections(defaultCodes);
    setImageGenerationStyle("abstract");
    setCanvasInspectorOpen(false);
    setSelectedCanvasRecord(null);
    setImageGenerationDialogOpen(true);
  }

  function toggleImageGenerationSelection(code: string) {
    setImageGenerationSelections((current) => current.includes(code)
      ? current.filter((item) => item !== code)
      : current.length >= 12 ? current : [...current, code]);
  }

  async function generateMoodImage() {
    if (imageGenerationPending || !imageGenerationSelections.length) return;
    const selections = imageGenerationCandidates.flatMap(({ layer, item }) =>
      imageGenerationSelections.includes(item.code)
        ? [{
            layer,
            code: item.code,
            status: item.status === "user_confirmed" || item.status === "user_corrected"
              ? item.status
              : "proposed",
          } satisfies GeneratedImageSelection]
        : []);
    if (!selections.length || selections.length > 12) {
      setNotice("请选择 1–12 条当前画布编码");
      return;
    }
    setImageGenerationPending(true);
    setNotice("正在根据你选择的颜色与编码生成一张意象图…");
    try {
      const response = await fetch("/api/image-generation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationId: activeConversationId, selections, style: imageGenerationStyle }),
      });
      const body = await response.json().catch(() => ({})) as Partial<GeneratedImageResponse> & {
        error?: string;
        code?: string;
        usage?: ImageGenerationClientState["usage"];
      };
      if (!response.ok || !body.ok || !body.metadata || !body.imageBase64) {
        if (body.usage) setImageGenerationState((current) => ({ ...current, usage: body.usage! }));
        throw new Error(`${body.code ? `[${body.code}] ` : ""}${body.error || "意象图没有完成生成"}`);
      }
      const blob = base64ImageBlob(body.imageBase64, body.metadata.mimeType);
      await saveGeneratedImageAsset({ id: body.metadata.assetId, blob, metadata: body.metadata });
      setMessages((current) => [...current, {
        id: makeId("image"),
        role: "assistant",
        kind: "image",
        content: "AI 生成意象图",
        sentAt: body.metadata!.createdAt,
        speaker: "consultant",
        generatedImage: body.metadata,
      }]);
      setImageGenerationState((current) => ({ ...current, enabled: true, configured: true, usage: body.usage! }));
      setImageGenerationDialogOpen(false);
      setNotice(body.usage!.attempts >= body.usage!.warningAt
        ? `意象图已保存到本机 · 今日已尝试 ${body.usage!.attempts}/${body.usage!.dailyLimit} 次，已进入预警区间`
        : "意象图已保存到本机，并加入当前对话");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "意象图没有完成生成");
      await refreshImageGenerationState();
    } finally {
      setImageGenerationPending(false);
    }
  }

  async function exportConversationLongImage() {
    if (conversationExportRendering) return;
    const missingAssets = generatedAssetIds.filter((assetId) => !generatedImageUrls[assetId]);
    if (missingAssets.length) {
      setNotice("对话中的本机图片尚未载入或已经缺失；为避免生成缺图记录，本次没有导出");
      setConversationExportOpen(false);
      return;
    }
    setConversationExportRendering(true);
    setConversationExportMirrorOpen(true);
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (document.fonts?.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("font_load_timeout")), 5_000)),
        ]);
      }
      const target = conversationExportRef.current;
      if (!target) throw new Error("export_surface_unavailable");
      const exportImages = [...target.querySelectorAll("img")];
      await Promise.all(exportImages.map(async (image) => {
        if (image.complete && image.naturalWidth > 0) return;
        try {
          await Promise.race([
            image.decode(),
            new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("image_load_failed")), 8_000)),
          ]);
        } catch {
          throw new Error("image_load_failed");
        }
        if (!image.complete || image.naturalWidth <= 0) throw new Error("image_load_failed");
      }));
      const width = Math.ceil(target.scrollWidth);
      const height = Math.ceil(target.scrollHeight);
      const plan = conversationCapturePlan(width, height);
      if (!plan) throw new Error("conversation_too_long");
      const blob = await nodeToPngBlob(target, {
        width,
        height,
        pixelRatio: plan.pixelRatio,
        backgroundColor: "#f4f6f2",
        cacheBust: true,
      });
      if (!blob) throw new Error("conversation_export_failed");
      downloadBlob(blob, conversationCaptureFilename(activeThread?.title || "本次对话"));
      setConversationExportOpen(false);
      setNotice(`对话长图已下载 · ${plan.outputWidth} × ${plan.outputHeight}px`);
    } catch (error) {
      const code = error instanceof Error ? error.message : "conversation_export_failed";
      setNotice(code === "conversation_too_long"
        ? "这段对话超过单张 PNG 的浏览器安全尺寸；根据你的设置，本次不会分页或降低到不可读清晰度"
        : code === "image_load_failed"
          ? "对话中的图片没有完整载入；为避免生成缺图记录，本次没有导出"
        : code === "font_load_timeout"
          ? "字体没有在 5 秒内准备完成；为避免长图排版错位，本次没有导出"
          : "对话长图生成失败；原对话和图片资产仍完整保留");
    } finally {
      setConversationExportMirrorOpen(false);
      setConversationExportRendering(false);
    }
  }

  function exportCanvasJson() {
    downloadBlob(
      new Blob([JSON.stringify(canvasExportData(), null, 2)], { type: "application/json;charset=utf-8" }),
      `moodlens-canvas-${new Date().toISOString().slice(0, 10)}.json`,
    );
  }

  function escapeExportHtml(value: string) {
    return value.replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;",
    })[character] || character);
  }

  function exportCanvasPdf() {
    const summary = latestConsultantSummary();
    const includedImagery = exportGeneratedImage && latestGeneratedImage && typeof latestGeneratedImageUrl === "string"
      ? { metadata: latestGeneratedImage, url: latestGeneratedImageUrl }
      : null;
    const sections = layerIds.map((layer) => `
      <section><h2>${layer} ${escapeExportHtml(layerLabels[layer])}</h2>
      ${canvas[layer].length ? canvas[layer].map((item) => {
        const entry = entryByCode.get(item.code);
        return `<article><h3>${escapeExportHtml(item.code)} ${escapeExportHtml(entry?.label || item.code)} <span>${escapeExportHtml(canvasRelationDisplayLabel(layer, item.relation))}</span></h3>
          <p><b>实际记录：</b>${escapeExportHtml(canvasItemDisplayEvidence(item))}</p>
          ${exportDetails ? `<p><b>匹配状况：</b>${escapeExportHtml(item.confidence)} · ${escapeExportHtml(canvasStatusLabels[item.status])}</p><p><b>选择根据：</b>${escapeExportHtml(item.rationale || "未单独保存")}</p><p><b>理论描述：</b>${escapeExportHtml(entry?.definition || "")}</p>` : ""}
        </article>`;
      }).join("") : "<p class='empty'>未记录</p>"}</section>`).join("");
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setNotice("浏览器阻止了打印窗口，请允许此页面打开新窗口后重试");
      return;
    }
    printWindow.document.write(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>MoodLens 六层画布</title><style>
      @page{size:A4;margin:15mm}body{font-family:system-ui,sans-serif;color:#263936;font-size:12px;line-height:1.65}.printHeader{display:grid;grid-template-columns:1fr 145px;align-items:center;gap:20px;border-bottom:2px solid #456d68;margin-bottom:18px;padding-bottom:12px}.printHeader p,.empty{color:#74817e}.printEmblem{display:block;width:145px;height:145px}.printEmblem path{stroke:rgba(29,42,44,.76);stroke-width:1.5;stroke-linejoin:bevel}.printEmblemCenter{fill:#fafbf7;stroke:#315f5a;stroke-width:2}.grid{display:grid;grid-template-columns:1fr 1fr;border:1px solid #c8d4d1}.grid>section{min-height:130px;border-right:1px solid #d8e0de;border-bottom:1px solid #d8e0de;padding:12px}.grid>section:nth-child(2n){border-right:0}h1{font-size:22px}h2{font-size:14px;color:#3d6863}h3{font-size:12px}h3 span{border:1px solid #a9bcb8;padding:2px 5px;font-size:9px}article{border-left:3px solid #72958f;padding-left:9px}article p{margin:4px 0}.summary,.imagery{page-break-before:auto;margin-top:20px;border-top:2px solid #b6c6c2;padding-top:14px}.summary pre{white-space:pre-wrap;font:inherit}.note{color:#7c6251}.imageryGrid{display:grid;grid-template-columns:minmax(0,320px) 1fr;align-items:start;gap:18px}.imagery img{display:block;width:100%;height:auto;border:1px solid #c8d4d1}.imageryCodes{color:#60716d}
    </style></head><body><header class="printHeader"><div><h1>MoodLens 六层情绪画布</h1><p>${new Date().toLocaleString("zh-CN")} · ${coverage}/6 层 · ${selectedCount} 条记录</p></div>${emblemSvgMarkup(canvas)}</header><main class="grid">${sections}</main>
    ${exportHistory ? `<section class="summary"><h2>修订记录</h2>${canvasHistory.map((item) => `<p>${escapeExportHtml(item.createdAt)} · ${escapeExportHtml(item.label)} · ${escapeExportHtml(item.detail)}</p>`).join("")}</section>` : ""}
    ${exportSummary && summary ? `<section class="summary"><h2>自我理解助手整理（包含可修正理解）</h2><p class="note">该部分不等同于经过确认的画布事实。</p><pre>${escapeExportHtml(summary)}</pre></section>` : ""}
    ${includedImagery ? `<section class="imagery"><h2>AI 生成意象图</h2><p class="note">开放的视觉转译，不代表诊断或人格画像。</p><div class="imageryGrid"><img src="${escapeExportHtml(includedImagery.url)}" alt="AI 生成意象图"><div><p><b>视觉方式：</b>${escapeExportHtml(generatedImageStyleLabels[includedImagery.metadata.style])}</p><p class="imageryCodes"><b>使用编码：</b>${escapeExportHtml(includedImagery.metadata.selectedCodes.map((item) => `${item.label} ${item.code}`).join("、"))}</p><p>${escapeExportHtml(new Date(includedImagery.metadata.createdAt).toLocaleString("zh-CN"))} · AI生成·MoodLens</p></div></div></section>` : ""}
    <script>window.addEventListener('load',()=>window.print())<\/script></body></html>`);
    printWindow.document.close();
  }

  function wrapCanvasText(context: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
    let line = "";
    let cursorY = y;
    for (const character of text) {
      const candidate = line + character;
      if (context.measureText(candidate).width > maxWidth && line) {
        context.fillText(line, x, cursorY);
        line = character;
        cursorY += lineHeight;
      } else line = candidate;
    }
    if (line) context.fillText(line, x, cursorY);
    return cursorY + lineHeight;
  }

  function loadCanvasExportImage(imageUrl: string) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("generated_image_load_failed"));
      image.src = imageUrl;
    });
  }

  async function exportCanvasPng() {
    const summary = exportSummary ? latestConsultantSummary() : "";
    const includedImagery = exportGeneratedImage && latestGeneratedImage && typeof latestGeneratedImageUrl === "string"
      ? { metadata: latestGeneratedImage, url: latestGeneratedImageUrl }
      : null;
    const pngCanvas = document.createElement("canvas");
    pngCanvas.width = 1500;
    pngCanvas.height = 1600 + (summary ? 700 : 0) + (includedImagery ? 720 : 0);
    const context = pngCanvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#f7f9f6";
    context.fillRect(0, 0, pngCanvas.width, pngCanvas.height);
    context.fillStyle = "#29443f";
    context.font = "700 42px system-ui";
    context.fillText("MoodLens 六层情绪画布", 80, 82);
    context.font = "24px system-ui";
    context.fillStyle = "#6b7d79";
    context.fillText(`${coverage}/6 层 · ${selectedCount} 条记录`, 80, 125);
    drawEmblemToCanvas(context, canvas, 1160, 28, 270);
    const columnWidth = 650;
    layerIds.forEach((layer, layerIndex) => {
      const x = 80 + (layerIndex % 2) * 710;
      let y = 330 + Math.floor(layerIndex / 2) * 400;
      context.strokeStyle = "#becdca";
      context.strokeRect(x, y, columnWidth, 350);
      context.fillStyle = "#456d68";
      context.font = "700 25px system-ui";
      context.fillText(`${layer}  ${layerLabels[layer]}`, x + 24, y + 43);
      y += 82;
      context.font = "20px system-ui";
      for (const item of canvas[layer]) {
        const entry = entryByCode.get(item.code);
        context.fillStyle = entry?.hex || "#78908b";
        context.fillRect(x + 24, y - 18, 8, 64);
        context.fillStyle = "#2f4945";
        context.font = "700 20px system-ui";
        context.fillText(`${item.code} ${entry?.label || item.code} · ${canvasRelationDisplayLabel(layer, item.relation)}`, x + 48, y);
        if (exportDetails) {
          context.fillStyle = "#657572";
          context.font = "17px system-ui";
          y = wrapCanvasText(context, canvasItemDisplayEvidence(item), x + 48, y + 28, columnWidth - 80, 23) + 18;
        } else {
          y += 46;
        }
      }
    });
    if (summary) {
      context.fillStyle = "#29443f";
      context.font = "700 28px system-ui";
      context.fillText("自我理解助手整理（包含可修正理解）", 80, 1570);
      context.fillStyle = "#7c6251";
      context.font = "18px system-ui";
      context.fillText("该部分不等同于经过确认的画布事实。", 80, 1605);
      context.fillStyle = "#455a56";
      context.font = "19px system-ui";
      wrapCanvasText(context, summary, 80, 1650, 1340, 28);
    }
    if (includedImagery) {
      const sectionTop = summary ? 2300 : 1600;
      const image = await loadCanvasExportImage(includedImagery.url);
      context.fillStyle = "#29443f";
      context.font = "700 28px system-ui";
      context.fillText("AI 生成意象图", 80, sectionTop + 45);
      context.fillStyle = "#7c6251";
      context.font = "18px system-ui";
      context.fillText("开放的视觉转译，不代表诊断或人格画像。", 80, sectionTop + 78);
      context.drawImage(image, 80, sectionTop + 110, 540, 540);
      context.fillStyle = "#455a56";
      context.font = "700 22px system-ui";
      context.fillText(generatedImageStyleLabels[includedImagery.metadata.style], 690, sectionTop + 145);
      context.font = "18px system-ui";
      let codeY = sectionTop + 195;
      for (const item of includedImagery.metadata.selectedCodes.slice(0, 12)) {
        context.fillStyle = item.hex;
        context.fillRect(690, codeY - 16, 18, 18);
        context.fillStyle = "#455a56";
        context.fillText(`${item.label} · ${item.code}`, 722, codeY);
        codeY += 34;
      }
      context.fillStyle = "#71817e";
      context.font = "16px system-ui";
      context.fillText(`${new Date(includedImagery.metadata.createdAt).toLocaleString("zh-CN")} · AI生成·MoodLens`, 690, sectionTop + 620);
    }
    const blob = await new Promise<Blob>((resolve, reject) => {
      pngCanvas.toBlob((value) => value ? resolve(value) : reject(new Error("canvas_png_failed")), "image/png");
    });
    downloadBlob(blob, `moodlens-canvas-${new Date().toISOString().slice(0, 10)}.png`);
  }

  async function completeCanvasExport() {
    if (exportGeneratedImage && exportFormat !== "json" && (!latestGeneratedImage || typeof latestGeneratedImageUrl !== "string")) {
      setNotice("当前意象图尚未完整载入，暂时不能加入画布下载");
      return;
    }
    try {
      if (exportFormat === "json") exportCanvasJson();
      else if (exportFormat === "png") await exportCanvasPng();
      else exportCanvasPdf();
      setExportDialogOpen(false);
      setNotice(exportFormat === "pdf" ? "已打开打印视图，可在系统打印窗口中保存为 PDF" : "画布已下载");
    } catch {
      setNotice("意象图没有完整载入，画布未下载；请稍后重试或取消勾选意象图");
    }
  }

  function conversationControls() {
    if (firstVisitDemo) {
      return (
        <div className="demoConversationMeta" aria-label="固定典型案例">
          <strong>典型案例</strong>
          <small>只读 · 脱敏整理</small>
        </div>
      );
    }
    return (
      <div className="conversationThreadControls">
        <label>
          <span>本地对话</span>
          <select
            aria-label="切换当前对话"
            value={activeConversationId}
            onChange={(event) => switchConversation(event.target.value)}
            disabled={isSending}
          >
            {conversationThreads.map((thread) => (
              <option value={thread.id} key={thread.id}>
                {thread.title}
              </option>
            ))}
          </select>
        </label>
        <button
          className="threadNewButton"
          type="button"
          onClick={() => createNewConversation()}
          disabled={isSending}
          title="新建独立对话"
          aria-label="新建独立对话"
        >
          新建
        </button>
        <button
          className="threadDeleteButton"
          type="button"
          onClick={deleteActiveConversation}
          disabled={isSending || !activeThread}
          title="删除当前对话"
          aria-label="删除当前对话"
        >
          删除
        </button>
        <button
          className="threadExportButton"
          type="button"
          onClick={() => setConversationExportOpen(true)}
          disabled={isSending || conversationExportRendering || !messages.length}
          title="下载包含全部聊天气泡的单张长图"
        >
          下载长图
        </button>
      </div>
    );
  }

  function conversationUtilityButtons(location: "rail" | "header") {
    return (
      <div className={`conversationUtilityButtons utilityButtons-${location}`}>
        <button
          className="floatingCanvasTrigger"
          type="button"
          onClick={() => openCanvasInspector("current")}
          aria-label={`打开编码记录，当前 ${selectedCount} 个线索`}
        >
          <span className="miniEmblem"><Emblem canvas={canvas} /></span>
          <span><strong>编码</strong><small>{selectedCount} 线索 · {coverage}/6</small></span>
          {unseenCanvasUpdates > 0 && <b>{unseenCanvasUpdates > 9 ? "9+" : unseenCanvasUpdates}</b>}
        </button>
        {preferences.style.locked && !firstVisitDemo && (
          <AtmosphereDock
            atmosphere={atmosphere}
            observing={atmospherePendingEventIds.some((eventId) => eventId.startsWith(`${activeConversationId}:`))}
            onOpen={openAtmosphereInspector}
          />
        )}
      </div>
    );
  }

  return (
    <ConversationEnvironment
      atmosphere={atmosphere}
      phase={responsePhase}
      motionPreference={atmosphereMotion}
      safetyActive={conversationState.safety.supervisorActive}
    >
    <main className={`appShell userExperience ${preferences.style.locked ? "conversationStarted" : "conversationThreshold"}`}>
      <header className="topBar">
        <div className="brandBlock">
          <span className="brandMark" aria-hidden="true">M</span>
          <div>
            <p className="eyebrow">MoodLens AI · Relational Environment</p>
            <h1>把一段经历说清楚，把理解留给自己</h1>
          </div>
        </div>
        <div className="topStatus">
          {apiState.demoMode && (
            <span className="demoBadge">招聘演示 · 非医疗研究原型 · 83 张来源卡待审核，运行时 0 条</span>
          )}
          <button className="textButton" type="button" onClick={resetAll}>{firstVisitDemo ? "开始我的对话" : "新建对话"}</button>
          <Link href="/evaluation" className="architectureLink">测评入口</Link>
        </div>
      </header>

      <aside className="reviewRail" aria-label="产品说明入口">
        <header>
          <div><span className={`statusDot ${apiState.configured ? "statusReady" : ""}`} /><strong>产品说明</strong></div>
          <small>{apiState.checked ? apiState.configured ? `${apiState.model} · Agent 已接入` : "Agent 等待配置" : "正在读取运行状态"}</small>
        </header>
        <nav>
          <Link href="/settings/api"><span>01</span><strong>Agent API 配置</strong><small>任务 · 关联 · 模型连接</small></Link>
          <Link href="/theory"><span>02</span><strong>理论基础</strong><small>文献 · 编码 · 完整词表</small></Link>
          <Link href="/architecture"><span>03</span><strong>Agent 系统架构</strong><small>角色 · 编排 · 工具 · 状态</small></Link>
          <Link href="/runtime-log"><span>04</span><strong>运行日志</strong><small>核验 Agent 与装置行动</small></Link>
          <Link href="/prd"><span>05</span><strong>Agent PRD</strong><small>产品合同与评测设计</small></Link>
        </nav>
      </aside>

      {!preferences.style.locked && <section className="modeChooser" aria-label="当前体验方式">
        <div className="modeCard modeActive">
          <span>{modeMeta.assessment.index}</span>
          <strong>{modeMeta.assessment.title}</strong>
          <small>{modeMeta.assessment.description}</small>
        </div>
      </section>}

      {!preferences.style.locked && <section className="productNote">
        <p>AI 会先分辨这是情绪、关系还是事务内容，再决定是否推进；编码只在有用户证据时写入。</p>
        <span>{notice}</span>
      </section>}

      {apiState.checked && !apiState.configured && !firstVisitDemo && (
        <section className="builtInDemoCallout" aria-label="无 API 配置演示">
          <div><strong>暂未配置模型 API</strong><span>仍可查看完整的固定 Harness 案例，不会写入你的工作区。</span></div>
          <Link href="/demo">查看内置演示</Link>
        </section>
      )}

      <div className="workspace workspaceChat workspace-wide">
        <section className="conversationPanel conversation-wide" aria-label="情绪记录工作区">
            <div className="chatFlow chat-wide">
              <div className="conversationHeader">
                <div>
                  <p className="eyebrow">Guided assessment</p>
                  <h2>{firstVisitDemo ? "典型案例 · 在压力中保护重要关系" : modeMeta.assessment.title}</h2>
                </div>
                <div className="chatHeaderActions">
                  {conversationControls()}
                  {conversationUtilityButtons("header")}
                </div>
              </div>

              {!preferences.style.locked ? (
                <div className="consultantStyleSetup">
                  <div className="styleSetupLead">
                    <span>GUIDE VOICE</span>
                    <h3>这次想和怎样的自我理解助手聊</h3>
                    <p>人格只改变说话方式。六层理论、证据边界和安全原则保持不变。</p>
                  </div>
                  <div className="personaSelector" role="group" aria-label="选择自我理解助手的表达风格">
                    {consultantPersonaIds.map((preset) => (
                      <button
                        className={preferences.style.preset === preset ? "personaActive" : ""}
                        type="button"
                        onClick={() => selectConsultantPersona(preset)}
                        key={preset}
                      >
                        <strong>{consultantPersonaLabels[preset]}</strong>
                        <span>{consultantPersonaDescriptions[preset]}</span>
                      </button>
                    ))}
                  </div>
                  <details className="styleAdvanced">
                    <summary>更多交流偏好</summary>
                  <div className="styleControlGrid">
                    <label><span>语言</span><select value={preferences.style.colloquiality} onChange={(event) => updateConsultantStyle({ colloquiality: event.target.value as ConsultantStyleProfile["colloquiality"] })}><option value="conversational">口语</option><option value="natural">自然</option><option value="professional">专业</option></select></label>
                    <label><span>温度</span><select value={preferences.style.warmth} onChange={(event) => updateConsultantStyle({ warmth: event.target.value as ConsultantStyleProfile["warmth"] })}><option value="warm">温暖</option><option value="contained">克制</option><option value="cool">冷静</option></select></label>
                    <label><span>直接度</span><select value={preferences.style.directness} onChange={(event) => updateConsultantStyle({ directness: event.target.value as ConsultantStyleProfile["directness"] })}><option value="gentle">委婉</option><option value="balanced">平衡</option><option value="direct">直接</option></select></label>
                    <label><span>挑战</span><select value={preferences.style.challenge} onChange={(event) => updateConsultantStyle({ challenge: event.target.value as ConsultantStyleProfile["challenge"] })}><option value="gentle">轻柔</option><option value="clear">清楚</option><option value="sharp">锐利</option></select></label>
                    <label><span>长度</span><select value={preferences.style.responseLength} onChange={(event) => updateConsultantStyle({ responseLength: event.target.value as ConsultantStyleProfile["responseLength"] })}><option value="short">简短</option><option value="standard">标准</option><option value="expanded">展开</option></select></label>
                    <label><span>提问</span><select value={preferences.style.questionFrequency} onChange={(event) => updateConsultantStyle({ questionFrequency: event.target.value as ConsultantStyleProfile["questionFrequency"] })}><option value="selective">少问</option><option value="balanced">适度</option><option value="frequent">主动</option></select></label>
                    <label><span>句子节奏</span><select value={preferences.style.rhythm} onChange={(event) => updateConsultantStyle({ rhythm: event.target.value as ConsultantStyleProfile["rhythm"] })}><option value="compact">紧凑</option><option value="balanced">均衡</option><option value="varied">长短交错</option></select></label>
                    <label><span>这次更需要</span><select value={preferences.focus} onChange={(event) => updatePreferences({ focus: event.target.value as UserPreferences["focus"] })}><option>倾听</option><option>梳理</option><option>行动</option></select></label>
                  </div>
                  <label className="styleCustomInstruction">
                    <span>其他交流偏好</span>
                    <textarea value={preferences.customInstruction} onChange={(event) => updatePreferences({ customInstruction: event.target.value })} placeholder="例如：少用专业词，发现矛盾时直接告诉我。" />
                  </label>
                  </details>
                  <div className="styleSetupFooter">
                    <span>{consultantPersonaLabels[preferences.style.preset]}{preferences.style.customized ? " · 自定义版本" : ""}</span>
                    <button type="button" onClick={startAssessmentConversation}>以此风格开始</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="chatViewport">
                  {firstVisitDemo && (
                    <section className="firstVisitDemoLead" aria-label="典型案例说明">
                      <div>
                        <span>固定案例 · 完整产品路径</span>
                        <p>根据常见表达脱敏整理，不调用模型，也不会保存到你的工作区。</p>
                      </div>
                      <div>
                        <button type="button" onClick={showFirstVisitDemoCanvas}>查看这次整理</button>
                        <button className="firstVisitDemoPrimary" type="button" onClick={startOwnConversation}>开始我的对话</button>
                      </div>
                    </section>
                  )}
                  <div className="wechatFrame">
                    <div className="wechatTitlebar">
                      <span>{firstVisitDemo ? "自我理解助手 · 典型案例" : safetySupervisorVisible ? "安全督察" : consultantPersonaLabels[preferences.style.preset]}</span>
                      <small>
                        {firstVisitDemo
                          ? "只读回放 · 原话、修正、收敛交接与画布"
                          : sessionComplete
                          ? "本次访谈已结束"
                          : isSending
                            ? responsePhase === "received"
                              ? "这句话已经留在这里"
                              : responsePhase === "contextualizing"
                                ? "正在把这一轮放回前面的对话"
                                : responsePhase === "forming_response"
                                  ? "回应正在形成"
                                  : responsePhase === "reply_ready" || responsePhase === "revealing"
                                    ? "回应正在出现"
                                    : "本轮已保存"
                            : conversationState.closureReadiness === "ready"
                              ? "数据已收敛，可生成描述"
                              : conversationState.closureReadiness === "nearly_ready"
                                ? "数据仍在收敛"
                              : `正在谈：${conversationStageLabels[conversationState.stage]}`}
                      </small>
                    </div>
                    <ConversationTranscript
                      messages={messages}
                      preferences={preferences}
                      imageUrls={generatedImageUrls}
                      onInspectCanvas={inspectCanvasItem}
                      onDownloadCanvas={openCanvasExportDialog}
                      onGenerateImage={firstVisitDemo ? undefined : openImageGenerationDialog}
                      imageGenerationPending={imageGenerationPending}
                      onDownloadImage={downloadGeneratedImage}
                      endRef={messageEndRef}
                      inlineAfterMessageId={firstVisitDemo ? "first-visit-demo-assistant-2" : undefined}
                      inlineContent={firstVisitDemo ? (
                        <aside className="closureOffer firstVisitClosureOffer" aria-label="对话收敛选择">
                          <div>
                            <strong>这段理解已经可以整理</strong>
                            <span>Harness 已根据工作表证据、轮次负担和理解稳定度形成收敛交接。</span>
                          </div>
                          <div>
                            <button type="button" onClick={showFirstVisitDemoCanvas}>整理画布，继续对话</button>
                            <button className="finishButton" type="button" onClick={showFirstVisitDemoCanvas}>整理画布，结束对话</button>
                          </div>
                        </aside>
                      ) : undefined}
                    >
                      {isSending && (
                        <ResponsePresence
                          phase={responsePhase}
                          startedAt={responseStartedAt}
                          safetyActive={conversationState.safety.supervisorActive}
                        />
                      )}
                      {!sessionComplete && showConvergenceActions && !canvasInquiry && (
                        <aside className="closureOffer">
                          <div>
                            <strong>{consultantInteraction?.unresolvedItems?.length
                              ? "先决定怎样处理还没确认的部分"
                              : "这段理解已经可以整理"}</strong>
                            <span>{consultantInteraction?.unresolvedItems?.length
                              ? "你可以先补充，也可以让未确认内容保持空白；不需要为了填满六层继续回答。"
                              : "选择“整理画布，继续对话”会保留输入框；选择“整理画布，结束对话”会关闭本次对话。"}</span>
                          </div>
                          <div>
                            {consultantInteraction?.actions?.includes("clarify_unknowns") && (
                              <button type="button" onClick={clarifyClosureUnknowns}>补充未确认部分</button>
                            )}
                            {(!consultantInteraction?.actions || consultantInteraction.actions.includes("generate_canvas")) && (
                              <button type="button" onClick={createCheckpoint}>整理画布，继续对话</button>
                            )}
                            {(!consultantInteraction?.actions || consultantInteraction.actions.includes("continue_chat")) && (
                              <button type="button" onClick={continueAfterClosureOffer}>继续聊</button>
                            )}
                            {(!consultantInteraction?.actions || consultantInteraction.actions.includes("generate_and_finish")) && (
                              <button className="finishButton" type="button" onClick={finishConversation}>整理画布，结束对话</button>
                            )}
                          </div>
                        </aside>
                      )}

                      {!sessionComplete && canvasInquiry?.status === "updating" && (
                        <aside className="closureOffer canvasInquiryReadyOffer" role="status" aria-label="正在根据词条讨论更新画布">
                          <div>
                            <strong>正在把“{canvasInquiry.label}”的一致结果写回画布</strong>
                            <span>系统会核对原对话、刚才的讨论与旧画布；旧版仍会保留，并标记为已有新版。</span>
                          </div>
                        </aside>
                      )}

                      {consultantInteraction?.type === "canvas_recovery" && (
                        <aside className="closureOffer canvasRecoveryOffer">
                          <div>
                            <strong>画布暂时保持空白</strong>
                            <span>当前原话还不足以支持具体编码。你可以补充一个最重要的缺口，也可以保留空白结束。</span>
                          </div>
                          <div>
                            <button type="button" onClick={clarifyClosureUnknowns}>补充一点</button>
                            <button type="button" onClick={keepEmptyCanvas}>保留空白</button>
                          </div>
                        </aside>
                      )}
                    </ConversationTranscript>
                  </div>

                  {failedCanvasCommand && !isSending && (
                    <aside className="closureOffer canvasRetryOffer" role="alert">
                      <div>
                        <strong>刚才的画布整理没有完成</strong>
                        <span>对话、内部原话记录和现有画布都已保留，可以按原选择直接重试。</span>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={failedCanvasCommand === "finish"
                            ? finishConversation
                            : failedCanvasCommand === "inquiry"
                              ? () => updateCanvasFromInquiry("user_end")
                              : createCheckpoint}
                        >
                          {failedCanvasCommand === "finish"
                            ? "重试整理并结束"
                            : failedCanvasCommand === "inquiry"
                              ? "重试词条更新"
                              : "重试整理并继续"}
                        </button>
                      </div>
                    </aside>
                  )}

                  {conversationState.safety.supervisorActive && (
                    <aside className="safetySupervisorActions" aria-label="安全状态快捷回复">
                      <strong>安全督察正在处理即时安全</strong>
                      <div>
                        {(conversationState.safety.supervisorPhase === "connect"
                          ? ["正在联系", "已联系", "暂时无法联系"]
                          : ["安全", "不安全", "不确定"]
                        ).map((answer) => (
                          <button type="button" onClick={() => void runTurn(answer)} disabled={isSending} key={answer}>{answer}</button>
                        ))}
                      </div>
                    </aside>
                  )}
                  {firstVisitDemo ? null : sessionComplete ? (
                    <>
                    <AtmosphereEcho atmosphere={atmosphere} onFeedback={updateAtmosphereEchoFeedback} />
                    <div className="sessionCompleteCard">
                      <strong>{conversationState.safety.supervisorPhase === "close"
                        ? "安全流程已结束，本对话保持关闭"
                        : consultantInteraction?.type === "canvas_recovery"
                        ? "本次对话已结束，画布保持空白"
                        : "本次信息收集已完成"}</strong>
                      <p>{conversationState.safety.supervisorPhase === "close"
                        ? "普通六层咨询不会在这段对话中自动恢复。需要时请继续联系现实中的可信任者或紧急支持。"
                        : consultantInteraction?.type === "canvas_recovery"
                        ? "上方已经明确展示未记录层，没有用推测补齐内容。"
                        : "完整描述和六层画布已留在上方；右侧编码仍可修正。"}</p>
                      <button type="button" onClick={resetAll}>重新开始</button>
                    </div>
                    </>
                  ) : (
                    <form className="composer" onSubmit={submitMessage}>
                      {canvasInquiry && (
                        <div className="canvasInquiryFocus" aria-label={`正在讨论编码 ${canvasInquiry.code} ${canvasInquiry.label}`}>
                          <span>正在讨论</span>
                          <strong><code>{canvasInquiry.code}</code>{canvasInquiry.label}</strong>
                          <button
                            type="button"
                            onClick={() => updateCanvasFromInquiry("user_end")}
                            disabled={isSending}
                          >
                            {canvasInquiry.status === "updating" ? "正在更新" : "结束并更新画布"}
                          </button>
                        </div>
                      )}
                      <textarea
                        ref={composerRef}
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        onKeyDown={handleComposerKeyDown}
                        placeholder={canvasInquiry
                          ? `说说“${canvasInquiry.label}”哪里不贴近，或你还想弄清什么…`
                          : isSending
                            ? "本轮已经保存，回应出现后可以继续说…"
                            : "回答当前问题，也可以直接纠正 AI 的理解…"}
                        aria-label="输入对话内容"
                        aria-disabled={isSending}
                        readOnly={isSending}
                      />
                      <div className="composerFooter">
                        <div className="conversationControls">
                          <button type="button" onClick={createCheckpoint} disabled={isSending || userTurnCount === 0}>整理并继续</button>
                          <button className="finishButton" type="button" onClick={finishConversation} disabled={isSending || userTurnCount === 0}>整理并结束</button>
                        </div>
                        <span>{isSending ? "本轮已保存 · 不需要重复发送" : "Enter 发送 · Shift + Enter 换行"}</span>
                        <button className="sendButton" type="submit" disabled={isSending || !input.trim()}>
                          {isSending ? "记录中" : "发送"}
                        </button>
                      </div>
                    </form>
                  )}
                  </div>

                  {preferences.style.locked && !firstVisitDemo && (
                    <div className="lockedStyleSummary" aria-label="本次自我理解助手表达风格">
                      <span>本次人格</span>
                      <strong>{consultantPersonaLabels[preferences.style.preset]}{preferences.style.customized ? " · 自定义" : ""}</strong>
                      <small>已锁定；新建对话可重新设置</small>
                    </div>
                  )}
                </>
              )}
            </div>
        </section>

        
      </div>

      <>
          <aside className="conversationUtilityRail" aria-label="对话记录工具">
            {conversationUtilityButtons("rail")}
          </aside>

          {canvasInspectorOpen && (
            <>
              <button className="canvasScrim" type="button" onClick={() => setCanvasInspectorOpen(false)} aria-label="关闭编码记录" />
              <aside className="canvasInspector" role="dialog" aria-modal="true" aria-label="悬浮编码记录">
                <header className="inspectorHeader">
                  <div>
                    <p className="eyebrow">Living canvas</p>
                    <h2>编码检查器</h2>
                  </div>
                  <button type="button" onClick={() => setCanvasInspectorOpen(false)} aria-label="关闭">×</button>
                </header>

                <div className="inspectorTabs" role="tablist" aria-label="编码检查器视图">
                  <button className={canvasInspectorTab === "current" ? "inspectorTabActive" : ""} type="button" onClick={() => setCanvasInspectorTab("current")} role="tab" aria-selected={canvasInspectorTab === "current"}>当前编码</button>
                  <button className={canvasInspectorTab === "history" ? "inspectorTabActive" : ""} type="button" onClick={() => setCanvasInspectorTab("history")} role="tab" aria-selected={canvasInspectorTab === "history"}>更新记录</button>
                </div>

                {canvasInspectorTab === "current" && selectedCanvasRecord && selectedCanvasItem ? (
                  <CanvasRecordDetail
                    layer={selectedCanvasRecord.layer}
                    item={selectedCanvasItem}
                    inquiryActive={canvasInquiry?.layer === selectedCanvasRecord.layer && canvasInquiry.code === selectedCanvasItem.code}
                    readOnly={firstVisitDemo}
                    onBack={() => setSelectedCanvasRecord(null)}
                    onConfirm={() => confirmCanvasItem(selectedCanvasRecord.layer, selectedCanvasItem)}
                    onDiscuss={() => beginCanvasInquiry(selectedCanvasRecord.layer, selectedCanvasItem)}
                    onDelete={() => removeCanvasItem(selectedCanvasRecord.layer, selectedCanvasItem.code)}
                  />
                ) : canvasInspectorTab === "current" ? (
                  <div className="inspectorCurrent">
                    <div className="inspectorOverview">
                      <Emblem canvas={canvas} />
                      <div>
                        <strong>{selectedCount}</strong>
                        <span>个线索</span>
                        <small>{coverage}/6 层已有记录</small>
                      </div>
                    </div>
                    <div className="inspectorLayers">
                      {layerIds.map((layer) => (
                        <section className={canvas[layer].length ? "inspectorLayer layerHasItems" : "inspectorLayer"} key={layer}>
                          <header><b>{layer}</b><strong>{layerLabels[layer]}</strong><small>{canvas[layer].length || "—"}</small></header>
                          {canvas[layer].map((item) => {
                            const entry = entryByCode.get(item.code);
                            if (!entry) return null;
                            return (
                              <button
                                className="inspectorCode"
                                type="button"
                                key={item.code}
                                onClick={() => inspectCanvasItem(layer, item)}
                                aria-label={`查看理论依据与记录详情：${entry.label}`}
                              >
                                <i style={{ backgroundColor: entry.hex }} />
                                <div className="inspectorCodeBody">
                                  <div className="inspectorCodeTitle">
                                    <b>{entry.label}</b>
                                    <code>{entry.code}</code>
                                  </div>
                                  {layer === "6" && <span className={`relationBadge relation-${item.relation}`}>{canvasRelationDisplayLabel(layer, item.relation)}</span>}
                                  <small className="inspectorEvidence">{canvasItemDisplayEvidence(item)}</small>
                                </div>
                                <span aria-hidden="true">›</span>
                              </button>
                            );
                          })}
                        </section>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="historyList">
                    {canvasHistory.length ? canvasHistory.map((item) => (
                      <article key={item.id}>
                        <span>{new Date(item.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span>
                        <div><strong>{item.label}</strong><p>{item.detail}</p></div>
                      </article>
                    )) : (
                      <div className="historyEmpty">对话产生新增、替换或移除时，会记录在这里。</div>
                    )}
                  </div>
                )}

                <footer className="inspectorActions">
                  <button type="button" onClick={copyCanvas}>复制结构</button>
                  <button type="button" onClick={openCanvasExportDialog}>下载画布</button>
                </footer>
              </aside>
            </>
          )}
        </>

      {exportDialogOpen && (
        <>
          <button className="canvasScrim exportScrim" type="button" onClick={() => setExportDialogOpen(false)} aria-label="关闭下载设置" />
          <section className="canvasExportDialog" role="dialog" aria-modal="true" aria-labelledby="canvas-export-title">
            <header>
              <div><p className="eyebrow">Export</p><h2 id="canvas-export-title">下载六层画布</h2></div>
              <button type="button" onClick={() => setExportDialogOpen(false)} aria-label="关闭">×</button>
            </header>
            <div className="exportFormats" role="group" aria-label="下载格式">
              <button className={exportFormat === "pdf" ? "exportFormatActive" : ""} type="button" onClick={() => setExportFormat("pdf")}>打印 / PDF</button>
              <button className={exportFormat === "png" ? "exportFormatActive" : ""} type="button" onClick={() => setExportFormat("png")}>PNG 图片</button>
              <button className={exportFormat === "json" ? "exportFormatActive" : ""} type="button" onClick={() => { setExportFormat("json"); setExportGeneratedImage(false); }}>JSON 数据</button>
            </div>
            <div className="exportOptions">
              <label className="exportRequired"><input type="checkbox" checked disabled /><span><b>六层画布</b><small>始终包含当前编码与发生关系</small></span></label>
              <label><input type="checkbox" checked={exportDetails} onChange={(event) => setExportDetails(event.target.checked)} /><span><b>编码详情与证据</b><small>理论描述、匹配状况和选择根据</small></span></label>
              <label><input type="checkbox" checked={exportHistory} onChange={(event) => setExportHistory(event.target.checked)} /><span><b>确认与修改记录</b><small>包含撤回记录</small></span></label>
              <label className="summaryExportOption"><input type="checkbox" checked={exportSummary} onChange={(event) => setExportSummary(event.target.checked)} /><span><b>自我理解助手整理</b><small>包含可修正理解，不等同于已确认的编码事实</small></span></label>
              <label className="imageryExportOption">
                <input
                  type="checkbox"
                  checked={exportGeneratedImage}
                  disabled={exportFormat === "json" || !latestGeneratedImage || typeof latestGeneratedImageUrl !== "string"}
                  onChange={(event) => setExportGeneratedImage(event.target.checked)}
                />
                <span>
                  <b>AI 生成意象图</b>
                  <small>{exportFormat === "json"
                    ? "仅适用于打印 / PDF 与 PNG 图片"
                    : !latestGeneratedImage
                      ? "当前对话还没有生成过意象图"
                      : typeof latestGeneratedImageUrl !== "string"
                        ? "最近一张意象图尚未从本机资产库载入"
                        : `加入最近生成的${generatedImageStyleLabels[latestGeneratedImage.style]}，默认不勾选`}</small>
                </span>
              </label>
            </div>
            {exportSummary && !latestConsultantSummary() && <p className="exportWarning">当前对话还没有可加入的阶段或最终整理。</p>}
            <footer>
              <button type="button" onClick={() => setExportDialogOpen(false)}>取消</button>
              <button className="primaryExportAction" type="button" onClick={() => void completeCanvasExport()}>{exportFormat === "pdf" ? "打开打印视图" : "下载"}</button>
            </footer>
          </section>
        </>
      )}

      {conversationExportOpen && (
        <>
          <button className="canvasScrim exportScrim" type="button" onClick={() => !conversationExportRendering && setConversationExportOpen(false)} aria-label="关闭对话长图下载确认" />
          <section className="conversationExportDialog" role="dialog" aria-modal="true" aria-labelledby="conversation-export-title">
            <header>
              <div><p className="eyebrow">Private export</p><h2 id="conversation-export-title">下载当前对话长图</h2></div>
              <button type="button" disabled={conversationExportRendering} onClick={() => setConversationExportOpen(false)} aria-label="关闭">×</button>
            </header>
            <div>
              <strong>这张 PNG 会包含当前对话的全部原始内容</strong>
              <p>聊天气泡、时间、画布卡片和本机生成图片都会保留。输入框草稿、对话管理按钮和悬浮工具不会进入图片。</p>
              <p className="conversationExportPrivacy">内容可能包含隐私，请确认保存位置和后续分享对象。</p>
            </div>
            <footer>
              <button type="button" disabled={conversationExportRendering} onClick={() => setConversationExportOpen(false)}>取消</button>
              <button className="primaryExportAction" type="button" disabled={conversationExportRendering} onClick={() => void exportConversationLongImage()}>
                {conversationExportRendering ? "正在生成单张长图…" : "确认并下载 PNG"}
              </button>
            </footer>
          </section>
        </>
      )}

      {imageGenerationDialogOpen && (
        <>
          <button className="canvasScrim imageGenerationScrim" type="button" onClick={() => !imageGenerationPending && setImageGenerationDialogOpen(false)} aria-label="关闭意象图设置" />
          <section className="imageGenerationDialog" role="dialog" aria-modal="true" aria-labelledby="image-generation-title">
            <header>
              <div><p className="eyebrow">Hy-Image-3.0 · Local</p><h2 id="image-generation-title">生成情绪意象图</h2></div>
              <button type="button" disabled={imageGenerationPending} onClick={() => setImageGenerationDialogOpen(false)} aria-label="关闭">×</button>
            </header>
            <section className="imageGenerationBoundary">
              <strong>只发送你勾选的编码与固定色值</strong>
              <p>不会发送聊天原文、证据摘录或自由 Prompt。图片是一种开放的视觉转译，不代表诊断或人格画像。</p>
            </section>
            <section className="imageStyleOptions" aria-label="选择视觉方式">
              {generatedImageStyles.map((style) => (
                <button className={imageGenerationStyle === style ? "active" : ""} type="button" onClick={() => setImageGenerationStyle(style)} key={style}>
                  {generatedImageStyleLabels[style]}
                </button>
              ))}
            </section>
            <section className="imageCodeOptions" aria-label="选择用于生图的画布编码">
              {imageGenerationCandidates.map(({ layer, item }) => {
                const entry = entryByCode.get(item.code);
                if (!entry) return null;
                const selected = imageGenerationSelections.includes(item.code);
                return (
                  <label className={selected ? "selected" : ""} key={item.code}>
                    <input type="checkbox" checked={selected} onChange={() => toggleImageGenerationSelection(item.code)} disabled={!selected && imageGenerationSelections.length >= 12} />
                    <i style={{ background: entry.hex }} />
                    <span><strong>{entry.label}</strong><small>{layerLabels[layer]} · {item.status === "proposed" ? "尚未确认，需你主动加入" : canvasStatusLabels[item.status]}</small></span>
                    <code>{item.code}</code>
                  </label>
                );
              })}
            </section>
            <footer>
              <span>已选 {imageGenerationSelections.length}/12 · 今日 {imageGenerationState.usage.attempts}/{imageGenerationState.usage.dailyLimit} 次 · 参考约 ¥0.20/张，以控制台账单为准</span>
              <button className="primaryExportAction" type="button" disabled={imageGenerationPending || !imageGenerationSelections.length} onClick={() => void generateMoodImage()}>
                {imageGenerationPending ? "正在生成并保存…" : "生成 1 张意象图"}
              </button>
            </footer>
          </section>
        </>
      )}

      {conversationExportMirrorOpen && (
        <div className="conversationExportStage" aria-hidden="true">
          <div className="conversationExportFrame" ref={conversationExportRef}>
            <div className="wechatTitlebar">
              <span>{safetySupervisorVisible ? "安全督察" : consultantPersonaLabels[preferences.style.preset]}</span>
              <small>{activeThread?.title || "自我理解对话"}</small>
            </div>
            <ConversationTranscript
              messages={messages}
              preferences={preferences}
              imageUrls={generatedImageUrls}
              onInspectCanvas={() => undefined}
              onDownloadCanvas={() => undefined}
              onDownloadImage={() => undefined}
              exportMode
            />
          </div>
        </div>
      )}
    </main>
    <AtmosphereInspector
      open={atmosphereInspectorOpen}
      atmosphere={atmosphere}
      motionPreference={atmosphereMotion}
      onClose={() => setAtmosphereInspectorOpen(false)}
      onMotionPreference={setAtmosphereMotion}
      onDismissSignal={dismissActiveAtmosphereSignal}
    />
    </ConversationEnvironment>
  );
}
