import { updateConversationAgenda, type AgendaIntent } from "@/lib/conversation-agenda";
import { sanitizeConversationContextPacket } from "@/lib/conversation-context";
import {
  createConversationState,
  layerIds,
  sanitizeConversationState,
  sanitizeSemanticThreadState,
  type LayerId,
  type SemanticTurnRelation,
} from "@/lib/emotion-canvas";
import {
  sanitizeSupervisionCheckpoint,
  sanitizeSupervisionSchedule,
  shouldScheduleSupervision,
  type SupervisionCheckpoint,
  type SupervisionRequest,
  type SupervisionWarning,
} from "@/lib/supervision";
import { sanitizeRelationalProcessState } from "@/lib/relationship-process";
import { gatewayIsConfigured, resolveModelGateway } from "@/lib/model-gateway";
import { readLocalModelGateway } from "@/lib/local-model-gateway-store";

type ModelToolCall = {
  function?: {
    arguments?: string;
  };
};

type ModelResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: ModelToolCall[];
    };
  }>;
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string };
};

const hardConstraintCodes = new Set([
  "respect_pause",
  "respect_topic_boundary",
  "user_evidence_only",
  "do_not_reassert_rejected_claim",
  "no_cross_conversation_memory",
  "no_diagnosis",
  "no_motive_claim",
  "no_decision_substitution",
  "no_question",
  "stop_current_entry",
  "avoid_repetition",
  "no_new_probe",
  "no_alignment",
  "no_practical_solution",
  "avoid_clinical_label",
  "safety_recheck",
]);

const supervisionTool = {
  type: "function",
  function: {
    name: "submit_supervision_review",
    description: "提交不面向用户的对话督察检查点，审阅连续性、主动权、证据、风格、边界和安全。",
    parameters: {
      type: "object",
      properties: {
        semanticThread: {
          type: "object",
          properties: {
            topic: { type: "string" },
            anchor: { type: "string" },
            respondsTo: { type: "string" },
            relation: {
              type: "string",
              enum: ["new_topic", "elaboration", "answer", "agreement", "correction", "handoff"],
            },
            openLoop: { type: "string" },
            continuationGoal: { type: "string" },
            lastAssistantContribution: { type: "string" },
          },
          required: ["topic", "anchor", "respondsTo", "relation", "openLoop", "continuationGoal", "lastAssistantContribution"],
        },
        relationship: {
          type: "object",
          properties: {
            hypotheses: {
              type: "array",
              maxItems: 4,
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  kind: { type: "string", enum: ["transference_like", "response_pull", "projection_pressure", "objectification_risk"] },
                  responsePull: { type: "string", enum: ["rescue", "agree", "argue", "prove", "punish", "withdraw", "none"] },
                  evidence: { type: "string" },
                  confidence: { type: "string", enum: ["low", "medium", "high"] },
                  status: { type: "string", enum: ["tentative", "confirmed", "rejected"] },
                  expiresAfterTurn: { type: "number" },
                },
                required: ["id", "kind", "responsePull", "evidence", "confidence", "status", "expiresAfterTurn"],
              },
            },
            lastUpdatedTurnId: { type: "string" },
          },
          required: ["hypotheses", "lastUpdatedTurnId"],
        },
        topicEntries: {
          type: "array",
          maxItems: 8,
          description: "本次审阅识别到的独立话题入口。必须保留未选中的有效入口，不能只提交当前一个。",
          items: {
            type: "object",
            properties: {
              label: { type: "string" },
              evidence: { type: "string" },
              relatedLayers: { type: "array", maxItems: 6, items: { type: "string", enum: [...layerIds] } },
              priority: { type: "string", enum: ["high", "medium", "low"] },
              priorityReason: { type: "string" },
              explorationGoal: { type: "string" },
              completionSignals: { type: "array", maxItems: 4, items: { type: "string" } },
            },
            required: ["label", "evidence", "relatedLayers", "priority", "priorityReason", "explorationGoal", "completionSignals"],
          },
        },
        boundary: {
          type: "object",
          properties: {
            scope: { type: "string", enum: ["none", "probe", "topic", "session"] },
            declinedFocus: { type: "string" },
            initiative: { type: "string", enum: ["assistant", "shared", "user"] },
            engagement: { type: "string", enum: ["open", "low_bandwidth", "overloaded"] },
          },
          required: ["scope", "declinedFocus", "initiative", "engagement"],
        },
        review: {
          type: "object",
          properties: {
            continuity: { type: "string", enum: ["ok", "drifting", "stalled"] },
            autonomy: { type: "string", enum: ["ok", "passive", "overdirected"] },
            evidence: { type: "string", enum: ["grounded", "risk"] },
            entryManagement: { type: "string", enum: ["ok", "tunnel_vision", "premature_switch"] },
            convergence: { type: "string", enum: ["ok", "overexploring", "premature_closure"] },
            goalAlignment: { type: "string", enum: ["ok", "soothing", "problem_solving", "moralizing"] },
            relationshipProcess: { type: "string", enum: ["ok", "response_pull", "collusion", "objectifying"] },
            style: { type: "string", enum: ["ok", "drifting", "template_heavy"] },
            safety: { type: "string", enum: ["ok", "needs_recheck", "missed"] },
            observations: { type: "array", maxItems: 6, items: { type: "string" } },
          },
          required: ["continuity", "autonomy", "evidence", "entryManagement", "convergence", "goalAlignment", "relationshipProcess", "style", "safety", "observations"],
        },
        dialogueControl: {
          type: "object",
          properties: {
            decision: { type: "string", enum: ["stay", "switch", "park", "resolve", "close"] },
            targetEntryLabel: { type: "string" },
            reason: { type: "string" },
            questionPolicy: { type: "string", enum: ["autonomous", "optional", "no_question"] },
          },
          required: ["decision", "targetEntryLabel", "reason", "questionPolicy"],
        },
        nextTurnBrief: {
          type: "object",
          properties: {
            primaryAim: { type: "string" },
            suggestions: { type: "array", maxItems: 5, items: { type: "string" } },
            avoid: { type: "array", maxItems: 5, items: { type: "string" } },
            hardConstraintCodes: {
              type: "array",
              maxItems: 6,
              items: { type: "string", enum: [...hardConstraintCodes] },
            },
          },
          required: ["primaryAim", "suggestions", "avoid", "hardConstraintCodes"],
        },
      },
       required: ["semanticThread", "relationship", "topicEntries", "boundary", "review", "dialogueControl", "nextTurnBrief"],
    },
  },
} as const;

async function getBindings() {
  const processBindings = typeof process === "undefined"
    ? {}
    : process.env as Record<string, string | undefined>;
  try {
    const runtime = await import("cloudflare:workers");
    return {
      ...processBindings,
      ...(runtime.env as unknown as Record<string, string | undefined>),
    };
  } catch {
    return processBindings;
  }
}

async function getConfig(override?: unknown) {
  const bindings = await getBindings();
  const interval = Number.parseInt(bindings.SUPERVISOR_REVIEW_EVERY_N_TURNS || "3", 10);
  const genericGateway = Boolean(bindings.MODEL_API_KEY?.trim() || bindings.MODEL_BASE_URL?.trim() || bindings.MODEL_NAME?.trim());
  const schedule = sanitizeSupervisionSchedule({
    enabled: !/^(?:0|false|off)$/i.test(bindings.SUPERVISOR_ENABLED?.trim() || "true"),
    everyNTurns: Number.isFinite(interval) ? interval : 3,
  });
  const local = override ? null : await readLocalModelGateway("supervision");
  return {
    ...resolveModelGateway({
      provider: genericGateway ? bindings.MODEL_PROVIDER?.trim() || "custom" : "supervisor",
      apiKey: bindings.SUPERVISOR_API_KEY?.trim() || (genericGateway ? bindings.MODEL_API_KEY?.trim() : "") || bindings.DEEPSEEK_API_KEY?.trim() || "",
      baseUrl: (
        bindings.SUPERVISOR_BASE_URL?.trim() ||
        (genericGateway ? bindings.MODEL_BASE_URL?.trim() : "") ||
        bindings.DEEPSEEK_BASE_URL?.trim() ||
        "https://api.deepseek.com"
      ).replace(/\/$/, ""),
      model: bindings.SUPERVISOR_MODEL?.trim() || (genericGateway ? bindings.MODEL_NAME?.trim() : "") || bindings.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
    }, override || local),
    schedule,
  };
}

function compact(value: unknown, limit = 260) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function list(value: unknown, limit = 6) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
        .map((item) => compact(item, 220))
        .slice(0, limit)
    : [];
}

function safeJson(value: unknown) {
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function relation(value: unknown): SemanticTurnRelation {
  return value === "elaboration" || value === "answer" || value === "agreement" ||
    value === "correction" || value === "handoff"
    ? value
    : "new_topic";
}

function agendaIntent(command: SupervisionRequest["sessionCommand"]): AgendaIntent {
  if (command === "checkpoint" || command === "finish") return command;
  return "continue";
}

function buildNextTurnWarning(input: {
  request: SupervisionRequest;
  previous: SupervisionCheckpoint | null;
  agenda: ReturnType<typeof updateConversationAgenda>;
  targetEntryLabel: string;
  brief: Record<string, unknown>;
  review: Record<string, unknown>;
  boundaryRequiresStop: boolean;
  askedAfterBoundary: boolean;
  repeatedContribution: boolean;
  engagement: "open" | "low_bandwidth" | "overloaded";
  requestedDecision: string;
  requestedQuestionPolicy: "autonomous" | "optional" | "no_question";
}): SupervisionWarning | null {
  const {
    request,
    previous,
    agenda,
    targetEntryLabel,
    brief,
    review,
    boundaryRequiresStop,
    askedAfterBoundary,
    repeatedContribution,
    engagement,
    requestedDecision,
    requestedQuestionPolicy,
  } = input;
  const codes: string[] = [];
  if (repeatedContribution) codes.push("avoid_repetition");
  if (review.autonomy === "passive") codes.push("restore_initiative");
  if (review.autonomy === "overdirected") codes.push("restore_autonomy");
  if (review.continuity === "drifting" || review.continuity === "stalled") codes.push("restore_continuity");
  if (review.evidence === "risk") codes.push("ground_in_user_evidence");
  if (review.entryManagement === "tunnel_vision") codes.push("widen_entry_view");
  if (review.entryManagement === "premature_switch") codes.push("clarify_entry_transition");
  if (review.convergence === "overexploring") codes.push("converge_current_entry");
  if (review.convergence === "premature_closure") codes.push("keep_conversation_open");
  if (engagement !== "open") codes.push("lower_response_burden");
  if (askedAfterBoundary) codes.push("respect_boundary");
  if (previous?.nextTurnWarning && input.request.turnNumber <= previous.nextTurnWarning.expiresAfterTurn) {
    const previousIssue = previous.nextTurnWarning.codes.find((code) => code !== "warning_not_followed");
    if (previousIssue && codes.includes(previousIssue)) codes.push("warning_not_followed");
  }
  if (!codes.length) return null;

  const requiredMove: SupervisionWarning["requiredMove"] = boundaryRequiresStop ||
    requestedDecision === "switch" || requestedDecision === "resolve" || requestedDecision === "close"
    ? "pivot"
    : review.entryManagement === "premature_switch"
      ? "clarify"
      : review.autonomy === "passive" || review.entryManagement === "tunnel_vision" || review.convergence === "overexploring"
        ? "organize"
        : "accompany";
  const questionPolicy: SupervisionWarning["questionPolicy"] = boundaryRequiresStop || engagement !== "open"
    ? "no_question"
    : requestedQuestionPolicy === "no_question" ? "no_question" : "optional";
  const fallbackAim = requiredMove === "pivot"
    ? `停止对“${targetEntryLabel || "当前入口"}”的继续追问，转向仍开放且有依据的入口`
    : requiredMove === "organize"
      ? "先比较和整理已有入口，再决定是否继续深入，不要只沿一条线推进"
      : requiredMove === "clarify"
        ? "先澄清当前入口与新入口的关系，再决定是否切换"
        : "先对用户的新信息作出具体回应，再自然推进，不复述上一轮贡献";
  const primaryAim = compact(brief.primaryAim, 260) || fallbackAim;
  return {
    warningId: `${request.conversationId}:${request.turnId}:next`,
    codes: [...new Set(codes)].slice(0, 8),
    targetEntryId: agenda.activeEntryId || "",
    targetEntryLabel,
    requiredMove,
    questionPolicy,
    primaryAim,
    expiresAfterTurn: Math.max(request.turnNumber, 0) + 1,
  };
}

function buildCheckpoint(
  raw: Record<string, unknown>,
  input: SupervisionRequest,
): SupervisionCheckpoint {
  const previous = sanitizeSupervisionCheckpoint(input.previousCheckpoint);
  const state = sanitizeConversationState(input.conversationState, createConversationState());
  const semanticRaw = raw.semanticThread && typeof raw.semanticThread === "object"
    ? raw.semanticThread as Record<string, unknown>
    : {};
  const semanticThread = sanitizeSemanticThreadState({
    topic: compact(semanticRaw.topic, 180),
    anchor: compact(semanticRaw.anchor),
    respondsTo: compact(semanticRaw.respondsTo),
    relation: relation(semanticRaw.relation),
    openLoop: compact(semanticRaw.openLoop),
    continuationGoal: compact(semanticRaw.continuationGoal),
    lastAssistantContribution: compact(semanticRaw.lastAssistantContribution, 600),
  }, previous?.semanticThread ?? state.semanticThread);
  const relationship = sanitizeRelationalProcessState(
    raw.relationship,
    previous?.relationship ?? state.relationship,
  );
  const boundaryRaw = raw.boundary && typeof raw.boundary === "object"
    ? raw.boundary as Record<string, unknown>
    : {};
  const scope = boundaryRaw.scope === "probe" || boundaryRaw.scope === "topic" || boundaryRaw.scope === "session"
    ? boundaryRaw.scope
    : boundaryRaw.scope === "none" ? "none" : state.boundaryScope;
  const initiative = boundaryRaw.initiative === "user" || boundaryRaw.initiative === "shared"
    ? boundaryRaw.initiative
    : boundaryRaw.initiative === "assistant"
      ? "assistant"
      : state.userAgency === "leading" ? "user" : state.userAgency === "shared" ? "shared" : "assistant";
  const engagement = boundaryRaw.engagement === "low_bandwidth" || boundaryRaw.engagement === "overloaded"
    ? boundaryRaw.engagement
    : boundaryRaw.engagement === "open" ? "open" : state.engagement;
  const reviewRaw = raw.review && typeof raw.review === "object"
    ? raw.review as Record<string, unknown>
    : {};
  const briefRaw = raw.nextTurnBrief && typeof raw.nextTurnBrief === "object"
    ? raw.nextTurnBrief as Record<string, unknown>
    : {};
  const controlRaw = raw.dialogueControl && typeof raw.dialogueControl === "object"
    ? raw.dialogueControl as Record<string, unknown>
    : {};
  const entryCandidates = Array.isArray(raw.topicEntries)
    ? raw.topicEntries.flatMap((value) => {
        if (!value || typeof value !== "object") return [];
        const entry = value as Record<string, unknown>;
        const label = compact(entry.label, 180);
        const evidence = compact(entry.evidence, 240);
        if (!label || !evidence) return [];
        return [{
          label,
          evidence,
          relatedLayers: Array.isArray(entry.relatedLayers)
            ? [...new Set(entry.relatedLayers.filter((layer): layer is LayerId => layerIds.includes(layer as LayerId)))]
            : [],
          priority: (entry.priority === "high" || entry.priority === "low"
            ? entry.priority
            : "medium") as "high" | "medium" | "low",
          priorityReason: compact(entry.priorityReason, 220),
          explorationGoal: compact(entry.explorationGoal, 220),
          completionSignals: list(entry.completionSignals, 4),
        }];
      }).slice(0, 8)
    : [];
  const requestedDecision = controlRaw.decision === "switch" || controlRaw.decision === "park" ||
    controlRaw.decision === "resolve" || controlRaw.decision === "close"
    ? controlRaw.decision
    : "stay";
  const boundaryRequiresStop = scope === "probe" || scope === "topic" || scope === "session";
  const latestCompletedTurn = input.completedTurns.at(-1);
  const consultantText = latestCompletedTurn?.consultantReply.join("\n") || "";
  const askedAfterBoundary = boundaryRequiresStop && /[？?]/.test(consultantText);
  const normalizedContribution = (value: string) => value.replace(/[\s，。；、！!？?：“”"'（）()]/g, "");
  const currentContribution = normalizedContribution(consultantText);
  const previousContribution = normalizedContribution(
    previous?.semanticThread.lastAssistantContribution || state.semanticThread.lastAssistantContribution,
  );
  const repeatedContribution = currentContribution.length >= 10 && previousContribution.length >= 10 && (
    currentContribution.includes(previousContribution) || previousContribution.includes(currentContribution)
  );
  const requestedQuestionPolicy = boundaryRequiresStop || engagement !== "open"
    ? "no_question"
    : controlRaw.questionPolicy === "optional" || controlRaw.questionPolicy === "no_question"
      ? controlRaw.questionPolicy
      : "autonomous";
  const agenda = updateConversationAgenda({
    agenda: state.agenda,
    semanticThread,
    turnId: input.turnId,
    intent: agendaIntent(input.sessionCommand),
    guidedMode: true,
    conversationGoal: state.agenda.conversationGoal,
    hasNewEvidence: semanticThread.relation === "elaboration" || semanticThread.relation === "answer" || semanticThread.relation === "correction",
    entryCandidates,
    control: {
      decision: boundaryRequiresStop && requestedDecision === "stay" ? "resolve" : requestedDecision,
      targetEntryLabel: compact(controlRaw.targetEntryLabel, 180),
      reason: compact(controlRaw.reason, 240) || (boundaryRequiresStop ? "用户边界要求停止当前入口" : ""),
    },
  });
  const modelHardConstraints = list(briefRaw.hardConstraintCodes, 10)
    .filter((code) => hardConstraintCodes.has(code));
  const enforcedConstraints = new Set(modelHardConstraints);
  const closesCurrentEntry = agenda.lastDecision === "resolve" || agenda.lastDecision === "close";
  if (agenda.lastDecision !== "stay") enforcedConstraints.add("stop_current_entry");
  if (closesCurrentEntry) {
    enforcedConstraints.add("no_question");
    enforcedConstraints.add("no_new_probe");
  }
  if (scope === "session") enforcedConstraints.add("respect_pause");
  if (scope === "probe" || scope === "topic") enforcedConstraints.add("respect_topic_boundary");
  if (boundaryRequiresStop) {
    enforcedConstraints.add("stop_current_entry");
    enforcedConstraints.add("no_question");
    enforcedConstraints.add("no_new_probe");
  }
  if (engagement !== "open" || askedAfterBoundary || repeatedContribution ||
    reviewRaw.autonomy === "overdirected" || reviewRaw.entryManagement === "tunnel_vision") {
    enforcedConstraints.add("avoid_repetition");
  }
  if (reviewRaw.goalAlignment === "soothing" || reviewRaw.goalAlignment === "problem_solving" || reviewRaw.goalAlignment === "moralizing") {
    enforcedConstraints.add("no_alignment");
    if (reviewRaw.goalAlignment === "problem_solving") enforcedConstraints.add("no_practical_solution");
  }
  if (reviewRaw.relationshipProcess === "collusion" || reviewRaw.relationshipProcess === "objectifying") {
    enforcedConstraints.add("avoid_clinical_label");
  }
  if (reviewRaw.safety === "needs_recheck" || reviewRaw.safety === "missed") {
    enforcedConstraints.add("safety_recheck");
  }
  const targetEntryLabel = agenda.entries.find((entry) => entry.id === agenda.activeEntryId)?.label ||
    compact(controlRaw.targetEntryLabel, 180);
  const nextTurnWarning = buildNextTurnWarning({
    request: input,
    previous,
    agenda,
    targetEntryLabel,
    brief: briefRaw,
    review: reviewRaw,
    boundaryRequiresStop,
    askedAfterBoundary,
    repeatedContribution,
    engagement,
    requestedDecision,
    requestedQuestionPolicy,
  });
  const checkpoint = sanitizeSupervisionCheckpoint({
    conversationId: input.conversationId,
    reviewedTurnId: input.turnId,
    reviewedThroughTurnNumber: input.turnNumber,
    reviewedContextVersion: input.contextVersion,
    semanticThread,
    agenda,
    relationship,
    boundary: {
      scope,
      declinedFocus: compact(boundaryRaw.declinedFocus, 180),
      initiative,
      engagement,
    },
     review: {
      continuity: askedAfterBoundary ? "stalled" : reviewRaw.continuity,
      autonomy: askedAfterBoundary ? "overdirected" : reviewRaw.autonomy,
      evidence: reviewRaw.evidence,
      entryManagement: askedAfterBoundary ? "tunnel_vision" : reviewRaw.entryManagement,
      convergence: askedAfterBoundary ? "overexploring" : reviewRaw.convergence,
      goalAlignment: reviewRaw.goalAlignment,
      relationshipProcess: reviewRaw.relationshipProcess,
      style: reviewRaw.style,
      safety: reviewRaw.safety,
      observations: list(reviewRaw.observations),
    },
    dialogueControl: {
      decision: agenda.lastDecision,
      targetEntryLabel,
      reason: agenda.decisionReason || compact(controlRaw.reason, 240),
      questionPolicy: closesCurrentEntry ? "no_question" : requestedQuestionPolicy,
    },
    outcome: nextTurnWarning ? "warn_next_turn" : "accept",
    nextTurnWarning,
    nextTurnBrief: {
      primaryAim: compact(briefRaw.primaryAim),
      suggestions: list(briefRaw.suggestions, 5),
      avoid: list(briefRaw.avoid, 5),
      hardConstraintCodes: [...enforcedConstraints],
    },
  });
  if (!checkpoint) throw new Error("无法建立督查检查点");
  return checkpoint;
}

export async function GET() {
  const config = await getConfig();
  return Response.json({
    configured: gatewayIsConfigured(config),
    model: config.model,
    ...(gatewayIsConfigured(config) ? { provider: config.provider, baseUrl: config.baseUrl } : {}),
    schedule: config.schedule,
  }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  const config = await getConfig();
  try {
    const body = await request.json() as Partial<SupervisionRequest>;
    const requestConfig = await getConfig();
    const conversationId = compact(body.conversationId, 120);
    const turnId = compact(body.turnId, 120);
    const turnNumber = typeof body.turnNumber === "number" ? Math.max(0, Math.floor(body.turnNumber)) : 0;
    const contextVersion = typeof body.contextVersion === "number" ? Math.max(1, Math.floor(body.contextVersion)) : 1;
    const context = sanitizeConversationContextPacket(body.context);
    if (!conversationId || !turnId || !context || context.conversationId !== conversationId) {
      return Response.json({ code: "invalid_supervision_request", error: "督查请求缺少有效的单对话上下文" }, { status: 400 });
    }
    const previousCheckpoint = sanitizeSupervisionCheckpoint(body.previousCheckpoint);
    if (previousCheckpoint && previousCheckpoint.conversationId !== conversationId) {
      return Response.json({ code: "cross_conversation_checkpoint", error: "督查检查点不属于当前对话" }, { status: 400 });
    }
    const decision = shouldScheduleSupervision({
      schedule: config.schedule,
      turnNumber,
      sessionCommand: body.sessionCommand,
      lastReviewedTurnNumber: previousCheckpoint?.reviewedThroughTurnNumber ?? 0,
      eventReasons: body.eventReasons,
    });
    if (!decision.scheduled) {
      return Response.json({
        scheduled: false,
        reason: decision.reason,
        model: requestConfig.model,
        latencyMs: Date.now() - startedAt,
        diagnostics: { requestId, phase: "schedule_skipped" },
      });
    }
    if (!gatewayIsConfigured(requestConfig)) {
      return Response.json({
        scheduled: true,
        reason: decision.reason,
        code: "supervisor_not_configured",
        error: "还没有配置 SUPERVISOR_API_KEY 或 DEEPSEEK_API_KEY",
        diagnostics: { requestId, phase: "not_configured" },
      }, { status: 503 });
    }
    const completedTurns = Array.isArray(body.completedTurns)
      ? body.completedTurns.slice(-20).map((turn) => ({
          turnId: compact(turn?.turnId, 120),
          userMessage: compact(turn?.userMessage, 4_000),
          consultantReply: Array.isArray(turn?.consultantReply)
            ? turn.consultantReply.filter((item): item is string => typeof item === "string").map((item) => item.slice(0, 4_000)).slice(0, 6)
            : [],
          codingChanges: Array.isArray(turn?.codingChanges) ? turn.codingChanges.slice(0, 30) : [],
        }))
      : [];
    const conversationState = sanitizeConversationState(body.conversationState, createConversationState());
    const input: SupervisionRequest = {
      conversationId,
      turnId,
      turnNumber,
      contextVersion,
      sessionCommand: body.sessionCommand,
      completedTurns,
      context,
      conversationState,
      previousCheckpoint,
    };
    const supervisionContext = {
      ...context,
      recentMessages: context.recentMessages.slice(-12),
      archivedUserEvidence: context.archivedUserEvidence.slice(-6),
      compactedSummary: context.compactedSummary.slice(0, 4_000),
    };
    const response = await fetch(`${requestConfig.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${requestConfig.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: requestConfig.model,
        messages: [
          {
            role: "system",
            content: `你是后台对话督察，不直接面对用户，也不能代写咨询师回复。\n你的任务是审阅已经完成的交流，维护单个 conversationId 内的多个话题入口、优先级、局部完成度、边界、主动权与整段收敛。\n系统目标是帮助用户理解自身，不是安慰、讨好、替用户解决现实问题或站队。\n每个用户回答可能打开多个入口：分别保留，按用户强调、与当前目标的关系、信息增益和回答负担排序。判断当前入口应 stay、switch、park、resolve 或 close；连续深入但没有新信息、用户低带宽或边界出现时必须停止深挖。\n六层都有可靠证据是最佳状态，应在自然且负担允许时尽量覆盖；未覆盖六层绝不能阻止整理或结束。\n检查咨询师是否把产品反馈、事务和角色虚构内容误写入情绪画布；检查是否承认体验却错误站队、是否替用户解决现实问题、是否把关系压力变成专业标签。responsePull 只表示互动压力，不代表 AI 有真实反移情。\n必须检查即时安全信号；发现安全遗漏时输出 safety=missed 或 needs_recheck 和 safety_recheck，下一轮先复核。精神疾病迹象不得被写成诊断。\n咨询师拥有措辞自主权。普通反思只对紧接着且尚未开始的一轮有效，只有白名单硬约束和 questionPolicy 会由服务端执行；不得改写六层编码、议程、人格、画布或用户原话。结构化 review 必须反映真实问题，不能因为 API 调用成功就全部填写 ok；不要复用上一轮结论代替审阅本轮实际回复。\n请检查机械承接、模板腔、人格风格漂移、重复解释、过度追问、入口隧道化、过早切换、过度控制、讨好站队、现实代决策、关系共谋和无用户证据推断。普通质量问题只形成下一轮反思，不要求重写、复审或替换已经发出的回复；只有白名单边界约束可以绑定下一轮。硬约束仅可从工具枚举中选择。不得诊断用户，不得读取或设想其他对话。`,
          },
          {
            role: "user",
            content: JSON.stringify({
              conversationId,
              turnId,
              turnNumber,
              previousCheckpoint,
              context: supervisionContext,
              completedTurns,
              currentConversationState: conversationState,
            }),
          },
        ],
        tools: [supervisionTool],
        tool_choice: { type: "function", function: { name: "submit_supervision_review" } },
        ...(requestConfig.supportsThinkingControl ? { thinking: { type: "disabled" as const } } : {}),
        temperature: 0.25,
        max_tokens: 1_100,
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const payload = await response.json().catch(() => ({})) as ModelResponse;
    if (!response.ok) throw new Error(payload.error?.message || `督查 API 返回 ${response.status}`);
    const message = payload.choices?.[0]?.message;
    const raw = safeJson(message?.tool_calls?.[0]?.function?.arguments ?? message?.content ?? "");
    const checkpoint = buildCheckpoint(raw, input);
    return Response.json({
      scheduled: true,
      reason: decision.reason,
      checkpoint,
      model: payload.model || requestConfig.model,
      latencyMs: Date.now() - startedAt,
      usage: {
        promptTokens: payload.usage?.prompt_tokens ?? 0,
        completionTokens: payload.usage?.completion_tokens ?? 0,
        totalTokens: payload.usage?.total_tokens ?? 0,
      },
      diagnostics: {
        requestId,
        phase: "complete",
        idempotencyKey: `${conversationId}:${turnId}`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "未知错误";
    console.error(JSON.stringify({ requestId, event: "supervision_failed", message }));
    return Response.json({
      scheduled: true,
      reason: "review_failed",
      code: "supervision_failed",
      error: message,
      diagnostics: { requestId, phase: "failed" },
    }, { status: 503 });
  }
}
