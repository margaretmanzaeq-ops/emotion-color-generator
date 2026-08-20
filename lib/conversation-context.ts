import {
  createSemanticThreadState,
  sanitizeSemanticThreadState,
  type SemanticThreadState,
  type SemanticTurnRelation,
} from "@/lib/emotion-canvas";

export type ConversationContextMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ArchivedUserEvidence = {
  turnId: string;
  content: string;
};

export type ConversationContextPacket = {
  conversationId: string;
  turnId: string;
  contextVersion: number;
  recentMessages: ConversationContextMessage[];
  compactedSummary: string;
  archivedUserEvidence: ArchivedUserEvidence[];
  compactedMessageCount: number;
  totalMessageCount: number;
  estimatedCharacters: number;
  estimatedTokens?: number;
  budgetProfile?: "normal" | "full_history";
  semanticThread: SemanticThreadState;
};

export type ConversationContextCheckpoint = {
  contextVersion: number;
  compactedMessageCount: number;
  recentMessageCount: number;
  estimatedCharacters: number;
  estimatedTokens?: number;
  updatedAt: string;
};

type BuildContextInput = {
  conversationId: string;
  turnId: string;
  contextVersion: number;
  messages: ConversationContextMessage[];
  fullHistory?: boolean;
  semanticThread?: SemanticThreadState;
};

type ResolveSemanticThreadInput = {
  previous?: SemanticThreadState;
  observed?: unknown;
  relation?: SemanticTurnRelation;
  topic?: string;
  anchor?: string;
  respondsTo?: string;
  openLoop?: string;
  continuationGoal?: string;
  lastAssistantContribution?: string;
};

const normalLimits = {
  recentCharacters: 12_000,
  recentMessages: 12,
  archivedUserEvidence: 8,
  archivedEvidenceCharacters: 7_200,
  summaryCharacters: 3_000,
};

const fullHistoryLimits = {
  recentCharacters: 24_000,
  recentMessages: 24,
  archivedUserEvidence: 120,
  archivedEvidenceCharacters: 30_000,
  summaryCharacters: 12_000,
};

export const contextTokenBudgets = {
  consultant: 8_000,
  theorySelection: 2_500,
  supervision: 6_000,
  summary: 12_000,
} as const;

export function estimateContextTokens(value: string | ConversationContextPacket) {
  const text = typeof value === "string"
    ? value
    : [
        ...value.recentMessages.map((message) => message.content),
        value.compactedSummary,
        ...value.archivedUserEvidence.map((item) => item.content),
      ].join("\n");
  // A conservative mixed Chinese/English estimate used only for budgeting.
  return Math.max(0, Math.ceil(text.length / 2));
}

function compactText(value: unknown, limit: number) {
  return typeof value === "string"
    ? value.trim().replace(/\s+/g, " ").slice(0, limit)
    : "";
}

function sanitizeMessages(value: unknown): ConversationContextMessage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const message = raw as Partial<ConversationContextMessage>;
    if (
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string" ||
      !message.content.trim()
    ) {
      return [];
    }
    return [{ role: message.role, content: message.content.slice(0, 4_000) }];
  }).slice(-240);
}

function selectRecentMessages(
  messages: ConversationContextMessage[],
  characterBudget: number,
  messageBudget: number,
) {
  const kept: ConversationContextMessage[] = [];
  let remaining = characterBudget;
  for (const message of [...messages].reverse()) {
    if (kept.length >= messageBudget || remaining <= 0) break;
    const content = message.content.length > remaining
      ? message.content.slice(-remaining)
      : message.content;
    kept.push({ role: message.role, content });
    remaining -= content.length;
  }
  return kept.reverse();
}

function representativeIndexes(length: number, limit: number) {
  if (length <= limit) return Array.from({ length }, (_, index) => index);
  const headCount = Math.min(4, Math.floor(limit / 3));
  const tailCount = limit - headCount;
  return [
    ...Array.from({ length: headCount }, (_, index) => index),
    ...Array.from({ length: tailCount }, (_, index) => length - tailCount + index),
  ];
}

function buildArchivedContext(
  messages: ConversationContextMessage[],
  evidenceLimit: number,
  evidenceCharacterLimit: number,
  summaryCharacterLimit: number,
) {
  const userMessages = messages.filter((message) => message.role === "user");
  const archivedUserEvidence: ArchivedUserEvidence[] = [];
  let remainingEvidenceCharacters = evidenceCharacterLimit;
  for (let index = userMessages.length - 1; index >= 0; index -= 1) {
    if (archivedUserEvidence.length >= evidenceLimit || remainingEvidenceCharacters <= 0) break;
    const content = compactText(userMessages[index]?.content, Math.min(900, remainingEvidenceCharacters));
    if (!content) continue;
    archivedUserEvidence.push({ turnId: `archived-user-${index + 1}`, content });
    remainingEvidenceCharacters -= content.length;
  }
  archivedUserEvidence.reverse();

  const selectedMessageIndexes = representativeIndexes(messages.length, Math.min(20, evidenceLimit));
  const lines = selectedMessageIndexes.map((index) => {
    const message = messages[index];
    const speaker = message.role === "user" ? "用户原话" : "较早回复";
    return `- ${speaker}：${compactText(message.content, message.role === "user" ? 520 : 320)}`;
  });
  const compactedSummary = lines.length
    ? `以下是当前对话较早片段的提取式索引，只用于保持本对话连续性，不代表跨对话记忆，也不能把较早回复当成用户证据：\n${lines.join("\n")}`
        .slice(0, summaryCharacterLimit)
    : "";

  return { archivedUserEvidence, compactedSummary };
}

export function buildConversationContextPacket(input: BuildContextInput): ConversationContextPacket {
  const limits = input.fullHistory ? fullHistoryLimits : normalLimits;
  const messages = sanitizeMessages(input.messages);
  const recentMessages = selectRecentMessages(
    messages,
    limits.recentCharacters,
    limits.recentMessages,
  );
  const compactedMessageCount = Math.max(0, messages.length - recentMessages.length);
  const archivedMessages = messages.slice(0, compactedMessageCount);
  const archived = buildArchivedContext(
    archivedMessages,
    limits.archivedUserEvidence,
    limits.archivedEvidenceCharacters,
    limits.summaryCharacters,
  );

  const packet = {
    conversationId: compactText(input.conversationId, 120),
    turnId: compactText(input.turnId, 120),
    contextVersion: Math.max(1, Math.min(1_000_000, Math.floor(input.contextVersion || 1))),
    recentMessages,
    compactedSummary: archived.compactedSummary,
    archivedUserEvidence: archived.archivedUserEvidence,
    compactedMessageCount,
    totalMessageCount: messages.length,
    estimatedCharacters:
      recentMessages.reduce((total, message) => total + message.content.length, 0) +
      archived.compactedSummary.length +
      archived.archivedUserEvidence.reduce((total, item) => total + item.content.length, 0),
    semanticThread: sanitizeSemanticThreadState(input.semanticThread),
    budgetProfile: input.fullHistory ? "full_history" as const : "normal" as const,
  };
  return { ...packet, estimatedTokens: estimateContextTokens(packet) };
}

export function sanitizeConversationContextPacket(value: unknown): ConversationContextPacket | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<ConversationContextPacket>;
  const conversationId = compactText(raw.conversationId, 120);
  const turnId = compactText(raw.turnId, 120);
  if (!conversationId || !turnId) return null;
  const recentMessages = sanitizeMessages(raw.recentMessages);
  const archivedUserEvidence = Array.isArray(raw.archivedUserEvidence)
    ? raw.archivedUserEvidence.flatMap((item, index) => {
        if (!item || typeof item !== "object") return [];
        const evidence = item as Partial<ArchivedUserEvidence>;
        const content = compactText(evidence.content, 900);
        if (!content) return [];
        return [{
          turnId: compactText(evidence.turnId, 120) || `archived-user-${index + 1}`,
          content,
        }];
      }).slice(0, 120)
    : [];

  const packet = {
    conversationId,
    turnId,
    contextVersion:
      typeof raw.contextVersion === "number" && Number.isFinite(raw.contextVersion)
        ? Math.max(1, Math.min(1_000_000, Math.floor(raw.contextVersion)))
        : 1,
    recentMessages,
    compactedSummary: compactText(raw.compactedSummary, 14_000),
    archivedUserEvidence,
    compactedMessageCount:
      typeof raw.compactedMessageCount === "number"
        ? Math.max(0, Math.min(240, Math.floor(raw.compactedMessageCount)))
        : 0,
    totalMessageCount:
      typeof raw.totalMessageCount === "number"
        ? Math.max(recentMessages.length, Math.min(240, Math.floor(raw.totalMessageCount)))
        : recentMessages.length,
    estimatedCharacters:
      typeof raw.estimatedCharacters === "number"
        ? Math.max(0, Math.min(120_000, Math.floor(raw.estimatedCharacters)))
        : recentMessages.reduce((total, message) => total + message.content.length, 0),
    semanticThread: sanitizeSemanticThreadState(raw.semanticThread),
    budgetProfile: raw.budgetProfile === "full_history" ? "full_history" as const : "normal" as const,
  };
  return { ...packet, estimatedTokens: typeof raw.estimatedTokens === "number"
    ? Math.max(0, Math.min(100_000, Math.floor(raw.estimatedTokens)))
    : estimateContextTokens(packet) };
}

export function resolveSemanticThread(input: ResolveSemanticThreadInput): SemanticThreadState {
  const previous = sanitizeSemanticThreadState(input.previous, createSemanticThreadState());
  const observed = sanitizeSemanticThreadState(input.observed, previous);
  return sanitizeSemanticThreadState({
    ...observed,
    relation: input.relation ?? observed.relation,
    topic: input.topic ?? observed.topic,
    anchor: input.anchor ?? observed.anchor,
    respondsTo: input.respondsTo ?? observed.respondsTo,
    openLoop: input.openLoop ?? observed.openLoop,
    continuationGoal: input.continuationGoal ?? observed.continuationGoal,
    lastAssistantContribution:
      input.lastAssistantContribution ?? observed.lastAssistantContribution,
  }, previous);
}

export function contextCheckpoint(packet: ConversationContextPacket): ConversationContextCheckpoint {
  return {
    contextVersion: packet.contextVersion,
    compactedMessageCount: packet.compactedMessageCount,
    recentMessageCount: packet.recentMessages.length,
    estimatedCharacters: packet.estimatedCharacters,
    estimatedTokens: packet.estimatedTokens ?? estimateContextTokens(packet),
    updatedAt: new Date().toISOString(),
  };
}

export function contextPrelude(packet: ConversationContextPacket | null) {
  if (!packet) return "";
  const thread = packet.semanticThread;
  const threadPrelude = thread.topic || thread.anchor || thread.openLoop
    ? JSON.stringify({
        schema: "semantic_context_v2",
        topic: thread.topic || "",
        anchor: thread.anchor || "",
        respondsTo: thread.respondsTo || "",
        relation: thread.relation,
        openLoop: thread.openLoop || "",
        continuationGoal: thread.continuationGoal || "",
        instruction: "语义线程只用于保持连续性；它不要求新增问题，也不替代用户本轮内容。",
      })
    : "";
  return [
    JSON.stringify({
      schema: "conversation_context_checkpoint_v2",
      conversationId: packet.conversationId,
      contextVersion: packet.contextVersion,
      estimatedTokens: packet.estimatedTokens ?? estimateContextTokens(packet),
      compactedMessageCount: packet.compactedMessageCount,
      instruction: "上下文只用于恢复事实和连续性；调试日志不属于上下文。",
    }),
    threadPrelude,
    packet.compactedSummary,
  ].filter(Boolean).join("\n");
}
