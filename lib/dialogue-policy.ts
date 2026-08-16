import dialogueKnowledge from "@/app/dialogue-knowledge.json";
import {
  layerIds,
  layerLabels,
  type ConversationState,
  type DialogueProposition,
  type DialogueMove,
  type EmotionCanvas,
  type LayerId,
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

export type CanvasLayerStatus = "empty" | "tentative" | "supported" | "declined";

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
  adequateCoverage: boolean;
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
    allowedProbeLayers.add(stageTargetLayer[state.stage]);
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
      canvas[layer].length === 0 && declined.includes(layerLabels[layer])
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
  const covered = layerIds.filter((layer) =>
    layerStatus[layer] === "supported" || layerStatus[layer] === "tentative" ||
    state.assessedLayers.includes(layer) || state.declinedFocus.includes(layerLabels[layer]),
  ).length;
  const coreCovered = ["3", "4", "5"].filter((layer) =>
    layerStatus[layer as LayerId] !== "empty" || state.assessedLayers.includes(layer as LayerId),
  ).length;
  const adequateCoverage = covered >= 4 && coreCovered >= 2;
  const stableWindow = trailingZeroCount(state.updateHistory);
  const closureEligible = state.converged &&
    state.closureReadiness === "ready" &&
    adequateCoverage &&
    state.unresolvedLayers.length === 0 &&
    stableWindow >= 2;

  return {
    layerStatus,
    relevantGaps,
    currentThreadStatus,
    stableWindow,
    adequateCoverage,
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
      instruction: "当前编码覆盖和近期对话都已稳定，本轮自然提供整理、结束当前情景或继续三种选择，不要替用户自动结束",
      reason: "六层相关信息已有足够覆盖，核心理解稳定且没有未决层",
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
    canvasGuidance: {
      mode: "stay",
      targetLayer: null,
      targetLabel: "当前项目",
      instruction: "优先执行当前对话动作",
      reason: "本轮没有提供编码审视结果",
    },
    responseContract: responseContract(move, ""),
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
    const decorated = decoratePlan(plan(move, focus, reason, overrides), review, state, observation);
    return {
      ...decorated,
      responseContract: responseContract(move, latestUserMessage, observation, decorated.canvasGuidance, state),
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
    return makePlan("pivot", formulationFocus, "局部边界仍然有效，需要更换入口并降低回答负担");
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
  if (planValue.move === "pivot" || planValue.move === "accompany") return null;
  if (planValue.move === "clarify" && planValue.questionPolicy === "no_question") return null;
  const generic = /^(?:这一点|下一步|先留在|现在真正需要|当前还没有|不再追|刚才的入口)/;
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
  return {
    ...state,
    lastMove: planValue.move,
    consecutiveQuestions: asksQuestion ? state.consecutiveQuestions + 1 : 0,
    boundaryScope: planValue.move === "pivot" ? "none" : state.boundaryScope,
    declinedFocus: planValue.move === "pivot" ? "" : state.declinedFocus,
    userAgency: "shared",
    awaitingResponse: asksQuestion,
    alreadyAnswered: asksQuestion ? false : state.alreadyAnswered,
    lastQuestionFocus: asksQuestion ? compact(planValue.focus, 180) : "",
    pendingHypothesis: proposition?.text ?? "",
    awaitingConfirmation: Boolean(proposition),
    lastAssistantProposition: proposition ?? state.lastAssistantProposition,
  };
}

const mechanicalOpening = /^(?:嗯[，,、\s]*|好的?[，,、\s]*|明白(?:了)?[，,、\s]*)?(?:我(?:看见|看到|听见|听到|理解|能理解|感受到|能感受到)|听起来|看起来|这听起来|谢谢你(?:愿意)?(?:分享|告诉我|说))/;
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

function removeMechanicalOpening(message: string) {
  const trimmed = message.trim();
  if (!mechanicalOpening.test(trimmed)) return trimmed;
  const sentences = (trimmed.match(/[^。！？?!\n]+[。！？?!]?/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  if (sentences.length > 1) return sentences.slice(1).join("");
  const separator = trimmed.search(/[，,：:；;]/);
  if (separator >= 0) {
    const remainder = trimmed.slice(separator + 1).trim();
    if (structuralContribution.test(remainder)) return remainder;
  }
  return "";
}

function dialogueContributionRecovery(planValue: DialoguePlan) {
  const focus = compact(planValue.focus || "当前这件事", 120).replace(/[。！？?!]+$/g, "");
  const mayAsk = planValue.questionPolicy !== "no_question";
  if (planValue.responseContract.multiSituation) {
    return mayAsk
      ? [
          "这几个情境先分开看，不急着把它们归成同一种感受。",
          "它们更像共享一个压力来源，还是各自牵动了不同的东西？",
        ]
      : [
          "这几个情境先分开看，不急着把它们归成同一种感受。",
          "它们可能共享一条线，也可能各自牵动不同的东西，先保留这个区别。",
        ];
  }
  if (planValue.move === "hypothesize") {
    return mayAsk
      ? [`一个暂时的可能是：${focus}。`, "这只是待校准的理解，贴近吗？"]
      : [`一个暂时的可能是：${focus}。`, "这仍然只是待校准的理解。"]; 
  }
  if (planValue.move === "connect") {
    return mayAsk
      ? [`把${focus}和前面的线索放在一起，关系还没有完全确定。`, "它们更像同一条线，还是两件不同的事？"]
      : [`把${focus}和前面的线索放在一起，关系还没有完全确定。`];
  }
  if (planValue.move === "deepen") {
    return mayAsk
      ? ["先留在这一处。", "它最直接改变了你正在做的哪一步？"]
      : ["先留在这一处。", `${focus}值得再看一层，但现在不急着下结论。`];
  }
  if (planValue.move === "clarify") {
    return mayAsk
      ? ["现在真正需要分开的，是两种说法之间的差异。", `${focus}里哪一部分需要改掉？`]
      : ["现在真正需要分开的，是两种说法之间的差异。"];
  }
  if (planValue.move === "pivot") {
    return ["刚才的入口不再追。", `换到${focus}，从已经有的内容继续。`];
  }
  if (planValue.move === "accompany") {
    return ["现在不需要再补更多信息。", `${focus}先保留在这里，不急着解释。`];
  }
  if (planValue.move === "organize") {
    return [`先把已经确定的部分放在一起：${focus}。`, "没有证据的部分暂时留空。"];
  }
  return [
    `${focus}是这一轮真正值得停留的地方。`,
    ...(mayAsk ? ["这里最明显的变化是什么？"] : []),
  ];
}

export function guardDialogueReply(input: {
  replyMessages: string[];
  latestUserMessage: string;
  recentAssistantMessages: string[];
  plan: DialoguePlan;
  forbiddenRestatements?: string[];
}) {
  const hadMechanicalOpening = input.replyMessages.some((message) => mechanicalOpening.test(message.trim()));
  const recentMechanicalPattern = input.recentAssistantMessages
    .slice(-4)
    .filter((message) => mechanicalOpening.test(message.trim())).length;
  let replyMessages = input.replyMessages
    .map(removeMechanicalOpening)
    .filter(Boolean);
  const blockedSomaticProbe = !input.plan.responseContract.somaticProbeAllowed && replyMessages.some(
    (message) => somaticSignalPattern.test(message),
  );
  if (blockedSomaticProbe) {
    replyMessages = replyMessages.filter(
      (message) => !somaticSignalPattern.test(message),
    );
  }
  const blockedDomainLayers = (Object.entries(domainSignalPatterns) as Array<[LayerId, RegExp]>)
    .filter(([layer, pattern]) =>
      !input.plan.responseContract.allowedProbeLayers.includes(layer) &&
      replyMessages.some((message) => pattern.test(message) && !/(?:撤回|纠正|不是.{0,40}而是)/.test(message))
    )
    .map(([layer]) => layer);
  if (blockedDomainLayers.length) {
    replyMessages = replyMessages.filter((message) =>
      !blockedDomainLayers.some((layer) => {
        const pattern = domainSignalPatterns[layer];
        return Boolean(pattern?.test(message)) && !/(?:撤回|纠正|不是.{0,40}而是)/.test(message);
      })
    );
  }
  const recentNormalized = input.recentAssistantMessages
    .map(normalizeForOverlap)
    .filter((message) => message.length >= 10);
  const repeatsRecentAssistant = replyMessages.some((message) => {
    if (/(?:撤回|纠正|刚才.{0,12}(?:错|不准确)|不是.{0,40}而是)/.test(message)) return false;
    const normalizedMessage = normalizeForOverlap(message);
    return normalizedMessage.length >= 10 && recentNormalized.some((recent) =>
      normalizedMessage.includes(recent) ||
      recent.includes(normalizedMessage) ||
      (ngramOverlap(recent, normalizedMessage) >= 0.72 &&
        ngramOverlap(normalizedMessage, recent) >= 0.72)
    );
  });
  if (repeatsRecentAssistant) {
    replyMessages = replyMessages.filter((message) => {
      if (/(?:撤回|纠正|刚才.{0,12}(?:错|不准确)|不是.{0,40}而是)/.test(message)) return true;
      const normalizedMessage = normalizeForOverlap(message);
      if (normalizedMessage.length < 10) return true;
      return !recentNormalized.some((recent) =>
        normalizedMessage.includes(recent) ||
        recent.includes(normalizedMessage) ||
        (ngramOverlap(recent, normalizedMessage) >= 0.72 &&
          ngramOverlap(normalizedMessage, recent) >= 0.72)
      );
    });
  }
  const normalizedUser = normalizeForOverlap(input.latestUserMessage);
  let normalizedReply = normalizeForOverlap(replyMessages.join(""));
  const repeatedResolvedFocuses = (input.forbiddenRestatements ?? []).filter((focus) => {
    const normalizedFocus = normalizeForOverlap(focus);
    return normalizedFocus.length >= 6 && (
      normalizedReply.includes(normalizedFocus) ||
      ngramOverlap(normalizedFocus, normalizedReply) >= 0.75
    );
  });
  if (repeatedResolvedFocuses.length) {
    replyMessages = replyMessages.filter((message) => {
      const normalizedMessage = normalizeForOverlap(message);
      return !repeatedResolvedFocuses.some((focus) => {
        const normalizedFocus = normalizeForOverlap(focus);
        return normalizedMessage.includes(normalizedFocus) ||
          ngramOverlap(normalizedFocus, normalizedMessage) >= 0.75;
      });
    });
    normalizedReply = normalizeForOverlap(replyMessages.join(""));
  }
  const mirrorsUser = normalizedUser.length >= 12 &&
    ngramOverlap(normalizedUser, normalizedReply) >= 0.68 &&
    !structuralContribution.test(replyMessages.join("")) &&
    !/[？?]/.test(replyMessages.join(""));
  const reasons: string[] = [];
  if (hadMechanicalOpening) reasons.push("mechanical_opening");
  if (hadMechanicalOpening && recentMechanicalPattern > 0) reasons.push("repeated_style");
  if (blockedSomaticProbe) reasons.push("ungrounded_somatic_probe");
  if (blockedDomainLayers.length) reasons.push(`ungrounded_domain_transition:${blockedDomainLayers.join(",")}`);
  if (repeatsRecentAssistant) reasons.push("recent_reply_repetition");
  if (repeatedResolvedFocuses.length) reasons.push("resolved_focus_repetition");
  if (mirrorsUser) reasons.push("user_mirroring");
  if (!replyMessages.length && (repeatsRecentAssistant || repeatedResolvedFocuses.length)) {
    replyMessages = input.plan.questionPolicy === "no_question"
      ? ["这个结论已经记录，不再换一种说法重复。"]
      : ["这个结论已经记录，不再重复。", "接下来只处理一个尚未回答的具体影响：它改变了什么？"];
    reasons.push("action_recovery");
  } else if (!replyMessages.length || mirrorsUser) {
    replyMessages = dialogueContributionRecovery(input.plan);
    reasons.push("action_recovery");
  } else if (
    blockedSomaticProbe &&
    input.plan.questionPolicy !== "no_question" &&
    !replyMessages.some((message) => /[？?]/.test(message))
  ) {
    const recovery = dialogueContributionRecovery(input.plan);
    const neutralQuestion = recovery.find((message) => /[？?]/.test(message));
    if (neutralQuestion) replyMessages.push(neutralQuestion);
  }
  return {
    replyMessages: replyMessages.slice(0, 4),
    reasons: [...new Set(reasons)],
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
本轮新增贡献：${planValue.responseContract.requiredContribution}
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
        `我换成由我来组织：从已经说过的内容看，${pattern}。这只是一个暂时理解，你只需要告诉我像不像。`,
      ]
    : [
        "我刚才把话停死了，但你没有说要结束。",
        "不再追刚才那个问题。我先把已经听到的内容连起来，再提出一个可能的理解，你只需要判断像不像。",
      ];
}

export function confirmedProgressRecovery(planValue: DialoguePlan, state: ConversationState) {
  const rawFocus = compact(state.missing || planValue.focus || "刚才这件事留下的具体影响", 120)
    .replace(/[。！？?!]+$/g, "");
  const somaticFromUserEvidence = planValue.responseContract.somaticProbeAllowed &&
    planValue.responseContract.somaticProbeReason.startsWith("用户本轮");
  const focus = !somaticFromUserEvidence && somaticSignalPattern.test(rawFocus)
    ? "当前事情的直接影响"
    : rawFocus;
  if (planValue.move === "deepen") {
    return [
      "这一点按你的原意保留，不再替它补出新的结论。",
      somaticFromUserEvidence
        ? `下一步只看${focus}：你已经提到的身体变化，最先出现在哪里？`
        : "下一步只看一个具体影响：它改变了你正在做的哪一步？",
    ];
  }
  if (planValue.move === "connect") {
    return [
      "这一点已经确认，我不再重复。",
      `接下来只看${focus}：还有哪一部分没有谈到？`,
    ];
  }
  if (planValue.move === "hypothesize") {
    return [
      "这一点已经确认，不再重新解释。",
      `下一步只看${focus}里尚未回答的部分。`,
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
    experience: "换一个入口：它最直接影响了你正在做的哪一步？",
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
