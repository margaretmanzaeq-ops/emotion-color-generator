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

type ExperienceMode = "direct" | "assessment" | "roleplay";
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

type ConversationSessions = Record<"assessment" | "roleplay", ConversationSession>;

type ChatResponse = {
  reply?: string;
  replyMessages?: string[];
  canvas?: EmotionCanvas;
  traces?: ToolTrace[];
  conversationState?: ConversationState;
  preferenceSuggestion?: string | null;
  model?: string;
  latencyMs?: number;
  usage?: { totalTokens?: number };
  sessionComplete?: boolean;
  coverage?: number;
  error?: string;
  code?: string;
  errorCode?: string;
  conversationIntent?: "continue" | "topic_skip" | "pause" | "checkpoint" | "finish";
  convergenceReminder?: boolean;
  diagnostics?: {
    requestId?: string;
    phase?: string;
  };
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
    title: "引导式评估",
    description: "像一次结构化访谈：AI 主动追问、持续校准，由你决定何时结束。",
  },
  roleplay: {
    index: "03",
    title: "角色扮演",
    description: "你定义情景和角色；AI 推进剧情，同时持续收集、修正线索。",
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

const preferenceStorageKey = "emotion-canvas-preferences-v1";
const workspaceStorageKey = "moodlens-local-workspace-v2";

function createConversationSessions(): ConversationSessions {
  return {
    assessment: {
      messages: assessmentWelcome,
      input: "",
      userTurnCount: 0,
      sessionComplete: false,
      roleplayStarted: false,
      conversationState: createConversationState(),
    },
    roleplay: {
      messages: [],
      input: "",
      userTurnCount: 0,
      sessionComplete: false,
      roleplayStarted: false,
      conversationState: createConversationState(),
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
  const [notice, setNotice] = useState("请选择一种方式开始；三种模式共用右侧六层画布");
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const messageEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const sessionCacheRef = useRef<ConversationSessions>(createConversationSessions());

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
    const stored = window.localStorage.getItem(preferenceStorageKey);
    if (stored) {
      try {
        const savedPreferences = {
          ...defaultPreferences,
          ...(JSON.parse(stored) as UserPreferences),
        };
        queueMicrotask(() => setPreferences(savedPreferences));
      } catch {
        window.localStorage.removeItem(preferenceStorageKey);
      }
    }

    const storedWorkspace = window.localStorage.getItem(workspaceStorageKey);
    if (storedWorkspace) {
      try {
        const saved = JSON.parse(storedWorkspace) as Record<string, unknown>;
        const savedMode: ExperienceMode =
          saved.mode === "assessment" || saved.mode === "roleplay" ? saved.mode : "direct";
        const savedView: ChatView = saved.chatView === "phone" ? "phone" : "wide";
        const defaults = createConversationSessions();
        const rawSessions =
          saved.sessions && typeof saved.sessions === "object"
            ? saved.sessions as Partial<Record<"assessment" | "roleplay", unknown>>
            : {};
        const sessions: ConversationSessions = {
          assessment: sanitizeConversationSession(rawSessions.assessment, defaults.assessment),
          roleplay: sanitizeConversationSession(rawSessions.roleplay, defaults.roleplay),
        };
        const rawRoleplay =
          saved.roleplay && typeof saved.roleplay === "object"
            ? saved.roleplay as Partial<RoleplayConfig>
            : {};
        const savedRoleplay: RoleplayConfig = {
          scene: typeof rawRoleplay.scene === "string" ? rawRoleplay.scene.slice(0, 800) : "",
          userRole: typeof rawRoleplay.userRole === "string" ? rawRoleplay.userRole.slice(0, 120) : defaultRoleplay.userRole,
          aiRole: typeof rawRoleplay.aiRole === "string" ? rawRoleplay.aiRole.slice(0, 120) : defaultRoleplay.aiRole,
          goal: typeof rawRoleplay.goal === "string" ? rawRoleplay.goal.slice(0, 300) : defaultRoleplay.goal,
        };
        const savedLayer = layerIds.includes(saved.activeLayer as LayerId)
          ? saved.activeLayer as LayerId
          : "1";
        const savedHistory = sanitizeCanvasHistory(saved.canvasHistory);
        sessionCacheRef.current = sessions;
        queueMicrotask(() => {
          setMode(savedMode);
          setChatView(savedView);
          setCanvas(sanitizeCanvas(saved.canvas));
          setRoleplay(savedRoleplay);
          setActiveLayer(savedLayer);
          setCanvasHistory(savedHistory);
          if (savedMode !== "direct") {
            const session = sessions[savedMode];
            setMessages(session.messages);
            setInput(session.input);
            setUserTurnCount(session.userTurnCount);
            setSessionComplete(session.sessionComplete);
            setRoleplayStarted(session.roleplayStarted);
            setConversationState(session.conversationState);
          }
          setWorkspaceHydrated(true);
          setNotice("已恢复这台设备上次的对话与画布");
        });
      } catch {
        window.localStorage.removeItem(workspaceStorageKey);
        queueMicrotask(() => setWorkspaceHydrated(true));
      }
    } else {
      queueMicrotask(() => setWorkspaceHydrated(true));
    }

    fetch("/api/chat")
      .then((response) => response.json() as Promise<ApiState>)
      .then((state) => setApiState({ ...state, checked: true }))
      .catch(() => setApiState((current) => ({ ...current, checked: true })));
  }, []);

  useEffect(() => {
    if (!workspaceHydrated) return;
    const sessions = { ...sessionCacheRef.current };
    if (mode !== "direct") {
      sessions[mode] = {
        messages,
        input,
        userTurnCount,
        sessionComplete,
        roleplayStarted,
        conversationState,
      };
      sessionCacheRef.current = sessions;
    }
    const saveTimer = window.setTimeout(() => {
      window.localStorage.setItem(
        workspaceStorageKey,
        JSON.stringify({
          version: 2,
          mode,
          chatView,
          canvas,
          roleplay,
          activeLayer,
          canvasHistory,
          sessions,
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
    setPreferences((current) => {
      const next = { ...current, ...patch };
      if (next.remember) {
        window.localStorage.setItem(preferenceStorageKey, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(preferenceStorageKey);
      }
      return next;
    });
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
    let sessions = sessionCacheRef.current;
    if (mode !== "direct") {
      sessions = {
        ...sessions,
        [mode]: {
          messages,
          input,
          userTurnCount,
          sessionComplete,
          roleplayStarted,
          conversationState,
        },
      };
      sessionCacheRef.current = sessions;
    }
    setMode(nextMode);
    if (nextMode !== "direct") {
      const session = sessions[nextMode];
      setMessages(session.messages);
      setInput(session.input);
      setUserTurnCount(session.userTurnCount);
      setSessionComplete(session.sessionComplete);
      setRoleplayStarted(session.roleplayStarted);
      setConversationState(session.conversationState);
    }
    setTraces([]);
    setCanvasInspectorOpen(false);
    setPreferenceSuggestion(null);
    setShowConvergenceActions(false);
    setRunMeta({});
    setNotice(
      nextMode === "direct"
        ? "直接记录不调用 AI；对话已在本机保留，切回即可继续"
        : nextMode === "assessment"
          ? "已恢复引导式评估；结束时间完全由你决定"
          : sessionCacheRef.current.roleplay.roleplayStarted
            ? "已恢复上次角色扮演，可以从原处继续"
            : "先定义场景与角色；开始后 AI 会推进对话并收集线索",
    );
  }

  async function runTurn(
    text: string,
    options: { command?: "start" | "checkpoint" | "finish"; displayText?: string } = {},
  ) {
    const content = text.trim();
    if (!content || isSending || sessionComplete) return;

    const shownContent = options.displayText?.trim() || content;
    const userMessage: ChatMessage = {
      id: makeId("user"),
      role: "user",
      content: shownContent,
      sentAt: new Date().toISOString(),
    };
    const nextMessages = [...messages, userMessage];
    const nextTurn = options.command ? userTurnCount : userTurnCount + 1;
    setMessages(nextMessages);
    setInput("");
    setIsSending(true);
    setDeliveryStatus("thinking");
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
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content: messageContent }) => ({
            role,
            content: messageContent,
          })),
          canvas,
          preferences,
          mode,
          turnNumber: nextTurn,
          roleplayConfig: roleplay,
          conversationState,
          sessionCommand: options.command,
        }),
      });
      const result = (await response.json()) as ChatResponse;
      if (!response.ok || !result.reply) {
        const requestError = new Error(result.error || "这次没有收到有效回复") as ChatRequestError;
        requestError.code = result.code || result.errorCode || (response.status >= 500 ? "server_error" : "invalid_response");
        requestError.requestId = result.diagnostics?.requestId;
        throw requestError;
      }

      setUserTurnCount(nextTurn);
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
            ? "六个信息域均已评估，最近的数据更新已经收敛"
            : nextConversationState.closureReadiness === "nearly_ready"
              ? `已评估 ${nextConversationState.assessedLayers.length}/6 层，数据仍在收敛`
          : result.traces?.length
            ? `已写入本轮线索 · 当前覆盖 ${result.coverage ?? coverage}/6 层`
            : "本轮没有足够依据写入新线索",
      );
    } catch (error) {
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
    setNotice("这条交流偏好已保存在本机");
  }

  function resetAll() {
    const defaults = createConversationSessions();
    sessionCacheRef.current = defaults;
    const currentSession = mode === "roleplay" ? defaults.roleplay : defaults.assessment;
    setMessages(currentSession.messages);
    setInput("");
    setUserTurnCount(0);
    setSessionComplete(false);
    setRoleplayStarted(false);
    setConversationState(createConversationState());
    setRoleplay(defaultRoleplay);
    setCanvas(createEmptyCanvas());
    setActiveLayer("1");
    setDirectSearch("");
    setTraces([]);
    setCanvasHistory([]);
    setUnseenCanvasUpdates(0);
    setCanvasInspectorOpen(false);
    setPreferenceSuggestion(null);
    setShowConvergenceActions(false);
    setRunMeta({});
    window.localStorage.removeItem(workspaceStorageKey);
    setNotice("已清空本次记录，可以重新开始");
  }

  async function copyCanvas() {
    await navigator.clipboard.writeText(JSON.stringify({ mode, canvas, preferences }, null, 2));
    setNotice("本次结构化记录已复制");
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
          <button className="textButton" type="button" onClick={resetAll}>重新开始</button>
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
              ? "AI 会先判断当前话题、回答负担和谁来承担推进，再选择反映、深化、连接或提问；编码只在后台观察。"
              : "AI 每轮推进情景并收集不同线索；后续信息与早期判断冲突时，会主动修正画布。"}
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
                <span className="privacyBadge">保存在本机 · 不调用 AI</span>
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
                        <span>AI 注意到一条可能的长期偏好</span>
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
                        <span>把这些设定保存在这台设备</span>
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
