import dialogueKnowledge from "@/app/dialogue-knowledge.json";
import type { ConversationState, DialogueMove } from "@/lib/emotion-canvas";

export type ConversationIntent =
  | "continue"
  | "topic_skip"
  | "handoff"
  | "pause"
  | "checkpoint"
  | "finish";

export type TurnObservation = {
  engagement: "open" | "low_bandwidth" | "overloaded";
  boundaryScope: "none" | "probe" | "topic" | "session";
  declinedFocus: string;
  userAgency: "leading" | "shared" | "delegated";
  responseBurden: "low" | "medium" | "high";
  handoffToAssistant: boolean;
  correction: boolean;
  processEvidence: string;
  formulation: {
    centralPattern: string;
    innerTension: string;
    protectedValue: string;
    alternative: string;
    confidence: "low" | "medium" | "high";
    confirmation: "untested" | "partial" | "confirmed" | "rejected";
    evidence: string[];
  };
};

export type DialoguePlan = {
  move: DialogueMove;
  moveLabel: string;
  objective: string;
  questionPolicy: "no_question" | "optional" | "one_open_question" | "one_confirmation" | "one_choice";
  mustContributeFirst: boolean;
  focus: string;
  reason: string;
  prohibited: string[];
  knowledgeVersion: string;
};

type PlanInput = {
  intent: ConversationIntent;
  latestUserMessage: string;
  state: ConversationState;
  observation: TurnObservation;
  summaryRequested: boolean;
};

const moves = dialogueKnowledge.moves as Record<DialogueMove, {
  label: string;
  purpose: string;
  questionPolicy: DialoguePlan["questionPolicy"];
}>;

function compact(value: unknown, limit = 180) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function oneOf<T extends string>(value: unknown, values: readonly T[], fallback: T): T {
  return typeof value === "string" && values.includes(value as T) ? value as T : fallback;
}

function stringList(value: unknown, limit = 4) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
        .map((item) => compact(item, 120))
        .slice(0, limit)
    : [];
}

export function baselineTurnObservation(
  intent: ConversationIntent,
  state: ConversationState,
): TurnObservation {
  const topicBoundary = intent === "topic_skip";
  const handoff = intent === "handoff";
  return {
    engagement: topicBoundary ? "low_bandwidth" : state.engagement,
    boundaryScope: intent === "pause" ? "session" : topicBoundary ? "probe" : state.boundaryScope,
    declinedFocus: topicBoundary ? state.focus : state.declinedFocus,
    userAgency: handoff || topicBoundary ? "delegated" : state.userAgency,
    responseBurden: topicBoundary ? "high" : state.engagement === "overloaded" ? "high" : "medium",
    handoffToAssistant: handoff || topicBoundary,
    correction: false,
    processEvidence: "",
    formulation: {
      centralPattern: state.centralPattern,
      innerTension: "",
      protectedValue: "",
      alternative: "",
      confidence: state.formulationStatus === "confirmed" ? "high" : "low",
      confirmation: state.formulationStatus === "confirmed" ? "confirmed" : "untested",
      evidence: [],
    },
  };
}

export function sanitizeTurnObservation(value: unknown, fallback: TurnObservation): TurnObservation {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const process = raw.processSignals && typeof raw.processSignals === "object"
    ? raw.processSignals as Record<string, unknown>
    : {};
  const formulation = raw.formulation && typeof raw.formulation === "object"
    ? raw.formulation as Record<string, unknown>
    : {};
  return {
    engagement: oneOf(process.engagement, ["open", "low_bandwidth", "overloaded"] as const, fallback.engagement),
    boundaryScope: oneOf(process.boundaryScope, ["none", "probe", "topic", "session"] as const, fallback.boundaryScope),
    declinedFocus: compact(process.declinedFocus, 160) || fallback.declinedFocus,
    userAgency: oneOf(process.userAgency, ["leading", "shared", "delegated"] as const, fallback.userAgency),
    responseBurden: oneOf(process.responseBurden, ["low", "medium", "high"] as const, fallback.responseBurden),
    handoffToAssistant: process.handoffToAssistant === true || fallback.handoffToAssistant,
    correction: process.correction === true,
    processEvidence: compact(process.evidence, 160),
    formulation: {
      centralPattern: compact(formulation.centralPattern, 240) || fallback.formulation.centralPattern,
      innerTension: compact(formulation.innerTension, 240),
      protectedValue: compact(formulation.protectedValue, 180),
      alternative: compact(formulation.alternative, 200),
      confidence: oneOf(formulation.confidence, ["low", "medium", "high"] as const, fallback.formulation.confidence),
      confirmation: oneOf(
        formulation.confirmation,
        ["untested", "partial", "confirmed", "rejected"] as const,
        fallback.formulation.confirmation,
      ),
      evidence: stringList(formulation.evidence),
    },
  };
}

function plan(move: DialogueMove, focus: string, reason: string, overrides: Partial<DialoguePlan> = {}): DialoguePlan {
  const definition = moves[move];
  return {
    move,
    moveLabel: definition.label,
    objective: definition.purpose,
    questionPolicy: definition.questionPolicy,
    mustContributeFirst: move === "hypothesize" || move === "connect" || move === "pivot",
    focus,
    reason,
    prohibited: ["重复被拒绝的问题", "把局部边界解释为会话结束", "用空泛安慰代替实质回应"],
    knowledgeVersion: dialogueKnowledge.version,
    ...overrides,
  };
}

export function createDialoguePlan(input: PlanInput): DialoguePlan {
  const { intent, latestUserMessage, state, observation, summaryRequested } = input;
  const formulationFocus = observation.formulation.centralPattern || state.centralPattern || state.focus;
  if (summaryRequested) {
    return plan("organize", formulationFocus, "用户明确要求阶段或最终整理", {
      questionPolicy: "no_question",
      mustContributeFirst: true,
      prohibited: ["继续扩展测评问题", "把编码标签直接展示给用户", "补写没有证据的心理结论"],
    });
  }
  if (intent === "topic_skip") {
    return plan("pivot", formulationFocus, "用户拒绝的是当前问法或局部话题，会话仍然开放", {
      prohibited: ["说停在这里", "等待用户重新启动对话", "换一种说法重复追问原问题"],
    });
  }
  if (intent === "handoff" || observation.handoffToAssistant) {
    if (state.formulationStatus === "confirmed" && state.centralPattern) {
      return plan(
        "connect",
        state.missing || state.focus,
        "核心理解已经得到用户确认，用户要求 AI 主动推进下一个信息焦点",
        {
          questionPolicy: "one_open_question",
          prohibited: ["再次复述同一核心理解并请求确认", "反问用户想聊什么", "宣布停止"],
        },
      );
    }
    return plan(
      observation.formulation.centralPattern ? "connect" : "hypothesize",
      formulationFocus,
      `用户用“${latestUserMessage.slice(0, 24)}”把组织和推进责任交给 AI`,
      {
        questionPolicy: "one_confirmation",
        prohibited: ["反问用户想聊什么", "宣布停止", "只回复收到、好的或停在这里"],
      },
    );
  }
  if (observation.correction || observation.formulation.confirmation === "rejected") {
    return plan("clarify", state.focus, "用户正在纠正先前理解，需要先更新而不是继续推进");
  }
  if (observation.boundaryScope === "probe" || observation.boundaryScope === "topic") {
    return plan("pivot", formulationFocus, "局部边界仍然有效，需要更换入口并降低回答负担");
  }
  if (observation.engagement === "overloaded" || observation.responseBurden === "high") {
    return plan("accompany", formulationFocus, "用户当前负担较高，本轮不继续索取信息", {
      mustContributeFirst: true,
    });
  }
  if (state.consecutiveQuestions >= 2) {
    return plan(
      observation.formulation.centralPattern ? "connect" : "reflect",
      formulationFocus,
      "此前已经连续提问，本轮必须先给出观察或理解",
      { questionPolicy: "optional", mustContributeFirst: true },
    );
  }
  const proposedPattern = compact(observation.formulation.centralPattern);
  const storedPattern = compact(state.centralPattern);
  const isNewUnconfirmedPattern = Boolean(
    proposedPattern &&
    observation.formulation.confirmation !== "confirmed" &&
    (state.formulationStatus !== "confirmed" || !storedPattern || proposedPattern !== storedPattern),
  );
  if (isNewUnconfirmedPattern) {
    return plan("hypothesize", observation.formulation.centralPattern, "已有跨证据理解，但尚未获得用户校准");
  }
  const stageMoves: Record<ConversationState["stage"], DialogueMove> = {
    context: "clarify",
    experience: "deepen",
    meaning: "connect",
    needs: "hypothesize",
    action: "organize",
    closure: "reflect",
  };
  return plan(stageMoves[state.stage], state.focus, "沿当前谈话进程选择一个动作，不按空白编码跳题");
}

export function applyObservationToState(
  state: ConversationState,
  observation: TurnObservation,
): ConversationState {
  const confirmation = observation.formulation.confirmation;
  return {
    ...state,
    engagement: observation.engagement,
    boundaryScope: observation.boundaryScope,
    declinedFocus: observation.declinedFocus,
    userAgency: observation.userAgency,
    formulationStatus: confirmation === "confirmed"
      ? "confirmed"
      : confirmation === "partial" || observation.formulation.confidence === "medium" || observation.formulation.confidence === "high"
        ? "testable"
        : "forming",
    centralPattern: confirmation === "rejected" ? "" : observation.formulation.centralPattern,
  };
}

export function applyDialogueResponseToState(
  state: ConversationState,
  planValue: DialoguePlan,
  replyMessages: string[],
): ConversationState {
  const questionCount = replyMessages.reduce(
    (total, message) => total + (message.match(/[？?]/g)?.length ?? 0),
    0,
  );
  return {
    ...state,
    lastMove: planValue.move,
    consecutiveQuestions: questionCount > 0 ? state.consecutiveQuestions + 1 : 0,
    boundaryScope: planValue.move === "pivot" ? "none" : state.boundaryScope,
    declinedFocus: planValue.move === "pivot" ? "" : state.declinedFocus,
    userAgency: "shared",
  };
}

export function dialoguePlanPrompt(planValue: DialoguePlan, observation: TurnObservation) {
  return `现在切换到“对话者”角色。观察者只提供建议，不是用户事实；不得把 AI 先前说过的话当证据。
本轮唯一交流动作：${planValue.moveLabel}（${planValue.move}）
目标：${planValue.objective}
焦点：${planValue.focus || "用户刚说的具体内容"}
选择理由：${planValue.reason}
问题策略：${planValue.questionPolicy}
必须先贡献实质内容：${planValue.mustContributeFirst ? "是" : "否"}
禁止：${planValue.prohibited.join("；")}
观察者的暂时概念化：${JSON.stringify(observation.formulation)}
输出 2 到 4 个自然短气泡，用 [[BUBBLE]] 分隔。先回应具体内容，再按本轮动作推进。除非用户明确暂停或结束，不能用“停在这里、不碰了、等你想说再说”等封闭表达。`;
}

export function isDeadEndReply(reply: string) {
  return /(?:那|就|先)?停在这(?:里|儿)|不碰了|等你(?:想|愿意)说(?:了)?再说|你想继续时再|到这里就好/.test(reply);
}

export function continuityRecovery(planValue: DialoguePlan, observation: TurnObservation) {
  const pattern = observation.formulation.centralPattern || planValue.focus;
  return pattern
    ? [
        "我刚才把话停死了，但你没有说要结束，只是不想沿原来的问法继续。",
        `我换成由我来组织：从已经说过的内容看，${pattern}。这只是一个暂时理解，你只需要告诉我像不像。`,
      ]
    : [
        "我刚才把话停死了，但你没有说要结束。",
        "不再追刚才那个问题。我先把已经听到的内容连起来，再提出一个可能的理解，你只需要判断像不像。",
      ];
}

export function confirmedProgressRecovery(planValue: DialoguePlan, state: ConversationState) {
  const focus = compact(state.missing || planValue.focus || "刚才这件事留下的具体影响", 120)
    .replace(/[。！？?!]+$/g, "");
  if (planValue.move === "deepen") {
    return [
      "嗯，我就沿着这一点往下走。",
      `下一步只看${focus}：最先出现的是身体感觉、情绪变化，还是某个具体动作？`,
    ];
  }
  if (planValue.move === "connect") {
    return [
      "明白，我继续往前连。",
      `接下来看看它和你想守住的东西有什么关系：${focus}？`,
    ];
  }
  if (planValue.move === "hypothesize") {
    return [
      "明白，我先把这一点放在这里。",
      `现在把注意力放到下一步：${focus}？`,
    ];
  }
  if (planValue.move === "organize" || planValue.move === "reflect") {
    return ["嗯，这一点对上了。", `我继续整理${focus}。`];
  }
  return [
    "嗯，这一点对上了，我继续往下走。",
    `${focus}？`,
  ];
}

export function affirmationProgressRecovery(state: ConversationState) {
  const nextFocus: Record<ConversationState["stage"], string> = {
    context: "先把场景落下来：当时谁在场，具体发生了什么？",
    experience: "换一个入口：这份模式出现时，身体或情绪最先有什么变化？",
    meaning: "换一个入口：这件事对你来说最像在提醒什么？",
    needs: "换一个入口：你最想保护、恢复或改变的是什么？",
    action: "换一个入口：下一步你更想尝试哪一种回应？",
    closure: "换一个入口：这份理解里还有哪一句需要修正？",
  };
  return [
    "我把你的确认记下了，不再重复刚才的理解。",
    nextFocus[state.stage],
  ];
}

export const dialogueKnowledgeView = dialogueKnowledge;
