import dialogueKnowledge from "@/app/dialogue-knowledge.json";
import {
  decideAgendaTransition,
  type AgendaEntryCandidate,
  type AgendaDecision,
} from "@/lib/conversation-agenda";
import {
  layerIds,
  layerLabels,
  sanitizeSemanticThreadState,
  type ConversationState,
  type DialogueProposition,
  type DialogueMove,
  type EmotionCanvas,
  type LayerId,
  type SemanticThreadState,
} from "@/lib/emotion-canvas";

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
  semanticThread: SemanticThreadState;
  topicEntrances: AgendaEntryCandidate[];
  situationMap: SituationMap;
  calibration: TurnCalibration;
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

export type SituationMap = {
  episodes: Array<{
    id: string;
    scene: string;
    evidence: string;
    affectSignal: string;
    status: "new" | "continued" | "corrected" | "historical_reference";
  }>;
  relation: "single" | "parallel" | "contrast" | "sequence" | "unclear";
  primaryEpisodeId: string;
  evidenceScope: "none" | "latest_turn" | "correction" | "historical_reconciliation";
  newEvidence: boolean;
};

export type TurnCalibration = {
  status: "none" | "confirmed" | "corrected" | "rejected" | "already_answered";
  acceptedClaims: string[];
  rejectedClaims: string[];
  evidence: string;
  targetPropositionId: string;
  referential: boolean;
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
  canvasGuidance: CanvasGuidance;
  responseContract: ResponseContract;
  semanticThread: SemanticThreadState;
  trajectory: AgendaDecision;
};

export type ResponseContract = {
  requiredContribution: string;
  multiSituation: boolean;
  openingPolicy: string;
  prohibitedOpenings: string[];
  somaticProbeAllowed: boolean;
  somaticProbeReason: string;
  allowedProbeLayers: LayerId[];
};

export type CanvasLayerStatus = "empty" | "tentative" | "supported" | "saturated" | "declined";

export type CanvasGuidance = {
  mode: "stay" | "bridge" | "offer_closure";
  targetLayer: LayerId | null;
  targetLabel: string;
  instruction: string;
  reason: string;
};

export type CanvasReview = {
  layerStatus: Record<LayerId, CanvasLayerStatus>;
  relevantGaps: Array<{
    layer: LayerId;
    priority: "high" | "medium" | "low";
    relevance: number;
    bridgeHint: string;
  }>;
  currentThreadStatus: "active" | "checkpoint" | "stalled";
  stableWindow: number;
  closureEligible: boolean;
};

type PlanInput = {
  intent: ConversationIntent;
  latestUserMessage: string;
  state: ConversationState;
  observation: TurnObservation;
  summaryRequested: boolean;
  canvas?: EmotionCanvas;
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

const moveContributions: Record<DialogueMove, string> = {
  reflect: "只抓一个真正发生变化的具体点，并说明它为什么值得停留；不能按顺序重播用户整段话",
  deepen: "沿当前焦点增加一个新的体验维度，只推进一层，不重新总结已经说过的内容",
  hypothesize: "提出一个可撤回的暂时结构和一个校准点，不能把假设写成用户已经同意的事实",
  connect: "在至少两条已有证据之间完成比较、区分或连接，不能逐条复述后停住",
  advance: "从已确认内容推进到一个相关但不同的新焦点，并明确说明连接，不能继续解释原句",
  suggest: "主动提出一个新视角、可能代价或两个可选择方向，不能把组织责任重新推回用户",
  pivot: "承认原入口不合适，并给出一个负担更低的新入口，不能换词重复原问题",
  organize: "组织已经有证据的结构并明确边界，不能把编码名称或空白层排列给用户",
  clarify: "指出一处会改变理解的差异，只澄清这一处，不泛泛重述全部经历",
  accompany: "提供一句落在具体处境上的陪伴，不索取新信息，也不用空泛理解替代内容",
};

function detectsMultipleSituations(message: string) {
  const compactMessage = compact(message, 1200);
  const clauses = compactMessage
    .split(/[。！？；\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 6);
  const explicitPair = /(?:一方面[\s\S]{0,120}另一方面|一边[\s\S]{0,120}一边|第一(?:件|种|个)[\s\S]{0,180}第二(?:件|种|个)|既[\s\S]{0,120}又)/.test(compactMessage);
  const sceneShift = /(?:另一件|还有一件|与此同时|后来|然后|回家后|到了[^，。]{0,20}(?:时|以后)|在另一边|换到另一个)/.test(compactMessage);
  return explicitPair || (clauses.length >= 2 && sceneShift);
}

const somaticSignalPattern = /(?:身体|心口|胸口|呼吸|心跳|肩颈|喉咙|胃里|肚子|头皮|手心|发抖|出汗|僵住|发紧|胸闷|疼痛|酸痛|麻木)/;
const domainSignalPatterns: Partial<Record<LayerId, RegExp>> = {
  "4": /(?:意味着|说明你|有没有意义|价值判断|怎么看待自己|代表什么)/,
  "5": /(?:需要什么|想守住|想保护|最在乎|想获得|希望得到|真正需要)/,
  "6": /(?:下一步.{0,12}(?:做|行动)|打算怎么|准备怎么|怎么回应|采取什么|具体行动)/,
};

function observationHasSomaticEvidence(latestUserMessage: string, observation?: TurnObservation) {
  const evidence = [
    latestUserMessage,
    observation?.processEvidence ?? "",
    ...(observation?.situationMap.episodes.flatMap((episode) => [episode.evidence, episode.affectSignal]) ?? []),
  ].join(" ");
  return somaticSignalPattern.test(evidence);
}

function responseContract(
  move: DialogueMove,
  latestUserMessage: string,
  observation?: TurnObservation,
  guidance?: CanvasGuidance,
  state?: ConversationState,
): ResponseContract {
  const multiSituation = (observation?.situationMap.episodes.length ?? 0) >= 2 ||
    detectsMultipleSituations(latestUserMessage);
  const alreadyAnswered = observation?.calibration.status === "already_answered";
  const correction = observation?.calibration.status === "corrected" ||
    observation?.calibration.status === "rejected" || observation?.correction;
  const hasSomaticEvidence = observationHasSomaticEvidence(latestUserMessage, observation);
  const intentionalSomaticBridge = observation?.calibration.status === "none" &&
    guidance?.mode === "bridge" && guidance.targetLayer === "2";
  const somaticProbeAllowed = !correction && (hasSomaticEvidence || intentionalSomaticBridge);
  const allowedProbeLayers = new Set<LayerId>();
  if (!correction && state) {
    const stageLayer = stageTargetLayer[state.stage];
    if (state.layerExploration[stageLayer].status !== "saturated") allowedProbeLayers.add(stageLayer);
    if (state.stage === "experience") allowedProbeLayers.add("3");
    if (somaticProbeAllowed) allowedProbeLayers.add("2");
    if (guidance?.mode === "bridge" && guidance.targetLayer) allowedProbeLayers.add(guidance.targetLayer);
    for (const [layer, pattern] of Object.entries(domainSignalPatterns) as Array<[LayerId, RegExp]>) {
      if (pattern.test(latestUserMessage)) allowedProbeLayers.add(layer);
    }
  }
  return {
    requiredContribution: alreadyAnswered
      ? "用户指出该问题已经回答过：不得再次总结或换词追问，必须承认重复并推进到一个真正不同的焦点"
      : multiSituation
      ? "用户描述了多个情境：本轮必须完成比较、区分、连接或优先级选择中的至少一种，禁止逐件复述"
      : moveContributions[move],
    multiSituation,
    openingPolicy: "第一条消息直接给出本轮新贡献，不先做礼貌确认或同义改写",
    prohibitedOpenings: ["我看见", "我看到", "我听见", "我理解", "我能理解", "听起来", "看起来", "谢谢你愿意分享"],
    somaticProbeAllowed,
    somaticProbeReason: hasSomaticEvidence
      ? "用户本轮已经提供身体线索，可以沿原话追问"
      : intentionalSomaticBridge
        ? "当前项目已经到达检查点，规划器明确选择身体与行为层作为自然桥接"
        : correction
          ? "用户正在纠正理解，本轮只能完成撤回和校准，不能索取身体信息"
          : "当前用户证据和对话计划都没有打开身体体验入口",
    allowedProbeLayers: [...allowedProbeLayers],
  };
}

const stageTargetLayer: Record<ConversationState["stage"], LayerId> = {
  context: "1",
  experience: "3",
  meaning: "4",
  needs: "5",
  action: "6",
  closure: "3",
};

const bridgeHints: Record<LayerId, string> = {
  "1": "从刚才这件事带来的整体状态切入，不要求用户重新讲完整经过",
  "2": "从身体感觉或最先出现的动作切入，不把身体反应替用户补出来",
  "3": "从当前感受的具体质地切入，不只重复情绪名称",
  "4": "从这件事对用户意味着什么切入，不把意义写成人格结论",
  "5": "从用户想守住、恢复或获得的东西切入，不把需要预设成答案",
  "6": "从用户已经尝试过或正在考虑的回应切入，不凭空安排行动",
};

function trailingZeroCount(values: number[]) {
  let count = 0;
  for (let index = values.length - 1; index >= 0 && values[index] === 0; index -= 1) count += 1;
  return count;
}

function canvasItemStatus(items: EmotionCanvas[LayerId][number][]): CanvasLayerStatus {
  if (!items.length) return "empty";
  if (items.some((item) => item.evidence?.includes("待确认"))) return "tentative";
  return "supported";
}

export function reviewCanvas(
  canvas: EmotionCanvas,
  state: ConversationState,
  observation: TurnObservation,
): CanvasReview {
  const declined = state.declinedFocus.trim();
  const layerStatus = Object.fromEntries(
    layerIds.map((layer) => [
      layer,
      state.layerExploration[layer].status === "saturated"
        ? "saturated"
        : canvas[layer].length === 0 && declined.includes(layerLabels[layer])
        ? "declined"
        : canvasItemStatus(canvas[layer]),
    ]),
  ) as Record<LayerId, CanvasLayerStatus>;
  const meaningfulEvidence = observation.situationMap.newEvidence || Boolean(
    observation.processEvidence.trim() || observation.formulation.evidence.length,
  );
  const currentThreadStatus: CanvasReview["currentThreadStatus"] =
    observation.correction || observation.formulation.confirmation === "rejected"
      ? "stalled"
      : observation.boundaryScope === "probe" || observation.boundaryScope === "topic"
        ? "stalled"
        : meaningfulEvidence || observation.formulation.confirmation === "partial"
          ? "active"
          : state.consecutiveQuestions >= 2 || state.lastMove === "hypothesize" || state.lastMove === "connect"
            ? "checkpoint"
            : "active";

  const targetLayer = stageTargetLayer[state.stage];
  const relevantGaps = layerIds
    .filter((layer) => layerStatus[layer] === "empty")
    .filter((layer) => state.layerExploration[layer].status !== "saturated")
    .filter((layer) => !declined || !declined.includes(layerLabels[layer]))
    .map((layer) => {
      const unresolved = state.unresolvedLayers.includes(layer);
      const isStageTarget = layer === targetLayer;
      return {
        layer,
        priority: unresolved ? "high" : isStageTarget ? "medium" : "low",
        relevance: unresolved ? 3 : isStageTarget ? 2 : 1,
        bridgeHint: bridgeHints[layer],
      } as const;
    })
    .sort((left, right) => right.relevance - left.relevance);
  const stableWindow = trailingZeroCount(state.updateHistory);
  const closureEligible = state.converged &&
    state.closureReadiness === "ready" &&
    state.unresolvedLayers.length === 0 &&
    state.topicClosure !== "open" &&
    stableWindow >= 1;

  return {
    layerStatus,
    relevantGaps,
    currentThreadStatus,
    stableWindow,
    closureEligible,
  };
}

function bridgeGate(
  layer: LayerId,
  review: CanvasReview,
  state: ConversationState,
  observation: TurnObservation,
) {
  if (review.currentThreadStatus !== "checkpoint") return false;
  if (observation.correction || observation.calibration.status !== "none") return false;
  if (state.awaitingResponse && !state.alreadyAnswered) return false;

  const currentTarget = stageTargetLayer[state.stage];
  const isCurrentDomain = layer === currentTarget || (state.stage === "experience" && layer === "2");
  if (!isCurrentDomain) return false;
  if (layer === "5" && state.formulationStatus !== "confirmed") return false;
  if (layer === "6" && state.stage !== "action") return false;
  return true;
}

function canvasGuidance(
  review: CanvasReview,
  state: ConversationState,
  observation: TurnObservation,
): CanvasGuidance {
  if (review.closureEligible) {
    return {
      mode: "offer_closure",
      targetLayer: null,
      targetLabel: "收束",
      instruction: "当前话题和核心理解都已稳定，本轮自然提供整理、结束当前情景或继续三种选择，不要替用户自动结束",
      reason: "当前入口已充分，核心理解稳定且没有会改变结论的未决层；六层覆盖不作为结束门槛",
    };
  }
  if (review.currentThreadStatus === "checkpoint") {
    const gap = review.relevantGaps.find(
      (item) => item.priority !== "low" && bridgeGate(item.layer, review, state, observation),
    );
    if (gap) {
      return {
        mode: "bridge",
        targetLayer: gap.layer,
        targetLabel: layerLabels[gap.layer],
        instruction: `当前项目已出现自然停顿，可以从现有内容桥接到${layerLabels[gap.layer]}；${gap.bridgeHint}`,
        reason: gap.priority === "high" ? "该层缺口会影响当前核心理解" : "当前阶段稳定后存在相关信息缺口",
      };
    }
  }
  return {
    mode: "stay",
    targetLayer: null,
    targetLabel: "当前项目",
    instruction: "当前对话仍有动力，继续回应正在进行的项目；编码空缺不能单独触发跳题",
    reason: review.currentThreadStatus === "active"
      ? "最新一轮仍有实质信息"
      : review.currentThreadStatus === "stalled"
        ? "当前轮正在纠错或处理边界，禁止借编码空缺切换领域"
        : "候选缺口不属于当前阶段，或尚未满足该领域的前置条件",
  };
}

function decoratePlan(
  planValue: DialoguePlan,
  review: CanvasReview | undefined,
  state: ConversationState,
  observation: TurnObservation,
) {
  return {
    ...planValue,
    canvasGuidance: review ? canvasGuidance(review, state, observation) : {
      mode: "stay",
      targetLayer: null,
      targetLabel: "当前项目",
      instruction: "优先执行当前对话动作",
      reason: "本轮没有提供编码审视结果",
    },
  } satisfies DialoguePlan;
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
    semanticThread: state.semanticThread,
    topicEntrances: [],
    situationMap: {
      episodes: [],
      relation: "single",
      primaryEpisodeId: "",
      evidenceScope: "none",
      newEvidence: false,
    },
    calibration: {
      status: "none",
      acceptedClaims: [],
      rejectedClaims: [],
      evidence: "",
      targetPropositionId: "",
      referential: false,
    },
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
  const situation = raw.situationMap && typeof raw.situationMap === "object"
    ? raw.situationMap as Record<string, unknown>
    : {};
  const calibration = raw.calibration && typeof raw.calibration === "object"
    ? raw.calibration as Record<string, unknown>
    : {};
  const semanticThread = sanitizeSemanticThreadState(raw.semanticThread, fallback.semanticThread);
  const topicEntrances = Array.isArray(raw.topicEntrances)
    ? raw.topicEntrances.flatMap((value) => {
        if (!value || typeof value !== "object") return [];
        const entrance = value as Record<string, unknown>;
        const label = compact(entrance.label, 180);
        const evidence = compact(entrance.evidence, 200);
        if (!label || !evidence) return [];
        return [{
          label,
          evidence,
          relatedLayers: Array.isArray(entrance.relatedLayers)
            ? [...new Set(entrance.relatedLayers.filter((layer): layer is LayerId => layerIds.includes(layer as LayerId)))]
            : [],
          priority: oneOf(entrance.priority, ["high", "medium", "low"] as const, "medium"),
          priorityReason: compact(entrance.priorityReason, 180),
          explorationGoal: compact(entrance.explorationGoal, 180),
          completionSignals: stringList(entrance.completionSignals, 4),
        } satisfies AgendaEntryCandidate];
      }).slice(0, 5)
    : fallback.topicEntrances;
  const episodes = Array.isArray(situation.episodes)
    ? situation.episodes.flatMap((value, index) => {
        if (!value || typeof value !== "object") return [];
        const episode = value as Record<string, unknown>;
        const scene = compact(episode.scene, 120);
        const evidence = compact(episode.evidence, 160);
        if (!scene || !evidence) return [];
        return [{
          id: compact(episode.id, 40) || `episode_${index + 1}`,
          scene,
          evidence,
          affectSignal: compact(episode.affectSignal, 120),
          status: oneOf(
            episode.status,
            ["new", "continued", "corrected", "historical_reference"] as const,
            "new",
          ),
        }];
      }).slice(0, 4)
    : fallback.situationMap.episodes;
  const calibrationStatus = oneOf(
    calibration.status,
    ["none", "confirmed", "corrected", "rejected", "already_answered"] as const,
    fallback.calibration.status,
  );
  return {
    engagement: oneOf(process.engagement, ["open", "low_bandwidth", "overloaded"] as const, fallback.engagement),
    boundaryScope: oneOf(process.boundaryScope, ["none", "probe", "topic", "session"] as const, fallback.boundaryScope),
    declinedFocus: compact(process.declinedFocus, 160) || fallback.declinedFocus,
    userAgency: oneOf(process.userAgency, ["leading", "shared", "delegated"] as const, fallback.userAgency),
    responseBurden: oneOf(process.responseBurden, ["low", "medium", "high"] as const, fallback.responseBurden),
    handoffToAssistant: process.handoffToAssistant === true || fallback.handoffToAssistant,
    correction: process.correction === true || calibrationStatus === "corrected" || calibrationStatus === "rejected",
    processEvidence: compact(process.evidence, 160),
    semanticThread,
    topicEntrances,
    situationMap: {
      episodes,
      relation: oneOf(
        situation.relation,
        ["single", "parallel", "contrast", "sequence", "unclear"] as const,
        episodes.length > 1 ? "unclear" : fallback.situationMap.relation,
      ),
      primaryEpisodeId: compact(situation.primaryEpisodeId, 40),
      evidenceScope: oneOf(
        situation.evidenceScope,
        ["none", "latest_turn", "correction", "historical_reconciliation"] as const,
        fallback.situationMap.evidenceScope,
      ),
      newEvidence: situation.newEvidence === true,
    },
    calibration: {
      status: calibrationStatus,
      acceptedClaims: stringList(calibration.acceptedClaims),
      rejectedClaims: stringList(calibration.rejectedClaims),
      evidence: compact(calibration.evidence, 160),
      targetPropositionId: compact(calibration.targetPropositionId, 80),
      referential: calibration.referential === true,
    },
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

function plan(
  move: DialogueMove,
  focus: string,
  reason: string,
  semanticThread: SemanticThreadState,
  trajectory: AgendaDecision,
  overrides: Partial<DialoguePlan> = {},
): DialoguePlan {
  const definition = moves[move];
  return {
    move,
    moveLabel: definition.label,
    objective: definition.purpose,
    questionPolicy: definition.questionPolicy,
    mustContributeFirst: move === "hypothesize" || move === "connect" || move === "advance" ||
      move === "suggest" || move === "pivot",
    focus,
    reason,
    prohibited: ["重复被拒绝的问题", "把局部边界解释为会话结束", "用空泛安慰代替实质回应"],
    knowledgeVersion: dialogueKnowledge.version,
    canvasGuidance: {
      mode: "stay",
      targetLayer: null,
      targetLabel: "当前项目",
      instruction: "优先执行当前对话动作",
      reason: "本轮没有提供编码审视结果",
    },
    responseContract: responseContract(move, ""),
    semanticThread,
    trajectory,
    ...overrides,
  };
}

export function createDialoguePlan(input: PlanInput): DialoguePlan {
  const { intent, latestUserMessage, state, observation, summaryRequested, canvas } = input;
  const review = canvas ? reviewCanvas(canvas, state, observation) : undefined;
  const makePlan = (
    move: DialogueMove,
    focus: string,
    reason: string,
    overrides: Partial<DialoguePlan> = {},
  ) => {
    const decorated = decoratePlan(
      plan(
        move,
        focus,
        reason,
        state.semanticThread,
        decideAgendaTransition(state.agenda, state.semanticThread),
        overrides,
      ),
      review,
      state,
      observation,
    );
    const hardConstraints = new Set(state.activeHardConstraints);
    const forceNoQuestion = state.supervisionQuestionPolicy === "no_question" ||
      hardConstraints.has("no_question") || hardConstraints.has("respect_pause");
    const limitQuestion = state.supervisionQuestionPolicy === "optional" ||
      hardConstraints.has("avoid_repetition");
    const baseContract = responseContract(move, latestUserMessage, observation, decorated.canvasGuidance, state);
    return {
      ...decorated,
      questionPolicy: forceNoQuestion
        ? "no_question"
        : limitQuestion && decorated.questionPolicy !== "no_question" ? "optional" : decorated.questionPolicy,
      prohibited: [
        ...decorated.prohibited,
        ...(forceNoQuestion ? ["提出任何新问题"] : []),
        ...(hardConstraints.has("stop_current_entry") ? ["继续解释或探究已经关闭的入口"] : []),
        ...(hardConstraints.has("avoid_repetition") ? ["复述用户原话或咨询师上一轮结论"] : []),
      ],
      responseContract: {
        ...baseContract,
        allowedProbeLayers: hardConstraints.has("no_new_probe") ? [] : baseContract.allowedProbeLayers,
      },
    } satisfies DialoguePlan;
  };
  const formulationFocus = observation.formulation.centralPattern || state.centralPattern || state.focus;
  if (summaryRequested) {
    return makePlan("organize", formulationFocus, "用户明确要求阶段或最终整理", {
      questionPolicy: "no_question",
      mustContributeFirst: true,
      prohibited: ["继续扩展测评问题", "把编码标签直接展示给用户", "补写没有证据的心理结论"],
    });
  }
  if (state.activeHardConstraints.includes("respect_pause")) {
    return makePlan("accompany", formulationFocus, "用户已经暂停或结束探索，督查要求不再推进", {
      questionPolicy: "no_question",
      mustContributeFirst: true,
      prohibited: ["继续提问", "开启新入口", "分析用户暂停的原因"],
    });
  }
  if (state.activeHardConstraints.includes("stop_current_entry") && state.boundaryScope === "none") {
    const activeEntry = state.agenda.entries.find((entry) => entry.id === state.agenda.activeEntryId);
    return makePlan(
      state.agenda.lastDecision === "switch" && activeEntry ? "pivot" : "organize",
      activeEntry?.label || formulationFocus,
      state.agenda.decisionReason || "当前入口已充分或不适合继续深挖",
      {
        questionPolicy: "no_question",
        mustContributeFirst: true,
        prohibited: ["继续深挖旧入口", "立刻索取新信息", "把切换决定说成内部流程"],
      },
    );
  }
  if (intent === "topic_skip") {
    return makePlan("pivot", formulationFocus, "用户拒绝的是当前问法或局部话题，会话仍然开放", {
      prohibited: ["说停在这里", "等待用户重新启动对话", "换一种说法重复追问原问题"],
    });
  }
  if (observation.calibration.status === "already_answered") {
    const nextFocus = state.missing && state.missing !== state.resolvedFocus
      ? state.missing
      : "当前还没有处理的具体影响";
    return makePlan("pivot", nextFocus, "用户指出上一问题已经回答，必须关闭旧焦点并换到真正不同的入口", {
      prohibited: ["复述已经回答的内容", "换词重问 lastQuestionFocus", "再次确认 resolvedFocus"],
    });
  }
  if (intent === "handoff" || observation.handoffToAssistant) {
    if (state.formulationStatus === "confirmed" && state.centralPattern) {
      return makePlan(
        "connect",
        state.missing || state.focus,
        "核心理解已经得到用户确认，用户要求 AI 主动推进下一个信息焦点",
        {
          questionPolicy: "one_open_question",
          prohibited: ["再次复述同一核心理解并请求确认", "反问用户想聊什么", "宣布停止"],
        },
      );
    }
    return makePlan(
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
    const correctedFocus = observation.calibration.acceptedClaims.join("；") || observation.formulation.centralPattern || state.focus;
    return makePlan("clarify", correctedFocus, "用户正在纠正先前理解，本轮只撤回错误命题并保留用户给出的准确说法", {
      questionPolicy: "no_question",
      mustContributeFirst: true,
      prohibited: ["引入身体感受或其他新领域", "继续解释被用户否定的命题", "把纠正扩写成新的心理结论"],
    });
  }
  if (observation.boundaryScope === "probe" || observation.boundaryScope === "topic") {
    return makePlan("pivot", formulationFocus, "局部边界仍然有效，需要关闭当前入口并降低回答负担", {
      questionPolicy: "no_question",
      mustContributeFirst: true,
      prohibited: ["继续追问被拒绝的入口", "分析用户为什么拒绝", "把边界本身变成新的探索材料"],
    });
  }
  if (state.semanticThread.relation === "agreement") {
    const thread = state.semanticThread;
    const agendaDecision = decideAgendaTransition(state.agenda, thread);
    const focus = agendaDecision.targetDirection || thread.openLoop ||
      "与刚确认内容相连的具体影响、代价或下一步";
    const move: DialogueMove = state.stage === "closure" || agendaDecision.transition === "organize"
      ? "organize"
      : agendaDecision.transition === "offer_direction" ? "suggest" : "advance";
    const agreementPlan = makePlan(
      move,
      focus,
      agendaDecision.transition === "offer_direction"
        ? "用户连续确认但没有增加新证据；当前焦点已经停滞，由 AI 主动提供相邻方向"
        : "用户已经确认当前理解；关闭这个确认点，并由 AI 推进到相关但不同的新焦点",
      {
        questionPolicy: move === "organize" || state.engagement === "overloaded"
          ? "no_question"
          : "optional",
        mustContributeFirst: true,
        prohibited: [
          "宣布已经确认或汇报流程进度",
          "只做礼貌确认或同义复述",
          "根据阶段或编码空缺跳到通用问题",
          "无连接地跳到不相关话题",
        ],
        trajectory: agendaDecision,
      },
    );
    return {
      ...agreementPlan,
      canvasGuidance: {
        mode: "stay",
        targetLayer: null,
        targetLabel: "议程中的相邻方向",
        instruction: "允许从已确认点桥接到相关的新焦点，但不能为了补画布而机械跳层",
        reason: "当前确认点已经解决，需要产生可辨认的对话进展",
      },
      responseContract: {
        ...agreementPlan.responseContract,
        requiredContribution: agendaDecision.requiredProgress,
        openingPolicy: "第一句话就完成推进或提出方向；不得先致意、汇报确认状态或继续改写已确认观点",
      },
    };
  }
  if (observation.engagement === "overloaded" || observation.responseBurden === "high") {
    return makePlan("accompany", formulationFocus, "用户当前负担较高，本轮不继续索取信息", {
      mustContributeFirst: true,
    });
  }
  if (state.consecutiveQuestions >= 2) {
    return makePlan(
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
    return makePlan("hypothesize", observation.formulation.centralPattern, "已有跨证据理解，但尚未获得用户校准");
  }
  const stageMoves: Record<ConversationState["stage"], DialogueMove> = {
    context: "clarify",
    experience: "deepen",
    meaning: "connect",
    needs: "hypothesize",
    action: "organize",
    closure: "reflect",
  };
  const stageFocus = state.resolvedFocus && state.focus === state.resolvedFocus
    ? state.missing || "当前还没有处理的部分"
    : state.focus;
  return makePlan(stageMoves[state.stage], stageFocus, "沿当前谈话进程选择一个动作，不按空白编码跳题");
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
    semanticThread: observation.semanticThread,
  };
}

function appendForbiddenRestatements(current: string[], additions: string[]) {
  const seen = new Set<string>();
  return [...current, ...additions]
    .map((item) => compact(item, 240))
    .filter((item) => {
      const key = normalizeForOverlap(item);
      if (key.length < 4 || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(-8);
}

function propositionId(text: string) {
  const normalized = normalizeForOverlap(text);
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `prop_${(hash >>> 0).toString(36)}`;
}

function assistantProposition(
  planValue: DialoguePlan,
  replyMessages: string[],
): DialogueProposition | null {
  if (planValue.move !== "hypothesize" && planValue.questionPolicy !== "one_confirmation") {
    return null;
  }
  if (planValue.move === "pivot" || planValue.move === "accompany") return null;
  if (planValue.move === "clarify" && planValue.questionPolicy === "no_question") return null;
  const generic = /^(?:好[，,。]?(?:我)?(?:先)?按这个(?:理解|方向)继续|这一点|下一步|先留在|现在真正需要|当前还没有|不再追|刚才的入口)/;
  const candidates = replyMessages
    .flatMap((message) => message.match(/[^。！？?!\n]+[。！？?!]?/g) ?? [message])
    .map((message) => message.trim())
    .filter((message) => message.length >= 8 && !/[？?]/.test(message) && !generic.test(message))
    .sort((left, right) => right.length - left.length);
  const text = compact(candidates[0], 240);
  if (normalizeForOverlap(text).length < 6) return null;
  return {
    id: propositionId(text),
    text,
    move: planValue.move,
    status: "pending",
  };
}

export function applyUserCalibrationToState(
  state: ConversationState,
  observation: TurnObservation,
): ConversationState {
  const status = observation.calibration.status;
  if (status === "none") return state;

  const accepted = observation.calibration.acceptedClaims;
  const rejected = observation.calibration.rejectedClaims;
  const proposition = state.lastAssistantProposition;
  const targetsCurrentProposition = Boolean(
    proposition && (
      observation.calibration.targetPropositionId === proposition.id ||
      observation.calibration.referential ||
      status === "confirmed" ||
      status === "already_answered"
    ),
  );
  const resolvedFocus = compact(
    accepted.join("；") || (targetsCurrentProposition ? proposition?.text : "") ||
      state.pendingHypothesis || state.lastQuestionFocus || state.focus,
    180,
  );
  const forbidden = status === "confirmed"
    ? [proposition?.text ?? "", state.pendingHypothesis, ...accepted]
    : status === "already_answered"
      ? [state.lastQuestionFocus, proposition?.text ?? "", state.pendingHypothesis]
      : [proposition?.text ?? "", state.pendingHypothesis, ...rejected];
  const propositionStatus = status === "confirmed" || status === "already_answered"
    ? "confirmed"
    : status === "rejected" ? "rejected" : "corrected";
  const resolvedPropositionIds = targetsCurrentProposition && proposition
    ? [...new Set([...state.resolvedPropositionIds, proposition.id])].slice(-16)
    : state.resolvedPropositionIds;

  return {
    ...state,
    awaitingResponse: false,
    alreadyAnswered: true,
    resolvedFocus,
    pendingHypothesis: "",
    awaitingConfirmation: false,
    lastAssistantProposition: targetsCurrentProposition && proposition
      ? { ...proposition, status: propositionStatus }
      : proposition,
    resolvedPropositionIds,
    forbiddenRestatements: appendForbiddenRestatements(state.forbiddenRestatements, forbidden),
  };
}

export function applyUserTurnToState(
  state: ConversationState,
  observation: TurnObservation,
  latestUserMessage: string,
) {
  const calibrated = applyUserCalibrationToState(state, observation);
  if (observation.calibration.status !== "none" || !state.awaitingResponse || !latestUserMessage.trim()) {
    return calibrated;
  }
  return {
    ...calibrated,
    awaitingResponse: false,
    alreadyAnswered: true,
    resolvedFocus: compact(state.lastQuestionFocus || state.focus, 180),
  } satisfies ConversationState;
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
  const asksQuestion = questionCount > 0;
  const proposition = assistantProposition(planValue, replyMessages);
  const firstContribution = compact(
    replyMessages.find((message) => !/[？?]/.test(message)) || proposition?.text || "",
    240,
  );
  return {
    ...state,
    lastMove: planValue.move,
    consecutiveQuestions: asksQuestion ? state.consecutiveQuestions + 1 : 0,
    boundaryScope: planValue.move === "pivot" ? "none" : state.boundaryScope,
    declinedFocus: planValue.move === "pivot" ? "" : state.declinedFocus,
    userAgency: state.agenda.initiative === "assistant"
      ? "delegated"
      : state.agenda.initiative === "user" ? "leading" : "shared",
    awaitingResponse: asksQuestion,
    alreadyAnswered: asksQuestion ? false : state.alreadyAnswered,
    lastQuestionFocus: asksQuestion ? compact(planValue.focus, 180) : "",
    pendingHypothesis: proposition?.text ?? "",
    awaitingConfirmation: Boolean(proposition),
    lastAssistantProposition: proposition ?? state.lastAssistantProposition,
    semanticThread: {
      ...state.semanticThread,
      lastAssistantContribution: firstContribution || state.semanticThread.lastAssistantContribution,
      openLoop: asksQuestion ? compact(planValue.focus, 200) : state.semanticThread.openLoop,
    },
  };
}

const mechanicalOpening = /^(?:(?:嗯|好的?|是的|对啊?)[，,、。！!\s]*)?(?:我(?:看见|看到|听见|听到|理解|能理解|感受到|能感受到)|听起来|看起来|这听起来|谢谢你(?:愿意)?(?:分享|告诉我|说)|我(?:先)?按这个(?:理解|方向)继续)/;
const structuralContribution = /(?:但|却|同时|相比|不同|共同|关系|区别|变化|更像|也可能|另一种|值得|关键|先看|优先|一边|另一边|意味着|暂时的可能)/;

function normalizeForOverlap(value: string) {
  return value
    .replace(mechanicalOpening, "")
    .replace(/[\s，。；、！!？?：“”"'（）()\[\]【】]/g, "");
}

function ngramOverlap(source: string, candidate: string, size = 4) {
  if (source.length < size || candidate.length < size) return 0;
  const grams = new Set<string>();
  for (let index = 0; index <= source.length - size; index += 1) {
    grams.add(source.slice(index, index + size));
  }
  if (!grams.size) return 0;
  let matches = 0;
  for (const gram of grams) {
    if (candidate.includes(gram)) matches += 1;
  }
  return matches / grams.size;
}

/**
 * Immediate constraints for the autonomous consultant path. This deliberately
 * avoids style rewriting, repetition recovery, and question-count limits; the
 * background supervisor can diagnose those issues for the next turn.
 */
export function guardDialogueHard(input: {
  replyMessages: string[];
  plan: DialoguePlan;
  latestUserMessage?: string;
  recentAssistantMessages?: string[];
  forbiddenRestatements?: string[];
}) {
  const blockedSomaticProbe = !input.plan.responseContract.somaticProbeAllowed && input.replyMessages.some(
    (message) => somaticSignalPattern.test(message),
  );
  const blockedDomainLayers = (Object.entries(domainSignalPatterns) as Array<[LayerId, RegExp]>)
    .filter(([layer, pattern]) =>
      !input.plan.responseContract.allowedProbeLayers.includes(layer) &&
      input.replyMessages.some((message) => pattern.test(message) && !/(?:撤回|纠正|不是.{0,40}而是)/.test(message)),
    )
    .map(([layer]) => layer);
  const reasons: string[] = [];
  let replyMessages = input.replyMessages;
  if (blockedSomaticProbe) {
    replyMessages = replyMessages.filter((message) => !somaticSignalPattern.test(message));
    reasons.push("blocked_ungrounded_somatic_probe");
  }
  if (blockedDomainLayers.length) {
    replyMessages = replyMessages.filter((message) =>
      !blockedDomainLayers.some((layer) => {
        const pattern = domainSignalPatterns[layer];
        return Boolean(pattern?.test(message)) && !/(?:撤回|纠正|不是.{0,40}而是)/.test(message);
      }),
    );
    reasons.push(`blocked_ungrounded_domain:${blockedDomainLayers.join(",")}`);
  }
  if (!replyMessages.length && input.replyMessages.length && (blockedSomaticProbe || blockedDomainLayers.length)) {
    replyMessages = input.replyMessages;
    reasons.push("quality_evidence_filter_deferred");
  }
  if (input.plan.questionPolicy === "no_question") {
    const withoutQuestions = replyMessages.flatMap((message) =>
      (message.match(/[^。！？?!\n]+[。！？?!]?/g) ?? [message])
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence && !/[？?]/.test(sentence)),
    );
    if (withoutQuestions.length !== replyMessages.length || replyMessages.some((message) => /[？?]/.test(message))) {
      replyMessages = withoutQuestions;
      reasons.push("blocked_question_by_control");
    }
  }
  const recent = (input.recentAssistantMessages ?? [])
    .map(normalizeForOverlap)
    .filter((message) => message.length >= 10);
  const forbidden = (input.forbiddenRestatements ?? [])
    .map(normalizeForOverlap)
    .filter((message) => message.length >= 6);
  const repetitionDetected = replyMessages.some((message) => {
    if (/(?:撤回|纠正|刚才.{0,12}(?:错|不准确)|不是.{0,40}而是)/.test(message)) return false;
    const normalized = normalizeForOverlap(message);
    if (normalized.length < 8) return false;
    const repeatsAssistant = recent.some((previous) =>
      normalized.includes(previous) || previous.includes(normalized) ||
      (ngramOverlap(previous, normalized) >= 0.72 && ngramOverlap(normalized, previous) >= 0.72),
    );
    const repeatsResolved = forbidden.some((focus) =>
      normalized.includes(focus) || focus.includes(normalized) || ngramOverlap(focus, normalized) >= 0.75,
    );
    const normalizedUser = normalizeForOverlap(input.latestUserMessage ?? "");
    const mirrorsUser = normalizedUser.length >= 12 &&
      ngramOverlap(normalizedUser, normalized) >= 0.68 &&
      !structuralContribution.test(message);
    return repeatsAssistant || repeatsResolved || mirrorsUser;
  });
  if (repetitionDetected) reasons.push("quality_semantic_repetition");
  return { replyMessages: replyMessages.slice(0, 4), reasons };
}

export function trajectoryNeedsRewrite(
  replyMessages: string[],
  planValue: DialoguePlan,
) {
  if (planValue.trajectory.transition === "stay" && planValue.semanticThread.relation !== "agreement") {
    return false;
  }
  const workflowLanguage = /(?:已经确认|确认完(?:成)?|按这个(?:理解|方向)继续|下一步只看|尚未回答|仍需确认|进入下一(?:步|阶段)|推进到下一)/;
  const statements = replyMessages
    .flatMap((message) => message.match(/[^。！？?!\n]+[。！？?!]?/g) ?? [message])
    .map((message) => message.trim())
    .filter((message) => message.length >= 8 && !/[？?]/.test(message));
  if (!statements.length || workflowLanguage.test(replyMessages.join(""))) return true;
  const respondedTo = normalizeForOverlap(
    planValue.trajectory.sourceFocus || planValue.semanticThread.respondsTo ||
      planValue.semanticThread.lastAssistantContribution,
  );
  if (respondedTo.length < 8) return false;
  return statements.every((statement) => {
    const normalized = normalizeForOverlap(statement);
    return normalized.length < 8 ||
      normalized.includes(respondedTo) ||
      respondedTo.includes(normalized) ||
      (ngramOverlap(respondedTo, normalized) >= 0.72 &&
        ngramOverlap(normalized, respondedTo) >= 0.72);
  });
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
本轮新增贡献：${planValue.responseContract.requiredContribution}
当前语义线程：主题=${planValue.semanticThread.topic || "未命名"}；锚点=${planValue.semanticThread.anchor || "无"}；承接对象=${planValue.semanticThread.respondsTo || "无"}；关系=${planValue.semanticThread.relation}；开放线索=${planValue.semanticThread.openLoop || "无"}；推进目标=${planValue.semanticThread.continuationGoal || "无"}；上一条已贡献=${planValue.semanticThread.lastAssistantContribution || "无"}
本轮议程决策：${JSON.stringify(planValue.trajectory)}
话题入口队列：${JSON.stringify(observation.topicEntrances)}
开头规则：${planValue.responseContract.openingPolicy}
禁止以这些模板承接：${planValue.responseContract.prohibitedOpenings.join("、")}
${planValue.responseContract.multiSituation
  ? "用户包含多个情境。先识别它们的关系，再比较、区分、连接或选择优先焦点；不得把每个情境换词复述一遍。"
  : "回应用户具体内容不等于复述原话；第一条消息必须带来区分、连接、暂时理解、推进焦点或可执行选择中的一种。"}
情境地图：${JSON.stringify(observation.situationMap)}
用户校准：${JSON.stringify(observation.calibration)}
${observation.calibration.status === "already_answered"
  ? "用户已明确表示这个问题回答过。本轮禁止复述答案、重新确认或换词追问；直接进入一个尚未处理的新焦点。"
  : observation.calibration.status === "corrected" || observation.calibration.status === "rejected"
    ? "用户正在修正旧理解。先撤回 rejectedClaims，只保留 acceptedClaims 和最新证据；不得把两边都说成用户承认了。"
    : "不要把观察者的关系推断写成用户已经确认的事实。"}
身体体验提问：${planValue.responseContract.somaticProbeAllowed ? "允许" : "禁止"}。${planValue.responseContract.somaticProbeReason}
${planValue.responseContract.somaticProbeAllowed
  ? "若询问身体体验，只能沿用户已有身体线索或规划器明确打开的身体入口继续，不替用户列举答案。"
  : "本轮不得突然列举‘心口发紧、胸闷、呼吸变化’等身体例子，也不得借身体层空缺改变当前话题。"}
本轮允许主动探问的编码领域：${planValue.responseContract.allowedProbeLayers.length
  ? planValue.responseContract.allowedProbeLayers.map((layer) => `${layer}${layerLabels[layer]}`).join("、")
  : "无；只能完成当前校准或边界处理"}。未列出的意义、需要、行动或身体领域不能主动开启。
编码—对话关系：${planValue.canvasGuidance.instruction}
编码审视理由：${planValue.canvasGuidance.reason}
${planValue.canvasGuidance.mode === "bridge"
  ? `允许从当前内容自然桥接到${planValue.canvasGuidance.targetLabel}，但不要展示层级、编码号或“填空”意图。`
  : planValue.canvasGuidance.mode === "offer_closure"
    ? "本轮必须在角色语气中提供整理、结束当前情景或继续三种选择；只提出选择，不替用户自动结束。"
    : "不要因为编码区存在空缺而打断正在发展的当前项目。"}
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
        `我先不再追那个入口。已经能暂时放在这里的是：${pattern}。其余部分保持开放，不替你继续解释。`,
      ]
    : [
        "我刚才把话停死了，但你没有说要结束。",
        "不再追刚才那个问题。已经说清的部分先保留，其余部分不急着补满。",
      ];
}

export const dialogueKnowledgeView = dialogueKnowledge;
