import {
  sanitizeConversationAgenda,
  type AgendaProgress,
  type AgendaThread,
  type ConversationAgenda,
  type LayerId,
  type SemanticThreadState,
  type TopicEntry,
  type TopicEntryDecision,
  type TopicEntryPriority,
} from "@/lib/emotion-canvas";

export type AgendaIntent = "continue" | "topic_skip" | "handoff" | "pause" | "checkpoint" | "finish";

export type AgendaTransition = "stay" | "advance" | "offer_direction" | "organize";

export type AgendaDecision = {
  transition: AgendaTransition;
  threadId: string;
  sourceFocus: string;
  targetDirection: string;
  initiative: ConversationAgenda["initiative"];
  requiredProgress: string;
};

type UpdateAgendaInput = {
  agenda: ConversationAgenda;
  semanticThread: SemanticThreadState;
  turnId: string;
  intent: AgendaIntent;
  guidedMode: boolean;
  conversationGoal: ConversationAgenda["conversationGoal"];
  hasNewEvidence: boolean;
  entryCandidates?: AgendaEntryCandidate[];
  control?: AgendaControlInput;
};

export type AgendaEntryCandidate = {
  label: string;
  evidence?: string;
  relatedLayers?: LayerId[];
  priority?: TopicEntryPriority;
  priorityReason?: string;
  explorationGoal?: string;
  completionSignals?: string[];
};

export type AgendaControlInput = {
  decision?: TopicEntryDecision;
  targetEntryId?: string;
  targetEntryLabel?: string;
  reason?: string;
};

function compact(value: unknown, limit = 220) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function normalized(value: string) {
  return value.replace(/[\s，。；、！!？?：“”"'（）()\[\]【】]/g, "");
}

function similar(left: string, right: string) {
  const a = normalized(left);
  const b = normalized(right);
  if (!a || !b) return false;
  return a.includes(b) || b.includes(a);
}

function uniqueStrings(values: string[], limit = 8) {
  const seen = new Set<string>();
  return values
    .map((value) => compact(value))
    .filter((value) => {
      const key = normalized(value);
      if (key.length < 3 || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(-limit);
}

function threadId(topic: string) {
  let hash = 2166136261;
  for (const character of normalized(topic)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `thread_${(hash >>> 0).toString(36)}`;
}

function entryId(label: string) {
  return threadId(label).replace("thread_", "entry_");
}

function priorityRank(priority: TopicEntryPriority) {
  return priority === "high" ? 3 : priority === "medium" ? 2 : 1;
}

function mergeEntryCandidate(
  entries: TopicEntry[],
  candidate: AgendaEntryCandidate,
  sourceTurnId: string,
) {
  const label = compact(candidate.label, 180);
  if (!label) return;
  const existing = entries.find((entry) => similar(entry.label, label));
  const priority = candidate.priority === "high" || candidate.priority === "low"
    ? candidate.priority
    : "medium";
  if (existing) {
    existing.evidence = compact(candidate.evidence, 240) || existing.evidence;
    existing.relatedLayers = [...new Set([
      ...existing.relatedLayers,
      ...(candidate.relatedLayers ?? []),
    ])].slice(0, 6);
    if (priorityRank(priority) > priorityRank(existing.priority)) existing.priority = priority;
    existing.priorityReason = compact(candidate.priorityReason) || existing.priorityReason;
    existing.explorationGoal = compact(candidate.explorationGoal) || existing.explorationGoal;
    existing.completionSignals = uniqueStrings([
      ...existing.completionSignals,
      ...(candidate.completionSignals ?? []),
    ], 6);
    if (existing.status === "superseded") existing.status = "candidate";
    return;
  }
  entries.push({
    id: entryId(label),
    label,
    evidence: compact(candidate.evidence, 240),
    sourceTurnId,
    relatedLayers: [...new Set(candidate.relatedLayers ?? [])].slice(0, 6),
    status: "candidate",
    priority,
    priorityReason: compact(candidate.priorityReason),
    explorationGoal: compact(candidate.explorationGoal),
    completionSignals: uniqueStrings(candidate.completionSignals ?? [], 6),
    turnCount: 0,
    lowGainTurns: 0,
  });
}

function nextEntry(entries: TopicEntry[], excludedId = "") {
  return entries
    .filter((entry) => entry.id !== excludedId && (entry.status === "candidate" || entry.status === "parked"))
    .sort((left, right) =>
      priorityRank(right.priority) - priorityRank(left.priority) ||
      left.turnCount - right.turnCount,
    )[0];
}

function createThread(semanticThread: SemanticThreadState): AgendaThread {
  const topic = compact(semanticThread.topic || semanticThread.anchor || "当前话题", 180);
  return {
    id: threadId(topic),
    topic,
    status: "active",
    anchor: compact(semanticThread.anchor),
    openLoops: uniqueStrings([semanticThread.openLoop]),
    resolvedPoints: [],
    adjacentDirections: uniqueStrings([semanticThread.continuationGoal]),
    turnCount: 0,
  };
}

export function updateConversationAgenda(input: UpdateAgendaInput): ConversationAgenda {
  const previous = sanitizeConversationAgenda(input.agenda);
  const firstUpdateForTurn = previous.lastUpdatedTurnId !== input.turnId;
  const semantic = input.semanticThread;
  const topic = compact(semantic.topic || semantic.anchor || "当前话题", 180);
  let threads = previous.threads.map((thread) => ({ ...thread }));
  const entries = previous.entries.map((entry) => ({
    ...entry,
    relatedLayers: [...entry.relatedLayers],
    completionSignals: [...entry.completionSignals],
  }));
  for (const candidate of input.entryCandidates ?? []) {
    mergeEntryCandidate(entries, candidate, input.turnId);
  }
  if (!entries.length && topic) {
    mergeEntryCandidate(entries, {
      label: topic,
      evidence: semantic.anchor,
      priority: "medium",
      priorityReason: "当前语义线程",
      explorationGoal: semantic.openLoop || semantic.continuationGoal,
    }, input.turnId);
  }
  let active = threads.find((thread) => thread.id === previous.activeThreadId);
  const topicChanged = semantic.relation === "new_topic" && active && !similar(active.topic, topic);

  if (!active || topicChanged) {
    if (active) active.status = "dormant";
    const existing = threads.find((thread) => similar(thread.topic, topic));
    if (existing) {
      existing.status = "active";
      active = existing;
    } else {
      active = createThread(semantic);
      threads.push(active);
    }
  }

  active.topic = topic || active.topic;
  active.anchor = compact(semantic.anchor) || active.anchor;
  active.openLoops = uniqueStrings([...active.openLoops, semantic.openLoop]);
  active.adjacentDirections = uniqueStrings([
    ...active.adjacentDirections,
    semantic.continuationGoal,
  ]);

  let lastProgress: AgendaProgress = previous.lastProgress;
  let stagnationCount = previous.stagnationCount;
  let initiative = previous.initiative;
  let lastDecision: TopicEntryDecision = input.control?.decision ?? "stay";
  let decisionReason = compact(input.control?.reason);
  let activeEntry = entries.find((entry) => entry.id === previous.activeEntryId && entry.status === "active") ||
    entries.find((entry) => entry.status === "active");
  const controlledTarget = entries.find((entry) =>
    entry.id === input.control?.targetEntryId ||
    (input.control?.targetEntryLabel && similar(entry.label, input.control.targetEntryLabel)),
  );

  if (activeEntry && (lastDecision === "resolve" || lastDecision === "close")) {
    activeEntry.status = "resolved";
    activeEntry = undefined;
  } else if (activeEntry && (lastDecision === "park" || lastDecision === "switch")) {
    activeEntry.status = "parked";
    activeEntry = undefined;
  }

  if (input.intent === "topic_skip" && activeEntry) {
    activeEntry.status = "declined";
    decisionReason = "用户拒绝继续当前入口";
    lastDecision = "switch";
    activeEntry = undefined;
  }

  if (controlledTarget && controlledTarget.status !== "resolved" && controlledTarget.status !== "declined") {
    activeEntry = controlledTarget;
  }
  if (!activeEntry && input.intent !== "finish") activeEntry = nextEntry(entries);
  if (activeEntry) {
    for (const entry of entries) {
      if (entry.id !== activeEntry.id && entry.status === "active") entry.status = "parked";
    }
    activeEntry.status = "active";
  }
  if (firstUpdateForTurn) {
    active.turnCount += 1;
    if (semantic.relation === "agreement") {
      const resolved = compact(semantic.respondsTo || semantic.anchor);
      active.resolvedPoints = uniqueStrings([...active.resolvedPoints, resolved], 12);
      active.openLoops = active.openLoops.filter((item) => !similar(item, resolved));
      lastProgress = "resolved_point";
      stagnationCount = Math.min(9, stagnationCount + 1);
      initiative = input.guidedMode ? "assistant" : previous.initiative;
    } else if (input.intent === "handoff") {
      lastProgress = "none";
      stagnationCount = Math.min(9, stagnationCount + 1);
      initiative = "assistant";
    } else if (semantic.relation === "correction" || input.hasNewEvidence) {
      lastProgress = "new_evidence";
      stagnationCount = 0;
      initiative = semantic.relation === "new_topic" ? "user" : "shared";
    } else {
      lastProgress = "none";
      stagnationCount = Math.min(9, stagnationCount + 1);
    }
    if (activeEntry) {
      activeEntry.turnCount = Math.min(99, activeEntry.turnCount + 1);
      activeEntry.lowGainTurns = input.hasNewEvidence
        ? 0
        : Math.min(9, activeEntry.lowGainTurns + 1);
      if (activeEntry.lowGainTurns >= 2) {
        const alternative = nextEntry(entries, activeEntry.id);
        if (alternative) {
          activeEntry.status = "parked";
          alternative.status = "active";
          activeEntry = alternative;
          lastDecision = "switch";
          decisionReason = "当前入口连续两轮没有产生会改变理解的信息，切换到优先级最高的候选入口";
        } else {
          lastDecision = "resolve";
          decisionReason = "当前入口连续两轮没有实质信息增量，已达到局部检查点";
        }
      }
    }
  }

  if (input.intent === "topic_skip") initiative = "assistant";
  if (input.intent === "pause" || input.intent === "finish") initiative = "user";
  if (input.intent === "checkpoint") active.status = "checkpoint";
  else if (input.intent === "finish") {
    active.status = "completed";
    if (activeEntry) activeEntry.status = "resolved";
    activeEntry = undefined;
    lastDecision = "close";
    decisionReason = "用户明确结束当前对话";
  }
  else if (active.status === "checkpoint") active.status = "active";

  threads = threads.slice(-8);
  return sanitizeConversationAgenda({
    conversationGoal: input.conversationGoal,
    activeThreadId: active.id,
    threads,
    initiative,
    lastProgress,
    stagnationCount,
    lastUpdatedTurnId: input.turnId,
    entries: entries.slice(-12),
    activeEntryId: activeEntry?.id || "",
    lastDecision,
    decisionReason,
  }, previous);
}

export function decideAgendaTransition(
  agenda: ConversationAgenda,
  semanticThread: SemanticThreadState,
): AgendaDecision {
  const current = agenda.threads.find((thread) => thread.id === agenda.activeThreadId);
  const activeEntry = agenda.entries.find((entry) => entry.id === agenda.activeEntryId);
  const candidate = nextEntry(agenda.entries, activeEntry?.id);
  const sourceFocus = compact(
    semanticThread.respondsTo || semanticThread.anchor || current?.anchor || current?.topic,
  );
  const adjacent = compact(
    candidate?.label || activeEntry?.explorationGoal || current?.adjacentDirections.at(-1) ||
      semanticThread.continuationGoal || semanticThread.openLoop,
  );
  if (agenda.lastDecision === "switch" || agenda.lastDecision === "resolve" || (activeEntry?.lowGainTurns ?? 0) >= 2) {
    return {
      transition: candidate ? "offer_direction" : "organize",
      threadId: current?.id || "",
      sourceFocus,
      targetDirection: adjacent,
      initiative: candidate ? "assistant" : agenda.initiative,
      requiredProgress: candidate
        ? `停止继续深挖已饱和入口，转向更高优先级入口“${candidate.label}”，并说明两者的连接`
        : "当前入口已足够，不再制造新问题；整理已有理解，并允许用户结束或继续",
    };
  }
  if (semanticThread.relation !== "agreement") {
    return {
      transition: "stay",
      threadId: current?.id || "",
      sourceFocus,
      targetDirection: adjacent,
      initiative: agenda.initiative,
      requiredProgress: "沿当前活跃话题产生一个可辨认的信息增量",
    };
  }
  if (agenda.stagnationCount >= 2) {
    return {
      transition: "offer_direction",
      threadId: current?.id || "",
      sourceFocus,
      targetDirection: adjacent,
      initiative: "assistant",
      requiredProgress: "停止继续解释已确认观点，主动提出一个相邻视角、可能代价或两个可选择的推进方向",
    };
  }
  return {
    transition: "advance",
    threadId: current?.id || "",
    sourceFocus,
    targetDirection: adjacent,
    initiative: "assistant",
    requiredProgress: "把已确认观点作为起点，推进到一个相关但不同的新焦点，并说明两者为什么相连",
  };
}
