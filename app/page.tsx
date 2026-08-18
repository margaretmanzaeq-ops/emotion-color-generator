"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  conversationStageIds,
  conversationStageLabels,
  createConversationState,
  createEmptyCanvas,
  entries,
  entryByCode,
  layerTheoryRules,
  layerIds,
  layerLabels,
  layerShortLabels,
  sanitizeCanvas,
  sanitizeConversationState,
  theoryReferences,
  type ColorEntry,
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
  type SupervisionResponse,
} from "@/lib/conversation-runtime";
import { deleteConversationDebugLogs } from "@/lib/debug-log-client";
import {
  applySupervisionCheckpoint,
  isNewerSupervisionCheckpoint,
  retargetLateSupervisionWarning,
  sanitizeSupervisionCheckpoint,
  type SupervisionCheckpoint,
} from "@/lib/supervision";

type ExperienceMode = "direct" | "assessment" | "roleplay";
type ConversationMode = Exclude<ExperienceMode, "direct">;
type ChatView = "wide" | "phone";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sentAt?: string;
};

type ToolTrace = {
  tool: string;
  label: string;
  detail: string;
};

type CanvasHistoryItem = {
  id: string;
  label: string;
  detail: string;
  createdAt: string;
};

type ApiState = {
  checked: boolean;
  configured: boolean;
  model: string;
  knowledgeChannel?: string;
  knowledgeRuleCount?: number;
  demoMode?: boolean;
};

type RoleplayConfig = {
  scene: string;
  userRole: string;
  aiRole: string;
  goal: string;
};

type ConversationSession = {
  messages: ChatMessage[];
  input: string;
  userTurnCount: number;
  sessionComplete: boolean;
  roleplayStarted: boolean;
  conversationState: ConversationState;
};

type ConversationThread = ConversationSession & {
  id: string;
  mode: ConversationMode;
  title: string;
  createdAt: string;
  updatedAt: string;
  canvas: EmotionCanvas;
  canvasHistory: CanvasHistoryItem[];
  preferences: UserPreferences;
  roleplay: RoleplayConfig;
  contextVersion: number;
  checkpoint: ConversationContextCheckpoint;
  supervisionCheckpoint: SupervisionCheckpoint | null;
  supervisionStatus: "idle" | "pending" | "ready" | "failed";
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

const modeMeta: Record<ExperienceMode, { index: string; title: string; description: string }> = {
  direct: {
    index: "01",
    title: "直接记录",
    description: "按六层浏览解释清楚的选项，由你自己选择，不经过 AI 推断。",
  },
  assessment: {
    index: "02",
    title: "自我理解对话",
    description: "AI 帮你辨认体验、关系和内在冲突，不替你下结论或解决现实问题。",
  },
  roleplay: {
    index: "03",
    title: "角色扮演",
    description: "独立探索互动情景；虚构内容不会自动写入你的情绪画布。",
  },
};

const closureReadinessLabels: Record<ConversationState["closureReadiness"], string> = {
  exploring: "继续测量",
  nearly_ready: "数据仍在收敛",
  ready: "数据已收敛",
};

const stageNextStepDefaults: Record<ConversationState["stage"], string> = {
  context: "补充事件、人物和触发点",
  experience: "看看这件事在身心和情绪上留下了什么",
  meaning: "了解你如何理解这件事，以及它意味着什么",
  needs: "确认你想保护、恢复或改变什么",
  action: "寻找一个现实中可以尝试的回应",
  closure: "核对这份理解，并决定是否整理成描述",
};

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
  tone: "平衡",
  focus: "梳理",
  customInstruction: "",
  remember: true,
};

const defaultRoleplay: RoleplayConfig = {
  scene: "",
  userRole: "我自己",
  aiRole: "对话中的另一方",
  goal: "看清我在互动中的感受、需要和应对方式",
};

const legacyPreferenceStorageKey = "emotion-canvas-preferences-v1";
const legacyWorkspaceStorageKey = "moodlens-local-workspace-v2";
const previousWorkspaceStorageKey = "moodlens-local-workspace-v4";
const workspaceStorageKey = "moodlens-local-workspace-v5";

function emptyCheckpoint(): ConversationContextCheckpoint {
  return {
    contextVersion: 1,
    compactedMessageCount: 0,
    recentMessageCount: 0,
    estimatedCharacters: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

function createConversationThread(
  mode: ConversationMode,
  id: string,
  title = mode === "assessment" ? "新的自我理解对话" : "新的角色扮演",
): ConversationThread {
  const now = new Date().toISOString();
  return {
    id,
    mode,
    title,
    createdAt: now,
    updatedAt: now,
    messages: mode === "assessment" ? assessmentWelcome.map((message) => ({ ...message })) : [],
    input: "",
    userTurnCount: 0,
    sessionComplete: false,
    roleplayStarted: false,
    conversationState: createConversationState(),
    canvas: createEmptyCanvas(),
    canvasHistory: [],
    preferences: { ...defaultPreferences },
    roleplay: { ...defaultRoleplay },
    contextVersion: 1,
    checkpoint: emptyCheckpoint(),
    supervisionCheckpoint: null,
    supervisionStatus: "idle",
  };
}

function createConversationWorkspace(): ConversationWorkspace {
  const assessment = createConversationThread("assessment", "assessment-default");
  const roleplay = createConversationThread("roleplay", "roleplay-default");
  return {
    threads: {
      [assessment.id]: assessment,
      [roleplay.id]: roleplay,
    },
    order: [assessment.id, roleplay.id],
    activeByMode: {
      assessment: assessment.id,
      roleplay: roleplay.id,
    },
  };
}

function sanitizeChatMessages(value: unknown, fallback: ChatMessage[]) {
  if (!Array.isArray(value)) return fallback;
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
    return [{
      id: typeof message.id === "string" ? message.id : makeId(message.role),
      role: message.role,
      content: message.content.slice(0, 4000),
      sentAt: typeof message.sentAt === "string" ? message.sentAt.slice(0, 40) : undefined,
    }];
  });
  return messages.length ? messages : fallback;
}

function sanitizeConversationSession(
  value: unknown,
  fallback: ConversationSession,
): ConversationSession {
  const raw = value && typeof value === "object" ? value as Partial<ConversationSession> : {};
  return {
    messages: sanitizeChatMessages(raw.messages, fallback.messages),
    input: typeof raw.input === "string" ? raw.input.slice(0, 4000) : "",
    userTurnCount:
      typeof raw.userTurnCount === "number"
        ? Math.max(0, Math.min(999, Math.floor(raw.userTurnCount)))
        : fallback.userTurnCount,
    sessionComplete: Boolean(raw.sessionComplete),
    roleplayStarted: Boolean(raw.roleplayStarted),
    conversationState: sanitizeConversationState(raw.conversationState, fallback.conversationState),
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
    }];
  }).slice(0, 60);
}

function sanitizeRoleplayConfig(value: unknown): RoleplayConfig {
  const raw = value && typeof value === "object" ? value as Partial<RoleplayConfig> : {};
  return {
    scene: typeof raw.scene === "string" ? raw.scene.slice(0, 800) : "",
    userRole: typeof raw.userRole === "string" ? raw.userRole.slice(0, 120) : defaultRoleplay.userRole,
    aiRole: typeof raw.aiRole === "string" ? raw.aiRole.slice(0, 120) : defaultRoleplay.aiRole,
    goal: typeof raw.goal === "string" ? raw.goal.slice(0, 300) : defaultRoleplay.goal,
  };
}

function sanitizePreferences(value: unknown): UserPreferences {
  const raw = value && typeof value === "object" ? value as Partial<UserPreferences> : {};
  return {
    tone: raw.tone === "温和" || raw.tone === "直接" ? raw.tone : "平衡",
    focus: raw.focus === "倾听" || raw.focus === "行动" ? raw.focus : "梳理",
    customInstruction: typeof raw.customInstruction === "string"
      ? raw.customInstruction.slice(0, 800)
      : "",
    remember: raw.remember !== false,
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
  const mode: ConversationMode = raw.mode === "roleplay" ? "roleplay" : "assessment";
  const session = sanitizeConversationSession(raw, fallback);
  return {
    ...session,
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.slice(0, 120) : fallback.id,
    mode,
    title: typeof raw.title === "string" && raw.title.trim()
      ? raw.title.trim().slice(0, 42)
      : fallback.title,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt.slice(0, 40) : fallback.createdAt,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.slice(0, 40) : fallback.updatedAt,
    canvas: sanitizeCanvas(raw.canvas),
    canvasHistory: sanitizeCanvasHistory(raw.canvasHistory),
    preferences: sanitizePreferences(raw.preferences),
    roleplay: sanitizeRoleplayConfig(raw.roleplay),
    contextVersion: typeof raw.contextVersion === "number"
      ? Math.max(1, Math.min(1_000_000, Math.floor(raw.contextVersion)))
      : fallback.contextVersion,
    checkpoint: sanitizeCheckpoint(raw.checkpoint),
    supervisionCheckpoint: sanitizeSupervisionCheckpoint(raw.supervisionCheckpoint),
    supervisionStatus: raw.supervisionStatus === "pending" || raw.supervisionStatus === "ready" || raw.supervisionStatus === "failed"
      ? raw.supervisionStatus
      : "idle",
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
      const rawThread = threadValue as Partial<ConversationThread>;
      const mode: ConversationMode = rawThread.mode === "roleplay" ? "roleplay" : "assessment";
      const threadFallback = createConversationThread(mode, id);
      const thread = sanitizeConversationThread(threadValue, threadFallback);
      return thread.id ? [[thread.id, thread]] : [];
    }),
  );
  const validOrder = Array.isArray(raw.order)
    ? raw.order.filter((id): id is string => typeof id === "string" && Boolean(threads[id]))
    : [];
  const order = [...new Set([...validOrder, ...Object.keys(threads)])].slice(-30);

  for (const mode of ["assessment", "roleplay"] as ConversationMode[]) {
    if (!order.some((id) => threads[id]?.mode === mode)) {
      const thread = fallback.threads[fallback.activeByMode[mode]];
      threads[thread.id] = thread;
      order.push(thread.id);
    }
  }

  const activeByMode = Object.fromEntries(
    (["assessment", "roleplay"] as ConversationMode[]).map((mode) => {
      const requested = raw.activeByMode?.[mode];
      const active = typeof requested === "string" && threads[requested]?.mode === mode
        ? requested
        : order.findLast((id) => threads[id]?.mode === mode)!;
      return [mode, active];
    }),
  ) as Record<ConversationMode, string>;

  return { threads, order, activeByMode };
}

function migrateLegacyWorkspace(
  value: Record<string, unknown>,
  legacyPreferences: UserPreferences,
) {
  const workspace = createConversationWorkspace();
  const legacyCanvas = sanitizeCanvas(value.canvas);
  const legacyHistory = sanitizeCanvasHistory(value.canvasHistory);
  const legacyRoleplay = sanitizeRoleplayConfig(value.roleplay);
  const rawSessions = value.sessions && typeof value.sessions === "object"
    ? value.sessions as Partial<Record<ConversationMode, unknown>>
    : {};

  for (const mode of ["assessment", "roleplay"] as ConversationMode[]) {
    const id = workspace.activeByMode[mode];
    const fallback = workspace.threads[id];
    const session = sanitizeConversationSession(rawSessions[mode], fallback);
    workspace.threads[id] = {
      ...fallback,
      ...session,
      canvas: legacyCanvas,
      canvasHistory: legacyHistory,
      preferences: legacyPreferences,
      roleplay: legacyRoleplay,
      title: session.userTurnCount
        ? mode === "assessment" ? "已迁移的自我理解对话" : "已迁移的角色扮演"
        : fallback.title,
    };
  }

  const savedMode: ExperienceMode = value.mode === "assessment" || value.mode === "roleplay"
    ? value.mode
    : "direct";
  const activeMode: ConversationMode = savedMode === "roleplay" ? "roleplay" : "assessment";
  return {
    workspace,
    mode: savedMode,
    chatView: value.chatView === "phone" ? "phone" as const : "wide" as const,
    activeLayer: layerIds.includes(value.activeLayer as LayerId) ? value.activeLayer as LayerId : "1" as const,
    activeConversationId: workspace.activeByMode[activeMode],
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

function messageDelay(content: string, index: number) {
  const base = index === 0 ? 240 : 420;
  return Math.min(1_250, base + content.length * 9);
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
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
  const printPoints = (points: Array<{ x: number; y: number }>) =>
    points.map((point) => `${stableNumber(point.x)} ${stableNumber(point.y)}`).join(" L ");
  return `M ${printPoints(outerPoints)} L ${printPoints(innerPoints)} Z`;
}

function Emblem({ canvas }: { canvas: EmotionCanvas }) {
  const bands = layerIds.map((layer) => {
    const selected = canvas[layer].flatMap((item) => {
      const entry = entryByCode.get(item.code);
      return entry ? [entry] : [];
    });
    return selected.length
      ? selected
      : [{ code: `empty-${layer}`, label: "未记录", hex: "#d9deda", metaphor: "" }];
  });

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

const layerGuidance: Record<LayerId, string> = {
  "1": "整体状态只描述基调、能量和清晰度，不等于具体情绪。",
  "2": "只选择实际观察到的身体反应或行动冲动，不能据此自动推断情绪。",
  "3": "具体情绪词优先；方向已知但无法细分时才使用家族码，也允许多种情绪并存。",
  "4": "记录你如何理解这件事，而不是把主观评价当成客观事实。",
  "5": "记录此刻希望保护、恢复或满足的条件，优先级由你决定。",
  "6": "记录已经选择、计划或尝试的回应，行动不能反向证明情绪判断。",
};

function entryExplanation(layer: LayerId, entry: ColorEntry) {
  return `${entry.definition} ${layerGuidance[layer]}`;
}

function ChatAvatar({ role }: { role: ChatMessage["role"] }) {
  return <span className={`chatAvatar avatar-${role}`}>{role === "assistant" ? "M" : "我"}</span>;
}

export default function Home() {
  const [mode, setMode] = useState<ExperienceMode>("direct");
  const [chatView, setChatView] = useState<ChatView>("wide");
  const [messages, setMessages] = useState<ChatMessage[]>(assessmentWelcome);
  const [input, setInput] = useState("");
  const [canvas, setCanvas] = useState<EmotionCanvas>(() => createEmptyCanvas());
  const [preferences, setPreferences] = useState<UserPreferences>(defaultPreferences);
  const [roleplay, setRoleplay] = useState<RoleplayConfig>(defaultRoleplay);
  const [roleplayStarted, setRoleplayStarted] = useState(false);
  const [conversationState, setConversationState] = useState<ConversationState>(() => createConversationState());
  const [supervisionCheckpoint, setSupervisionCheckpoint] = useState<SupervisionCheckpoint | null>(null);
  const [supervisionStatus, setSupervisionStatus] = useState<ConversationThread["supervisionStatus"]>("idle");
  const [activeLayer, setActiveLayer] = useState<LayerId>("1");
  const [directSearch, setDirectSearch] = useState("");
  const [userTurnCount, setUserTurnCount] = useState(0);
  const [sessionComplete, setSessionComplete] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [deliveryStatus, setDeliveryStatus] = useState<"thinking" | "typing">("thinking");
  const [showConvergenceActions, setShowConvergenceActions] = useState(false);
  const [traces, setTraces] = useState<ToolTrace[]>([]);
  const [canvasHistory, setCanvasHistory] = useState<CanvasHistoryItem[]>([]);
  const [canvasInspectorOpen, setCanvasInspectorOpen] = useState(false);
  const [canvasInspectorTab, setCanvasInspectorTab] = useState<"current" | "history">("current");
  const [unseenCanvasUpdates, setUnseenCanvasUpdates] = useState(0);
  const [preferenceSuggestion, setPreferenceSuggestion] = useState<string | null>(null);
  const [apiState, setApiState] = useState<ApiState>({
    checked: false,
    configured: false,
    model: "deepseek-v4-flash",
  });
  const [runMeta, setRunMeta] = useState<{ latencyMs?: number; totalTokens?: number }>({});
  const [notice, setNotice] = useState("请选择一种方式开始；每个对话都有独立画布与上下文");
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState("assessment-default");
  const [conversationWorkspace, setConversationWorkspace] = useState<ConversationWorkspace>(
    createConversationWorkspace,
  );
  const messageEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const conversationWorkspaceRef = useRef<ConversationWorkspace>(conversationWorkspace);
  const activeConversationIdRef = useRef(activeConversationId);
  const sendingRef = useRef(false);
  const startedTurnNumbersRef = useRef<Record<string, number>>({});

  const conversationThreads = useMemo(() => {
    const visibleMode = mode === "direct"
      ? conversationWorkspace.threads[activeConversationId]?.mode
      : mode;
    return conversationWorkspace.order
      .map((id) => conversationWorkspace.threads[id])
      .filter((thread): thread is ConversationThread => Boolean(thread) && thread.mode === visibleMode)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }, [activeConversationId, conversationWorkspace, mode]);

  const activeThread = conversationWorkspace.threads[activeConversationId];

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
      roleplayStarted,
      conversationState,
      supervisionCheckpoint,
      supervisionStatus,
      canvas,
      canvasHistory,
      preferences: preferences.remember ? preferences : { ...defaultPreferences },
      roleplay,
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
    setRoleplayStarted(thread.roleplayStarted);
    setConversationState(thread.conversationState);
    setSupervisionCheckpoint(thread.supervisionCheckpoint);
    setSupervisionStatus(thread.supervisionStatus);
    setCanvas(thread.canvas);
    setCanvasHistory(thread.canvasHistory);
    setPreferences(thread.preferences);
    setRoleplay(thread.roleplay);
    setTraces([]);
    setCanvasInspectorOpen(false);
    setPreferenceSuggestion(null);
    setShowConvergenceActions(false);
    setRunMeta({});
  }

  const selectedCount = useMemo(
    () => layerIds.reduce((total, layer) => total + canvas[layer].length, 0),
    [canvas],
  );
  const coverage = useMemo(
    () => layerIds.filter((layer) => canvas[layer].length > 0).length,
    [canvas],
  );
  const directEntries = useMemo(() => {
    const query = directSearch.trim().toLocaleLowerCase("zh-CN");
    return entries.filter((entry) => {
      if (!entry.code.startsWith(`${activeLayer}.`) || entry.code.endsWith(".99")) return false;
      if (!query) return true;
      return `${entry.label}${entry.definition}${entry.boundary}${entry.metaphor}${entry.code}`
        .toLocaleLowerCase("zh-CN")
        .includes(query);
    });
  }, [activeLayer, directSearch]);

  useEffect(() => {
    const currentStoredWorkspace = window.localStorage.getItem(workspaceStorageKey);
    const previousStoredWorkspace = currentStoredWorkspace
      ? null
      : window.localStorage.getItem(previousWorkspaceStorageKey);
    const storedWorkspace = currentStoredWorkspace ?? previousStoredWorkspace;
    if (storedWorkspace) {
      try {
        const saved = JSON.parse(storedWorkspace) as Record<string, unknown>;
        const workspace = sanitizeConversationWorkspace(saved.workspace);
        const savedMode: ExperienceMode = saved.mode === "assessment" || saved.mode === "roleplay"
          ? saved.mode
          : "direct";
        const savedView: ChatView = saved.chatView === "phone" ? "phone" : "wide";
        const savedLayer = layerIds.includes(saved.activeLayer as LayerId)
          ? saved.activeLayer as LayerId
          : "1";
        const activeMode: ConversationMode = savedMode === "roleplay" ? "roleplay" : "assessment";
        const requestedId = typeof saved.activeConversationId === "string"
          ? saved.activeConversationId
          : workspace.activeByMode[activeMode];
        const activeId = workspace.threads[requestedId]
          ? requestedId
          : workspace.activeByMode[activeMode];
        const thread = workspace.threads[activeId];
        conversationWorkspaceRef.current = workspace;
        queueMicrotask(() => {
          setConversationWorkspace(workspace);
          setMode(savedMode);
          setChatView(savedView);
          setActiveLayer(savedLayer);
          loadConversationThread(thread);
          setWorkspaceHydrated(true);
          setNotice(previousStoredWorkspace
             ? "旧工作区已迁移到 v5；对话、画布和上下文保持不变"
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
            setConversationWorkspace(migrated.workspace);
            setMode(migrated.mode);
            setChatView(migrated.chatView);
            setActiveLayer(migrated.activeLayer);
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
  }, []);

  useEffect(() => {
    if (!workspaceHydrated) return;
    const existing = conversationWorkspace.threads[activeConversationId];
    if (!existing) return;
    const thread: ConversationThread = {
      ...existing,
      messages,
      input,
      userTurnCount,
      sessionComplete,
      roleplayStarted,
      conversationState,
      supervisionCheckpoint,
      supervisionStatus,
      canvas,
      canvasHistory,
      preferences: preferences.remember ? preferences : { ...defaultPreferences },
      roleplay,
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
          version: 4,
          mode,
          chatView,
          activeLayer,
          activeConversationId,
          workspace,
        }),
      );
    }, 120);
    return () => window.clearTimeout(saveTimer);
  }, [
    workspaceHydrated,
    mode,
    chatView,
    canvas,
    roleplay,
    activeLayer,
    canvasHistory,
    messages,
    input,
    userTurnCount,
    sessionComplete,
    roleplayStarted,
    conversationState,
    supervisionCheckpoint,
    supervisionStatus,
    preferences,
    activeConversationId,
    conversationWorkspace,
  ]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, isSending]);

  useEffect(() => {
    if (!canvasInspectorOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setCanvasInspectorOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [canvasInspectorOpen]);

  function updatePreferences(patch: Partial<UserPreferences>) {
    setPreferences((current) => ({ ...current, ...patch }));
  }

  function recordCanvasEvents(events: Array<{ label: string; detail: string }>) {
    if (!events.length) return;
    const createdAt = new Date().toISOString();
    const historyItems = events.map((event) => ({
      id: makeId("history"),
      label: event.label,
      detail: event.detail,
      createdAt,
    }));
    setCanvasHistory((current) => [...historyItems, ...current].slice(0, 60));
    if (!canvasInspectorOpen) {
      setUnseenCanvasUpdates((current) => current + historyItems.length);
    }
  }

  function openCanvasInspector(tab: "current" | "history" = "current") {
    setCanvasInspectorTab(tab);
    setCanvasInspectorOpen(true);
    setUnseenCanvasUpdates(0);
  }

  function changeMode(nextMode: ExperienceMode) {
    if (nextMode === mode) return;
    const workspace = commitActiveThread();
    setMode(nextMode);
    if (nextMode !== "direct") {
      const thread = workspace.threads[workspace.activeByMode[nextMode]];
      loadConversationThread(thread);
    }
    setTraces([]);
    setCanvasInspectorOpen(false);
    setPreferenceSuggestion(null);
    setShowConvergenceActions(false);
    setRunMeta({});
    setNotice(
      nextMode === "direct"
        ? "直接记录只修改当前对话的画布，不会影响其他对话"
        : nextMode === "assessment"
          ? "已打开该引导式对话；其他对话上下文不会注入"
          : workspace.threads[workspace.activeByMode.roleplay].roleplayStarted
            ? "已恢复该角色扮演，可以从原处继续"
            : "先定义场景与角色；开始后 AI 会推进对话并收集线索",
    );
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
    if (mode !== "direct") setMode(thread.mode);
    loadConversationThread(thread);
    setNotice("已切换对话；上下文、画布和交流设定均来自这一对话");
  }

  function createNewConversation(requestedMode?: ConversationMode) {
    if (isSending) return;
    const workspace = commitActiveThread();
    const threadMode = requestedMode ?? (mode === "roleplay" ? "roleplay" : "assessment");
    const id = makeId("conversation");
    const thread = createConversationThread(threadMode, id);
    const nextWorkspace: ConversationWorkspace = {
      threads: { ...workspace.threads, [id]: thread },
      order: [...workspace.order, id].slice(-30),
      activeByMode: { ...workspace.activeByMode, [threadMode]: id },
    };
    installConversationWorkspace(nextWorkspace);
    if (mode !== "direct") setMode(threadMode);
    loadConversationThread(thread);
    setNotice("已新建空白对话；不会读取其他对话的消息、画布或总结");
  }

  function deleteActiveConversation() {
    if (isSending || !activeThread) return;
    if (!window.confirm(`删除“${activeThread.title}”及其本地上下文？此操作无法撤销。`)) return;
    const deletedConversationId = activeThread.id;
    delete startedTurnNumbersRef.current[deletedConversationId];
    const deleteDebugLogs = window.confirm("同时删除这个对话的调试日志？\n\n选择“确定”删除日志；选择“取消”仅删除正式对话。");
    const workspace = commitActiveThread();
    const remainingIds = workspace.order.filter((id) => id !== activeThread.id);
    const remainingSameMode = remainingIds.filter((id) => workspace.threads[id]?.mode === activeThread.mode);
    let replacement = remainingSameMode.at(-1)
      ? workspace.threads[remainingSameMode.at(-1)!]
      : null;
    const threads = { ...workspace.threads };
    delete threads[activeThread.id];
    if (!replacement) {
      replacement = createConversationThread(activeThread.mode, makeId("conversation"));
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
    setNotice(deleteDebugLogs
      ? "该对话、上下文及关联调试日志已从本机删除"
      : "该对话及上下文已删除；调试日志仍保留");
  }

  async function runTurn(
    text: string,
    options: { command?: "start" | "checkpoint" | "finish"; displayText?: string } = {},
  ) {
    const content = text.trim();
    if (!content || sendingRef.current || sessionComplete) return;
    sendingRef.current = true;

    const shownContent = options.displayText?.trim() || content;
    const userMessage: ChatMessage = {
      id: makeId("user"),
      role: "user",
      content: shownContent,
      sentAt: new Date().toISOString(),
    };
    const nextMessages = [...messages, userMessage];
    const nextTurn = options.command ? userTurnCount : userTurnCount + 1;
    const runtimeTurnNumber = nextMessages.filter((message) => message.role === "user").length;
    startedTurnNumbersRef.current[activeConversationId] = runtimeTurnNumber;
    const currentThread = conversationWorkspaceRef.current.threads[activeConversationId];
    const storedCandidate = sanitizeSupervisionCheckpoint(currentThread?.supervisionCheckpoint);
    const stateCandidate = sanitizeSupervisionCheckpoint(supervisionCheckpoint);
    const storedCheckpoint = storedCandidate?.conversationId === activeConversationId ? storedCandidate : null;
    const stateCheckpoint = stateCandidate?.conversationId === activeConversationId ? stateCandidate : null;
    const runtimeCheckpoint = isNewerSupervisionCheckpoint(storedCheckpoint, stateCheckpoint)
      ? storedCheckpoint
      : stateCheckpoint;
    const runtimeConversationState = applySupervisionCheckpoint(
      conversationState,
      runtimeCheckpoint,
      runtimeTurnNumber,
    );
    const contextPacket = buildConversationContextPacket({
      conversationId: activeConversationId,
      turnId: userMessage.id,
      contextVersion: (currentThread?.contextVersion ?? 1) + 1,
      messages: nextMessages,
      fullHistory: options.command === "checkpoint" || options.command === "finish",
      semanticThread: runtimeConversationState.semanticThread,
    });
    if (currentThread && currentThread.title.startsWith("新的 ") && !options.command) {
      installConversationWorkspace({
        ...conversationWorkspaceRef.current,
        threads: {
          ...conversationWorkspaceRef.current.threads,
          [activeConversationId]: {
            ...currentThread,
            title: shownContent.replace(/\s+/g, " ").slice(0, 42) || currentThread.title,
            contextVersion: contextPacket.contextVersion,
            checkpoint: contextCheckpoint(contextPacket),
            updatedAt: new Date().toISOString(),
          },
        },
      });
    }
    setMessages(nextMessages);
    setInput("");
    setIsSending(true);
    setDeliveryStatus("thinking");
    setSupervisionStatus("pending");
    setTraces([]);
    setPreferenceSuggestion(null);
    setShowConvergenceActions(false);
    setNotice(
      options.command === "finish"
        ? "正在核对证据并生成最终完整描述…"
        : options.command === "checkpoint"
          ? "正在按当前证据生成阶段完整描述，不会结束对话…"
          : "正在对照已有记录，新增或修正本轮编码…",
    );

    try {
      const turnConversationId = activeConversationId;
      const result = await runConversationTurn({
        conversationId: turnConversationId,
        conversationTitle: currentThread?.title || shownContent.slice(0, 42) || "未命名对话",
        mode,
        turnId: userMessage.id,
        turnNumber: runtimeTurnNumber,
        userMessage: content,
        conversationMessages: nextMessages,
        context: contextPacket,
        conversationStateBefore: runtimeConversationState,
        canvasBefore: canvas,
        previousCheckpoint: runtimeCheckpoint,
        sessionCommand: options.command ?? "continue",
        requestBody: {
          messages: contextPacket.recentMessages.map(({ role, content: messageContent }) => ({
            role,
            content: messageContent,
          })),
          context: contextPacket,
          canvas,
          preferences,
          mode,
          turnNumber: runtimeTurnNumber,
          roleplayConfig: roleplay,
          conversationState: runtimeConversationState,
          sessionCommand: options.command,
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
          const rawCheckpoint = sanitizeSupervisionCheckpoint(supervision.checkpoint);
          if (!rawCheckpoint || rawCheckpoint.conversationId !== turnConversationId) return false;
          const checkpoint = retargetLateSupervisionWarning(
            rawCheckpoint,
            startedTurnNumbersRef.current[turnConversationId] ?? rawCheckpoint.reviewedThroughTurnNumber,
          );
          const currentCheckpoint = sanitizeSupervisionCheckpoint(target.supervisionCheckpoint);
          if (!isNewerSupervisionCheckpoint(checkpoint, currentCheckpoint)) return false;
          const nextThread = {
            ...target,
            conversationState: applySupervisionCheckpoint(target.conversationState, checkpoint),
            supervisionCheckpoint: checkpoint,
            supervisionStatus: "ready" as const,
            updatedAt: new Date().toISOString(),
          };
          installConversationWorkspace({
            ...workspace,
            threads: { ...workspace.threads, [turnConversationId]: nextThread },
          });
          if (activeConversationIdRef.current === turnConversationId) {
            setSupervisionCheckpoint(checkpoint);
            setSupervisionStatus("ready");
          }
          return checkpoint;
        },
      });
      if (!result.reply) throw new Error("这次没有收到有效回复");

      setUserTurnCount(nextTurn);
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
              updatedAt: new Date().toISOString(),
            },
          },
        });
      }
      if (result.canvas) setCanvas(result.canvas);
      const nextTraces = result.traces ?? [];
      setTraces(nextTraces);
      recordCanvasEvents(nextTraces);
      setPreferenceSuggestion(result.preferenceSuggestion ?? null);
      setRunMeta({
        latencyMs: result.latencyMs,
        totalTokens: result.usage?.totalTokens,
      });
      setApiState((current) => ({
        ...current,
        configured: true,
        model: result.model ?? current.model,
      }));
      const replyMessages = (result.replyMessages?.length ? result.replyMessages : [result.reply])
        .filter((message): message is string => typeof message === "string" && Boolean(message.trim()))
        .slice(0, 4);
      setDeliveryStatus("typing");
      for (let index = 0; index < replyMessages.length; index += 1) {
        const messageContent = replyMessages[index].trim();
        await wait(messageDelay(messageContent, index));
        setMessages((current) => [
          ...current,
          {
            id: makeId("assistant"),
            role: "assistant",
            content: messageContent,
            sentAt: new Date().toISOString(),
          },
        ]);
      }
      const nextConversationState = sanitizeConversationState(
        result.conversationState,
        conversationState,
      );
      setConversationState(nextConversationState);
      setShowConvergenceActions(Boolean(result.convergenceReminder));
      setSessionComplete(Boolean(result.sessionComplete));
      setNotice(
        result.sessionComplete
          ? "本次信息收集已结束；你仍可修正右侧画布"
          : nextConversationState.closureReadiness === "ready"
            ? "当前话题已经稳定，可以整理、继续或结束"
            : nextConversationState.closureReadiness === "nearly_ready"
              ? "当前话题接近阶段稳定；仍可继续补充或直接整理"
          : result.traces?.length
            ? `已写入本轮线索 · 当前覆盖 ${result.coverage ?? coverage}/6 层`
            : "本轮没有足够依据写入新线索",
      );
    } catch (error) {
      setSupervisionStatus("failed");
      const requestError = error as ChatRequestError;
      const message = error instanceof Error ? error.message : "这轮处理没有完成";
      const code = requestError?.code || "unknown";
      const diagnostic = requestError?.requestId ? `\n\n诊断编号：${requestError.requestId}` : "";
      const failureCopy = code === "not_configured"
        ? `【尚未配置模型 API】\n${message}\n\n请先完成本地 API 配置，再重新发送。${diagnostic}`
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
      setNotice(code === "not_configured" ? "需要先配置模型 API" : "本轮未完成，已有记录保持不变");
    } finally {
      sendingRef.current = false;
      setIsSending(false);
      setDeliveryStatus("thinking");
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

  function startRoleplay() {
    if (!roleplay.scene.trim() || !roleplay.aiRole.trim()) {
      setNotice("请至少写清楚对话情景和 AI 扮演的角色");
      return;
    }
    setRoleplayStarted(true);
    const setup = `情景：${roleplay.scene}\n我的角色：${roleplay.userRole}\n你的角色：${roleplay.aiRole}\n本次目标：${roleplay.goal}`;
    void runTurn(setup, {
      command: "start",
      displayText: `【角色设定】\n${setup}`,
    });
  }

  function finishConversation() {
    void runTurn("请先核对整段对话与当前画布，补充遗漏、修正冲突，再按固定证据协议生成完整描述并结束本次对话。", {
      command: "finish",
      displayText: "生成完整描述并结束本次对话",
    });
  }

  function createCheckpoint() {
    void runTurn("请核对整段对话与当前画布，按固定证据协议生成当前完整描述；不要结束对话，整理后继续交流。", {
      command: "checkpoint",
      displayText: "生成当前完整描述（继续对话）",
    });
  }

  function continueAfterClosureOffer() {
    setShowConvergenceActions(false);
    setNotice("可以继续；直接说你还想展开的部分，不会重新从头问起");
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }

  function removeCanvasItem(layer: LayerId, code: string) {
    const label = entryByCode.get(code)?.label || code;
    setCanvas((current) => ({
      ...current,
      [layer]: current[layer].filter((item) => item.code !== code),
    }));
    recordCanvasEvents([{ label: "你修正了画布", detail: `移除 ${layerLabels[layer]}·${label}` }]);
    setNotice("你已纠正这条编码；后续对话会使用修正后的画布");
  }

  function toggleManualCode(layer: LayerId, code: string) {
    const entry = entryByCode.get(code);
    const wasSelected = canvas[layer].some((item) => item.code === code);
    setCanvas((current) => {
      const exists = current[layer].some((item) => item.code === code);
      return {
        ...current,
        [layer]: exists
          ? current[layer].filter((item) => item.code !== code)
          : [...current[layer], { code, source: "user" as const, evidence: "由你直接选择" }],
      };
    });
    recordCanvasEvents([{
      label: "直接记录更新",
      detail: `${wasSelected ? "移除" : "新增"} ${layerLabels[layer]}·${entry?.label || code}`,
    }]);
    setNotice("直接记录已更新；这项选择完全由你决定");
  }

  function acceptPreferenceSuggestion() {
    if (!preferenceSuggestion) return;
    const combined = [preferences.customInstruction.trim(), preferenceSuggestion]
      .filter(Boolean)
      .join("；");
    updatePreferences({ customInstruction: combined, remember: true });
    setPreferenceSuggestion(null);
    setNotice("这条交流偏好已保存到当前对话，不会带入新对话");
  }

  function resetAll() {
    createNewConversation(
      mode === "direct"
        ? activeThread?.mode ?? "assessment"
        : mode === "roleplay" ? "roleplay" : "assessment",
    );
    setActiveLayer("1");
    setDirectSearch("");
    setUnseenCanvasUpdates(0);
    setNotice("已新建独立对话；之前的对话仍保留在对话列表中");
  }

  async function copyCanvas() {
    await navigator.clipboard.writeText(JSON.stringify({ mode, canvas, preferences }, null, 2));
    setNotice("本次结构化记录已复制");
  }

  function conversationControls(compact = false) {
    const threadMode = activeThread?.mode ?? (mode === "roleplay" ? "roleplay" : "assessment");
    return (
      <div className={compact ? "conversationThreadControls threadControlsCompact" : "conversationThreadControls"}>
        <label>
          <span>当前对话</span>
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
          onClick={() => createNewConversation(threadMode)}
          disabled={isSending}
          title="新建独立对话"
          aria-label="新建独立对话"
        >
          +
        </button>
        <button
          className="threadDeleteButton"
          type="button"
          onClick={deleteActiveConversation}
          disabled={isSending || !activeThread}
          title="删除当前对话"
          aria-label="删除当前对话"
        >
          ×
        </button>
        {!compact && activeThread && (
          <small>
            检查点 v{activeThread.checkpoint.contextVersion} · 已压缩 {activeThread.checkpoint.compactedMessageCount} 条
          </small>
        )}
      </div>
    );
  }

  return (
    <main className="appShell">
      <header className="topBar">
        <div className="brandBlock">
          <span className="brandMark" aria-hidden="true">M</span>
          <div>
            <p className="eyebrow">MoodLens AI · Local Lab</p>
            <h1>选择一种方式，看清此刻感受</h1>
          </div>
        </div>
        <div className="topStatus">
          {apiState.demoMode && (
            <span className="demoBadge">招聘演示 · 非医疗产品 · {apiState.knowledgeRuleCount ?? 0} 条规则</span>
          )}
          <span className={`statusDot ${apiState.configured ? "statusReady" : ""}`} />
          <span>
            {apiState.checked
              ? apiState.configured
                ? `${apiState.model} 已连接`
                : "等待本地 API 配置"
              : "正在检查连接"}
          </span>
          <Link className="architectureLink" href="/architecture">对话逻辑图</Link>
          <Link className="architectureLink" href="/debug">调试日志</Link>
          <Link className="architectureLink" href="/prd">Agent PRD</Link>
          <button className="textButton" type="button" onClick={resetAll}>新建对话</button>
        </div>
      </header>

      <section className="modeChooser" aria-label="选择体验方式">
        {(["direct", "assessment", "roleplay"] as ExperienceMode[]).map((item) => (
          <button
            className={mode === item ? "modeCard modeActive" : "modeCard"}
            type="button"
            onClick={() => changeMode(item)}
            disabled={isSending}
            key={item}
          >
            <span>{modeMeta[item].index}</span>
            <strong>{modeMeta[item].title}</strong>
            <small>{modeMeta[item].description}</small>
          </button>
        ))}
      </section>

      <section className="productNote">
        <p>
          {mode === "direct"
            ? "不想聊天也没关系。你可以按层查看说明、自己选择，系统不会猜测你的心理状态。"
            : mode === "assessment"
               ? "AI 会先分辨这是情绪、关系还是事务内容，再决定是否推进；编码只在有用户证据时写入。"
               : "AI 每轮推进独立情景；虚构角色材料不会自动成为你的情绪编码。"}
        </p>
        <span>{notice}</span>
      </section>

      <div className={`workspace ${mode === "direct" ? "workspaceDirect" : `workspaceChat workspace-${chatView}`}`}>
        <section className={`conversationPanel ${mode === "direct" ? "" : `conversation-${chatView}`}`} aria-label="情绪记录工作区">
          {mode === "direct" ? (
            <div className="directFlow">
              <div className="conversationHeader">
                <div>
                  <p className="eyebrow">Direct record</p>
                  <h2>直接选择你的感受</h2>
                </div>
                <div className="directHeaderActions">
                  <span className="privacyBadge">保存在本机 · 不调用 AI</span>
                  {conversationControls(true)}
                </div>
              </div>

              <div className="directProgress" aria-label="六层直接记录导航">
                {layerIds.map((layer) => (
                  <button
                    className={activeLayer === layer ? "directLayerActive" : ""}
                    type="button"
                    onClick={() => { setActiveLayer(layer); setDirectSearch(""); }}
                    key={layer}
                  >
                    <b>{layer}</b>
                    <span>{layerShortLabels[layer]}</span>
                    <small>{canvas[layer].length ? `${canvas[layer].length} 已选` : "未选择"}</small>
                  </button>
                ))}
              </div>

              <div className="directSectionIntro">
                <div>
                  <span>第 {activeLayer} 层</span>
                  <h3>{layerLabels[activeLayer]}</h3>
                  <p>{layerGuidance[activeLayer]}</p>
                </div>
                <label className="optionSearch">
                  <span>筛选选项</span>
                  <input
                    value={directSearch}
                    onChange={(event) => setDirectSearch(event.target.value)}
                    placeholder="输入感受词或编码"
                  />
                </label>
              </div>

              <div className="optionGrid">
                {directEntries.map((entry) => {
                  const selected = canvas[activeLayer].some((item) => item.code === entry.code);
                  return (
                    <button
                      className={selected ? "emotionOption optionSelected" : "emotionOption"}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleManualCode(activeLayer, entry.code)}
                      key={entry.code}
                    >
                      <i style={{ backgroundColor: entry.hex }} />
                      <span className="optionMain">
                        <span><strong>{entry.label}</strong><code>{entry.code}</code></span>
                        <small>{entryExplanation(activeLayer, entry)}</small>
                      </span>
                      <b className="optionCheck">{selected ? "✓" : "+"}</b>
                    </button>
                  );
                })}
                {!directEntries.length && <p className="emptyOptions">没有匹配的选项，请换一个关键词。</p>}
              </div>

              <div className="directFooter">
                <span>可多选，也可以留空；这些选项是自我记录，不是测评分数。</span>
                <div>
                  {activeLayer !== "1" && (
                    <button type="button" onClick={() => setActiveLayer(layerIds[layerIds.indexOf(activeLayer) - 1])}>
                      上一层
                    </button>
                  )}
                  {activeLayer !== "6" && (
                    <button className="primaryAction" type="button" onClick={() => setActiveLayer(layerIds[layerIds.indexOf(activeLayer) + 1])}>
                      下一层
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className={`chatFlow chat-${chatView}`}>
              <div className="conversationHeader">
                <div>
                  <p className="eyebrow">{mode === "assessment" ? "Guided assessment" : "Role play"}</p>
                  <h2>{modeMeta[mode].title}</h2>
                </div>
                <div className="chatHeaderActions">
                  {conversationControls()}
                  <div className="viewSwitch" aria-label="切换聊天显示方式">
                    <button className={chatView === "wide" ? "viewActive" : ""} type="button" onClick={() => setChatView("wide")}>宽屏聊天</button>
                    <button className={chatView === "phone" ? "viewActive" : ""} type="button" onClick={() => setChatView("phone")}>手机微信</button>
                  </div>
                  <div className="sessionProgress">
                    <span>
                      {sessionComplete
                        ? "本次已结束"
                        : `${conversationStageLabels[conversationState.stage]} · ${closureReadinessLabels[conversationState.closureReadiness]} · 已评估 ${conversationState.assessedLayers.length}/6`}
                    </span>
                    {!sessionComplete && (
                      <small>
                        更新趋势 {conversationState.updateHistory.length ? conversationState.updateHistory.join(" → ") : "等待数据"}
                        {conversationState.unresolvedLayers.length ? ` · 未决 ${conversationState.unresolvedLayers.length}` : " · 无未决项"}
                        {activeThread ? ` · 上下文 v${activeThread.checkpoint.contextVersion}` : ""}
                      </small>
                    )}
                    <div className="stageRail" aria-label={`当前对话阶段：${conversationStageLabels[conversationState.stage]}`}>
                      {conversationStageIds.map((stage, index) => {
                        const currentIndex = conversationStageIds.indexOf(conversationState.stage);
                        const state = index < currentIndex ? "stageDone" : index === currentIndex ? "stageCurrent" : "";
                        return <i className={state} key={stage} title={conversationStageLabels[stage]} />;
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {!sessionComplete && (mode === "assessment" || roleplayStarted) && (
                <aside className="conversationGuide" aria-label="当前对话进程">
                  <div>
                    <span>现在进行到</span>
                    <strong>{conversationStageLabels[conversationState.stage]}</strong>
                  </div>
                  <div>
                    <span>当前焦点</span>
                    <p>{conversationState.focus || "从你刚才说的具体内容开始"}</p>
                  </div>
                  <div>
                    <span>下一步</span>
                    <p>{conversationState.missing || stageNextStepDefaults[conversationState.stage]}</p>
                  </div>
                  <div>
                    <span>已确认</span>
                    <p>{conversationState.formulationStatus === "confirmed" && conversationState.centralPattern
                      ? conversationState.centralPattern
                      : "共同模式还在校准中"}</p>
                  </div>
                </aside>
              )}

              {mode === "roleplay" && !roleplayStarted ? (
                <div className="roleplaySetup">
                  <div className="setupLead">
                    <span>SCENE BRIEF</span>
                    <h3>先把情景交给 AI</h3>
                    <p>写清楚谁和谁、正在发生什么。AI 会保持角色，但每一轮都要推进情景并获取新的体验线索。</p>
                  </div>
                  <label className="wideField">
                    <span>对话情景 *</span>
                    <textarea
                      value={roleplay.scene}
                      onChange={(event) => setRoleplay((current) => ({ ...current, scene: event.target.value }))}
                      placeholder="例如：我需要和主管讨论被临时增加的工作，但担心显得不配合。"
                    />
                  </label>
                  <div className="setupColumns">
                    <label>
                      <span>我扮演</span>
                      <input value={roleplay.userRole} onChange={(event) => setRoleplay((current) => ({ ...current, userRole: event.target.value }))} />
                    </label>
                    <label>
                      <span>AI 扮演 *</span>
                      <input value={roleplay.aiRole} onChange={(event) => setRoleplay((current) => ({ ...current, aiRole: event.target.value }))} />
                    </label>
                  </div>
                  <label className="wideField">
                    <span>我想探索的目标</span>
                    <input value={roleplay.goal} onChange={(event) => setRoleplay((current) => ({ ...current, goal: event.target.value }))} />
                  </label>
                  <button className="startRoleplay" type="button" onClick={startRoleplay} disabled={isSending}>
                    进入情景
                  </button>
                </div>
              ) : (
                <>
                  <div className="chatViewport">
                  <div className="wechatFrame">
                    {chatView === "phone" && (
                      <div className="phoneStatus" aria-hidden="true">
                        <span>9:41</span>
                        <span>● Wi-Fi ▰</span>
                      </div>
                    )}
                    <div className="wechatTitlebar">
                      <span>{chatView === "phone" ? "‹" : ""} {mode === "assessment" ? "MoodLens 引导员" : roleplay.aiRole}</span>
                      <small>
                        {sessionComplete
                          ? "本次访谈已结束"
                          : isSending
                            ? deliveryStatus === "typing" ? "对方正在输入…" : "正在想…"
                            : conversationState.closureReadiness === "ready"
                              ? "数据已收敛，可生成描述"
                              : conversationState.closureReadiness === "nearly_ready"
                                ? "数据仍在收敛"
                              : `正在谈：${conversationStageLabels[conversationState.stage]}`}
                      </small>
                    </div>
                    <div className="messageList" aria-live="polite">
                      {messages.map((message) => (
                        <article className={`message message-${message.role}`} key={message.id}>
                          <ChatAvatar role={message.role} />
                          <div className="messageBody">
                            <span className="messageName">
                              <span>{message.role === "assistant" ? (mode === "assessment" ? "MoodLens" : roleplay.aiRole) : "我"}</span>
                              {message.sentAt && <time dateTime={message.sentAt}>{formatMessageTime(message.sentAt)}</time>}
                            </span>
                            <div className="messageBubble"><MessageContent content={message.content} /></div>
                          </div>
                        </article>
                      ))}
                      {isSending && (
                        <article className="message message-assistant messageThinking">
                          <ChatAvatar role="assistant" />
                          <div className="messageBody">
                            <span className="messageName">{mode === "assessment" ? "MoodLens" : roleplay.aiRole}</span>
                            <div className="messageBubble">
                              <i /><i /><i />
                              <span>{deliveryStatus === "typing" ? " 对方正在输入" : " 正在想"}</span>
                            </div>
                          </div>
                        </article>
                      )}
                      <div ref={messageEndRef} />
                    </div>
                  </div>

                  {traces.length > 0 && (
                    <aside className="toolTrail" aria-label="本轮编码活动">
                      <span>本轮已记录</span>
                      {traces.map((trace, index) => (
                        <div key={`${trace.tool}-${index}`}>
                          <b>{trace.label}</b>
                          <small>{trace.detail}</small>
                        </div>
                      ))}
                    </aside>
                  )}

                  {preferenceSuggestion && (
                    <aside className="memorySuggestion">
                      <div>
                        <span>AI 注意到一条当前对话偏好</span>
                        <strong>{preferenceSuggestion}</strong>
                      </div>
                      <div>
                        <button type="button" onClick={acceptPreferenceSuggestion}>记住</button>
                        <button type="button" onClick={() => setPreferenceSuggestion(null)}>仅本次</button>
                      </div>
                    </aside>
                  )}

                  {!sessionComplete && showConvergenceActions && (
                      <aside className="closureOffer">
                        <div>
                          <strong>这段理解已经收拢了</strong>
                          <span>可以继续聊，也可以先看完整描述。描述生成后仍能修正，确认贴近后再决定是否结束。</span>
                        </div>
                        <div>
                          <button type="button" onClick={createCheckpoint}>先整理此刻</button>
                          <button type="button" onClick={continueAfterClosureOffer}>继续聊</button>
                          <button className="finishButton" type="button" onClick={finishConversation}>整理并结束</button>
                        </div>
                      </aside>
                    )}

                  {sessionComplete ? (
                    <div className="sessionCompleteCard">
                      <strong>本次信息收集已完成</strong>
                      <p>完整描述已留在上方。你可以选择更接近的一版、修正右侧编码，或重新开始另一种体验。</p>
                      <button type="button" onClick={resetAll}>重新开始</button>
                    </div>
                  ) : (
                    <form className="composer" onSubmit={submitMessage}>
                      <textarea
                        ref={composerRef}
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        onKeyDown={handleComposerKeyDown}
                        placeholder={mode === "assessment" ? "回答当前问题，也可以直接纠正 AI 的理解…" : `以“${roleplay.userRole}”的身份回应…`}
                        aria-label="输入对话内容"
                        disabled={isSending}
                      />
                      <div className="composerFooter">
                        <div className="conversationControls">
                          <button type="button" onClick={createCheckpoint} disabled={isSending || userTurnCount === 0}>阶段描述</button>
                          <button className="finishButton" type="button" onClick={finishConversation} disabled={isSending || userTurnCount === 0}>结束本次</button>
                        </div>
                        <span>Enter 发送 · Shift + Enter 换行</span>
                        <button className="sendButton" type="submit" disabled={isSending || !input.trim()}>
                          {isSending ? "记录中" : "发送"}
                        </button>
                      </div>
                    </form>
                  )}
                  </div>

                  <details className="preferencePanel">
                    <summary>
                      <span>我的交流设定</span>
                      <small>语气、重点和自定义规则都由你决定</small>
                    </summary>
                    <div className="preferenceGrid">
                      <label>
                        <span>语气</span>
                        <select value={preferences.tone} onChange={(event) => updatePreferences({ tone: event.target.value as UserPreferences["tone"] })}>
                          <option>温和</option><option>平衡</option><option>直接</option>
                        </select>
                      </label>
                      <label>
                        <span>这次更需要</span>
                        <select value={preferences.focus} onChange={(event) => updatePreferences({ focus: event.target.value as UserPreferences["focus"] })}>
                          <option>倾听</option><option>梳理</option><option>行动</option>
                        </select>
                      </label>
                      <label className="customPreference">
                        <span>自定义规则</span>
                        <textarea value={preferences.customInstruction} onChange={(event) => updatePreferences({ customInstruction: event.target.value })} placeholder="例如：先复述事实，不替我判断别人的动机。" />
                      </label>
                      <label className="rememberToggle">
                        <input type="checkbox" checked={preferences.remember} onChange={(event) => updatePreferences({ remember: event.target.checked })} />
                         <span>仅保存在当前对话，不会带到新对话</span>
                      </label>
                    </div>
                  </details>
                </>
              )}
            </div>
          )}
        </section>

        {mode === "direct" && (
        <aside className="canvasPanel" aria-label="实时情绪画布">
          <div className="canvasHeader">
            <div>
              <p className="eyebrow">Living canvas</p>
              <h2>编码记录</h2>
            </div>
            <span>{selectedCount} 个线索 · {coverage}/6 层</span>
          </div>

          <div className="emblemStage">
            <Emblem canvas={canvas} />
            <div className="canvasProgress" aria-label="六层记录进度">
              {layerIds.map((layer) => (
                <span className={canvas[layer].length ? "layerFilled" : ""} key={layer}>
                  <b>{layer}</b>{layerShortLabels[layer]}
                </span>
              ))}
            </div>
          </div>

          <div className="layerRecords">
            {layerIds.map((layer) => (
              <article className="layerRecord" key={layer}>
                <header>
                  <span>{layer}</span>
                  <strong>{layerLabels[layer]}</strong>
                  <small>{canvas[layer].length ? `${canvas[layer].length} 项` : "未记录"}</small>
                </header>
                {canvas[layer].length > 0 && (
                  <div className="recordItems">
                    {canvas[layer].map((item) => {
                      const entry = entryByCode.get(item.code);
                      if (!entry) return null;
                      return (
                        <div className="recordItem" key={item.code}>
                          <i style={{ backgroundColor: entry.hex }} />
                          <span>
                            <b>{entry.label}</b>
                            <small>{item.evidence || (item.source === "user" ? "由你加入" : "AI 暂时理解")}</small>
                          </span>
                          <button type="button" onClick={() => removeCanvasItem(layer, item.code)} aria-label={`移除 ${entry.label}`}>×</button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            ))}
          </div>

          <div className="canvasActions">
            <button type="button" onClick={copyCanvas}>复制结构</button>
            <button type="button" onClick={() => changeMode("direct")}>直接修正</button>
          </div>
          <div className="runMeta">
            <span>{mode === "direct" ? "人工选择" : apiState.model}</span>
            {runMeta.latencyMs ? <b>{(runMeta.latencyMs / 1000).toFixed(1)}s</b> : null}
            {runMeta.totalTokens ? <b>{runMeta.totalTokens} tokens</b> : null}
          </div>
          <p className="safetyNote">画布是用户可修改的自我整理记录，不构成医学或心理诊断。危机情况请优先联系身边可信任的人及当地紧急支持。</p>
        </aside>
        )}
      </div>

      {mode !== "direct" && (
        <>
          <button
            className="floatingCanvasTrigger"
            type="button"
            onClick={() => openCanvasInspector("current")}
            aria-label={`打开编码记录，当前 ${selectedCount} 个线索`}
          >
            <span className="miniEmblem"><Emblem canvas={canvas} /></span>
            <strong>编码</strong>
            <small>{selectedCount} 线索 · {coverage}/6</small>
            {unseenCanvasUpdates > 0 && <b>{unseenCanvasUpdates > 9 ? "9+" : unseenCanvasUpdates}</b>}
          </button>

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

                {canvasInspectorTab === "current" ? (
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
                            const references = entry.references
                              .map((reference) => theoryReferences[reference])
                              .filter(Boolean);
                            return (
                              <div className="inspectorCode" key={item.code}>
                                <i style={{ backgroundColor: entry.hex }} />
                                <div className="inspectorCodeBody">
                                  <div className="inspectorCodeTitle">
                                    <b>{entry.label}</b>
                                    <code>{entry.code}</code>
                                  </div>
                                  <small className="inspectorEvidence">{item.evidence || "暂时理解"}</small>
                                  <details className="inspectorTheory">
                                    <summary>查看理论依据</summary>
                                    <dl>
                                      <div>
                                        <dt>元含义</dt>
                                        <dd>{entry.coreMeaning}</dd>
                                      </div>
                                      <div>
                                        <dt>相近项边界</dt>
                                        <dd>{entry.boundary}</dd>
                                      </div>
                                      <div>
                                        <dt>层级规则</dt>
                                        <dd>{layerTheoryRules[layer].selectionRule}</dd>
                                      </div>
                                      <div>
                                        <dt>理论来源</dt>
                                        <dd>{entry.source}</dd>
                                      </div>
                                    </dl>
                                    {references.length > 0 && (
                                      <p>
                                        {references.slice(0, 2).join("；")}
                                        {references.length > 2 ? `；另有 ${references.length - 2} 项参考` : ""}
                                      </p>
                                    )}
                                  </details>
                                </div>
                                <button type="button" onClick={() => removeCanvasItem(layer, item.code)} aria-label={`移除 ${entry.label}`}>×</button>
                              </div>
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
                  <button type="button" onClick={() => changeMode("direct")}>进入直接修正</button>
                </footer>
              </aside>
            </>
          )}
        </>
      )}
    </main>
  );
}
