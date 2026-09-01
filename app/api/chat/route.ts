import {
  applyCanvasChanges,
  conversationStageIds,
  createConversationState,
  entryByCode,
  layerIds,
  layerLabels,
  layerTheoryRules,
  ontologyPrinciples,
  ontologyVersion,
  sanitizeCanvas,
  sanitizeConversationState,
  searchTheoryCodebook,
  theoryReferences,
  type CanvasChange,
  type CanvasItem,
  type CanvasItemConfidence,
  type CanvasItemRelation,
  type ConversationState,
  type EmotionCanvas,
  type LayerId,
  type TheoryCandidate,
  type UserPreferences,
} from "@/lib/emotion-canvas";
import {
  buildConversationContextPacket,
  contextPrelude,
  resolveSemanticThread,
  sanitizeConversationContextPacket,
} from "@/lib/conversation-context";
import { updateConversationAgenda } from "@/lib/conversation-agenda";
import {
  applyDialogueResponseToState,
  applyObservationToState,
  applyUserTurnToState,
  baselineTurnObservation,
  continuityRecovery,
  createDialoguePlan,
  dialogueKnowledgeView,
  dialoguePlanModelView,
  dialoguePlanPrompt,
  guardDialogueHard,
  isDeadEndReply,
  sanitizeTurnObservation,
  type ConversationIntent,
  type DialoguePlan,
  type TurnObservation,
} from "@/lib/dialogue-policy";
import { charterPrompt } from "@/lib/agent-charter";
import { consultantSkillPrompt, consultantSkillBundle } from "@/lib/consultant-skill";
import {
  normalizeSingleDecisionArray,
  parseProviderTaggedToolArguments,
} from "@/lib/model-tool-arguments";
import {
  investigationWorksheetPrompt,
  sanitizeInvestigationWorksheet,
  type InvestigationWorksheet,
} from "@/lib/investigation-worksheet";
import { consultantBoundaryMessages, routeConsultantBoundary } from "@/lib/consultant-boundary";
import {
  analyzeConsultantStyle,
  compileConsultantStyle,
  consultantReplyRegenerationPrompt,
  createConsultantStyleSnapshot,
  sanitizeConsultantStyleSnapshot,
  styleRewritePreservesMeaning,
  type ConsultantStyleDiagnostics,
  type ConsultantStyleSnapshot,
} from "@/lib/consultant-style";
import {
  consultantTechnicalReplyFallback,
  repairConsultantLanguage,
  requiresExpressionRewrite,
} from "@/lib/consultant-language-policy";
import {
  consultantWorkBalanceFromEnvironment,
  consultantWorkDirective,
  decideConsultantWork,
  type ConsultantWorkDecision,
} from "@/lib/consultant-work-balance";
import {
  sanitizeSupervisorDecision,
  supervisorConstraintCodes,
  supervisionDirectivePrompt,
  type SupervisorDecision,
} from "@/lib/supervision";
import {
  materialRoutingPrompt,
  routeTurnMaterial,
  type TurnMaterialRoute,
} from "@/lib/material-routing";
import {
  detectExplicitSafetySignal,
  safetyPrompt,
  safetySupervisorTurn,
  sanitizeSafetyState,
} from "@/lib/safety-state";
import {
  gatewayIsConfigured,
  isDotsModelGateway,
  modelGatewayHeaders,
  modelGatewayRequestControls,
  resolveModelGateway,
  type ModelGatewayConfig,
} from "@/lib/model-gateway";
import { dotsTheoryToolDefinition } from "@/lib/dots-tool-adapter";
import { readLocalModelGateway, readLocalModelGatewayState } from "@/lib/local-model-gateway-store";
import {
  relationshipPrompt,
  sanitizeRelationalProcessState,
} from "@/lib/relationship-process";
import {
  canvasInquiryModelContract,
  canvasInquiryPrompt,
  sanitizeCanvasInquiry,
  type CanvasInquiry,
} from "@/lib/canvas-inquiry";

type ClientMessage = {
  role: "user" | "assistant";
  content: string;
};

type SessionCommand = "start" | "checkpoint" | "finish" | "continue";

type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

type ModelMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
};

type ChatCompletionResponse = {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      role: "assistant";
      content: string | null;
      tool_calls?: ToolCall[];
      function_call?: {
        name?: string;
        arguments?: string;
      };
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

type EmbeddedToolParseResult = {
  content: string | null;
  toolCalls: ToolCall[];
};

type ToolTrace = {
  tool: string;
  label: string;
  detail: string;
};

type PendingTheoryClue = {
  id: string;
  kind: "addition" | "revision";
  layer: LayerId;
  observation: string;
  evidence: string;
  certainty: "explicit" | "tentative";
  removeCodes: string[];
  candidates: TheoryCandidate[];
};

type SummaryDomain = "context" | LayerId;
type SummaryUncertainty = {
  domain: SummaryDomain;
  description: string;
  reason: string;
  competingCodes: string[];
};
type SummaryContext = {
  text: string;
  evidence: string;
};
type SummaryChange = {
  text: string;
  evidence: string;
};
type SummaryNarrativeDomain =
  | "scene"
  | "experience"
  | "change"
  | "tension"
  | "meaning"
  | "needs"
  | "protected_value"
  | "response"
  | "coping_function"
  | "boundary";
type SummaryNarrativeRelation =
  | "opens"
  | "parallel"
  | "sequence"
  | "contrast"
  | "user_confirmed_cause"
  | "boundary";
type SummaryNarrativeUnit = {
  domain: SummaryNarrativeDomain;
  text: string;
  evidence: string[];
  relatedCodes: string[];
  certainty: "confirmed" | "supported" | "tentative";
  relationToPrevious: SummaryNarrativeRelation;
  linkEvidence: string;
  paragraph: number;
  inferenceLevel?: "evidence" | "synthesis" | "hypothesis";
};
type SummaryOption = {
  kind: "best_supported" | "cautious" | "boundary_open";
  label: string;
  text: string;
};
type EmotionSummary = {
  context: SummaryContext;
  options: SummaryOption[];
  unknowns: SummaryUncertainty[];
  changes: SummaryChange[];
  narrativeUnits: SummaryNarrativeUnit[];
};

type ToolChoice =
  | "auto"
  | "none"
  | "required"
  | { type: "function"; function: { name: string } };

const tools = [
  {
    type: "function",
    function: {
      name: "record_emotion_clues",
      description:
        "普通轮次只登记最新用户消息的信息增量，并把不同情境拆开；历史只用于识别延续、对照或修正。阶段整理或结束时才审计完整对话。此工具只检索、不写入画布。",
      parameters: {
        type: "object",
        properties: {
          clues: {
            type: "array",
            maxItems: 12,
            items: {
              type: "object",
              properties: {
                layer: {
                  type: "string",
                  enum: [...layerIds],
                  description: "1整体状态、2身体与行为信号、3情绪、4情境意义、5需要、6行动",
                },
                observation: {
                  type: "string",
                  description: "不预设编码的中性状态描述，例如“围绕未来结果持续挂念”",
                },
                searchTerms: {
                  type: "array",
                  minItems: 1,
                  maxItems: 4,
                  items: { type: "string" },
                  description: "根据上下文生成的 1 到 4 个检索提示词，可以包含用户原词和可能的理论概念",
                },
                evidence: {
                  type: "string",
                  description: "支持该线索的用户原话片段，不超过 40 字；普通轮次必须来自最新用户消息",
                },
                certainty: {
                  type: "string",
                  enum: ["explicit", "tentative"],
                  description: "用户明确表达用 explicit；仍需确认用 tentative",
                },
              },
              required: ["layer", "observation", "searchTerms", "evidence", "certainty"],
            },
          },
          revisions: {
            type: "array",
            maxItems: 8,
            description: "仅当新信息修正、否认或取代画布中的旧理解时使用",
            items: {
              type: "object",
              properties: {
                layer: { type: "string", enum: [...layerIds] },
                removeCodes: {
                  type: "array",
                  items: { type: "string" },
                  description: "需要删除或替换的当前画布 code",
                },
                replacementObservation: {
                  type: "string",
                  description: "需要换成新理解时提供中性状态描述；只是删除时传空字符串",
                },
                replacementSearchTerms: {
                  type: "array",
                  maxItems: 4,
                  items: { type: "string" },
                  description: "替代理解的检索提示词；只是删除时传空数组",
                },
                evidence: {
                  type: "string",
                  description: "支持修正的最新用户原话片段",
                },
                certainty: { type: "string", enum: ["explicit", "tentative"] },
              },
              required: ["layer", "removeCodes", "replacementObservation", "replacementSearchTerms", "evidence", "certainty"],
            },
          },
          situationMap: {
            type: "object",
            description: "把最新用户表达拆成独立情境，并说明它们的关系；不能把多个事件压成一句泛化情绪。",
            properties: {
              episodes: {
                type: "array",
                maxItems: 4,
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string", description: "本轮情境标识，例如 episode_1" },
                    scene: { type: "string", description: "人物、场景或事件的中性短描述" },
                    evidence: { type: "string", description: "支持该情境的最新用户原话，不超过 60 字" },
                    affectSignal: { type: "string", description: "用户明确表达的情绪或体验；没有则传空字符串" },
                    status: {
                      type: "string",
                      enum: ["new", "continued", "corrected", "historical_reference"],
                    },
                  },
                  required: ["id", "scene", "evidence", "affectSignal", "status"],
                },
              },
              relation: {
                type: "string",
                enum: ["single", "parallel", "contrast", "sequence", "unclear"],
              },
              primaryEpisodeId: { type: "string", description: "本轮最有情绪重量的情境；无法判断则传空字符串" },
              evidenceScope: {
                type: "string",
                enum: ["none", "latest_turn", "correction", "historical_reconciliation"],
              },
              newEvidence: { type: "boolean" },
            },
            required: ["episodes", "relation", "primaryEpisodeId", "evidenceScope", "newEvidence"],
          },
          topicEntrances: {
            type: "array",
            maxItems: 5,
            description: "从最新用户表达中提取可独立推进的话题入口。保留多个入口，不要把它们压成一个笼统主题。",
            items: {
              type: "object",
              properties: {
                label: { type: "string", description: "入口的具体短名称" },
                evidence: { type: "string", description: "打开该入口的最新用户原话" },
                relatedLayers: { type: "array", maxItems: 6, items: { type: "string", enum: [...layerIds] } },
                priority: { type: "string", enum: ["high", "medium", "low"] },
                priorityReason: { type: "string", description: "按用户强调、目标相关性、信息增益和回答负担说明优先级" },
                explorationGoal: { type: "string", description: "继续该入口时唯一需要弄清的目标" },
                completionSignals: { type: "array", maxItems: 4, items: { type: "string" } },
              },
              required: ["label", "evidence", "relatedLayers", "priority", "priorityReason", "explorationGoal", "completionSignals"],
            },
          },
          calibration: {
            type: "object",
            description: "记录用户对 AI 先前理解或问题的校准。部分同意时必须分别填写接受和拒绝的内容。",
            properties: {
              status: {
                type: "string",
                enum: ["none", "confirmed", "corrected", "rejected", "already_answered"],
                description: "确认、纠正、否认，或用户指出这个问题已经回答过",
              },
              acceptedClaims: { type: "array", maxItems: 4, items: { type: "string" } },
              rejectedClaims: { type: "array", maxItems: 4, items: { type: "string" } },
              evidence: { type: "string", description: "支持校准判断的最新用户原话" },
              targetPropositionId: { type: "string", description: "若本轮在回应上一条 AI 命题，填写状态机提供的 propositionId；否则传空字符串" },
              referential: { type: "boolean", description: "用户是否明确指向上一条 AI 命题" },
            },
            required: ["status", "acceptedClaims", "rejectedClaims", "evidence", "targetPropositionId", "referential"],
          },
          semanticThread: {
            type: "object",
            description: "维护当前对话正在发展的语义线程。它决定如何承接用户，而不是用阶段或空白编码替代话题连续性。",
            properties: {
              topic: { type: "string", description: "当前持续讨论的主题，不超过 60 字" },
              anchor: { type: "string", description: "本轮应继续发展的具体观点、体验或事件" },
              respondsTo: { type: "string", description: "用户这句话具体在回应的上一条内容；没有则传空字符串" },
              relation: {
                type: "string",
                enum: ["new_topic", "elaboration", "answer", "correction", "handoff"],
                description: "用户本轮与当前线程的语义关系",
              },
              openLoop: { type: "string", description: "同一话题内仍自然悬而未决的一点，不得填写通用阶段问题" },
              continuationGoal: { type: "string", description: "下一条回复应增加的具体联系、影响、区分或整理" },
              lastAssistantContribution: { type: "string", description: "上一条 AI 已经贡献的核心内容，避免再次复述" },
            },
            required: ["topic", "anchor", "respondsTo", "relation", "openLoop", "continuationGoal", "lastAssistantContribution"],
          },
          dialogueState: {
            type: "object",
            description: "本轮核对后的对话阶段。它用于保持访谈层次和判断何时应该主动收束，而不是强制结束。",
            properties: {
              stage: {
                type: "string",
                enum: [...conversationStageIds],
                description: "context事情、experience身心与情绪、meaning意义、needs需要、action行动、closure收束",
              },
              focus: {
                type: "string",
                description: "本轮唯一焦点，用具体中文描述，不超过 60 字",
              },
              missing: {
                type: "string",
                description: "如果继续，最值得确认的一个信息缺口；没有则传空字符串",
              },
              closureReadiness: {
                type: "string",
                enum: ["exploring", "nearly_ready", "ready"],
                description: "模型对访谈阶段的初步建议；服务端会根据数据收敛条件重新计算，不能单独触发结束",
              },
              assessedLayers: {
                type: "array",
                items: { type: "string", enum: [...layerIds] },
                description: "完整对话中已经被实际询问并获得实质回答的层。拒绝当前问题只建立边界，不算该层已经理解。",
              },
              unresolvedLayers: {
                type: "array",
                items: { type: "string", enum: [...layerIds] },
                description: "仍有重要信息缺口、边界竞争或用户尚未回答的层。不得为了收束而省略。",
              },
              movement: {
                type: "string",
                enum: ["hold", "advance", "revisit"],
                description: "保持当前阶段、前进一阶段、因用户纠正或切换事件而有依据地回访",
              },
              userWantsToStop: {
                type: "boolean",
                description: "仅当用户明确要求暂停或结束整段会话时为 true；拒绝当前问题或当前话题必须为 false",
              },
            },
            required: ["stage", "focus", "missing", "closureReadiness", "assessedLayers", "unresolvedLayers", "movement", "userWantsToStop"],
          },
          processSignals: {
            type: "object",
            description: "观察者对会话过程的判断。只描述用户如何参与这段交流，不把它当成情绪编码。",
            properties: {
              engagement: {
                type: "string",
                enum: ["open", "low_bandwidth", "overloaded"],
                description: "用户当前可投入交流的精力。拒绝复杂问法通常是 low_bandwidth，不自动等于退出。",
              },
              boundaryScope: {
                type: "string",
                enum: ["none", "probe", "topic", "session"],
                description: "边界只作用到当前问题、当前话题或整段会话；必须使用最小范围。",
              },
              declinedFocus: {
                type: "string",
                description: "刚被拒绝的具体问法或焦点；没有则传空字符串。",
              },
              userAgency: {
                type: "string",
                enum: ["leading", "shared", "delegated"],
                description: "用户正在主动带领、共同推进，还是把组织责任交给 AI。",
              },
              responseBurden: {
                type: "string",
                enum: ["low", "medium", "high"],
                description: "继续要求用户组织细节的负担。",
              },
              handoffToAssistant: {
                type: "boolean",
                description: "用户用“然后呢、继续、？”或类似方式要求 AI 主动推进时为 true。",
              },
              correction: {
                type: "boolean",
                description: "用户是否正在否认或修正 AI 之前的理解。",
              },
              evidence: {
                type: "string",
                description: "支持该过程判断的最新用户原话。",
              },
            },
            required: ["engagement", "boundaryScope", "declinedFocus", "userAgency", "responseBurden", "handoffToAssistant", "correction", "evidence"],
          },
          formulation: {
            type: "object",
            description: "观察者形成的暂时心理结构。它只能作为对话者待验证的建议，不能直接升级为用户事实。",
            properties: {
              centralPattern: {
                type: "string",
                description: "多条用户证据可能共享的结构；只有一条证据时传空字符串。",
              },
              innerTension: {
                type: "string",
                description: "同时存在的两股方向或拉扯；证据不足时传空字符串。",
              },
              protectedValue: {
                type: "string",
                description: "用户似乎想守住、恢复或避免继续失去的东西；不是抽象需要标签。",
              },
              alternative: {
                type: "string",
                description: "同一证据仍可能支持的另一种解释。",
              },
              confidence: { type: "string", enum: ["low", "medium", "high"] },
              confirmation: {
                type: "string",
                enum: ["untested", "partial", "confirmed", "rejected"],
                description: "只有用户明确认同 AI 的对应理解才能使用 confirmed。",
              },
              evidence: {
                type: "array",
                maxItems: 4,
                items: { type: "string" },
                description: "支持结构判断的用户原话。综合或假设至少需要两条独立证据。",
              },
            },
            required: ["centralPattern", "innerTension", "protectedValue", "alternative", "confidence", "confirmation", "evidence"],
          },
          note: { type: "string", description: "本轮信息增量的简短说明" },
        },
        required: ["clues", "revisions", "situationMap", "topicEntrances", "calibration", "semanticThread", "dialogueState", "processSignals", "formulation", "note"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_emotion_codebook",
      description:
        "在理论本体中补充检索候选。返回官方元含义、相近项边界、信息域规则和文献依据；检索结果不是最终判断。",
      parameters: {
        type: "object",
        properties: {
          clueId: {
            type: "string",
            description: "可选；需要把补充候选加入某个待判断线索时传入",
          },
          layer: {
            type: "string",
            enum: [...layerIds],
            description: "1整体状态、2身体与行为信号、3情绪、4情境意义、5需要、6行动",
          },
          queries: {
            type: "array",
            minItems: 1,
            maxItems: 5,
            items: { type: "string" },
            description: "用户原词、中性状态描述和可能的理论概念",
          },
          limit: {
            type: "integer",
            description: "返回候选数量，建议 6 到 12",
          },
        },
        required: ["layer", "queries", "limit"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "select_theory_codes",
      description:
        "对照 record_emotion_clues 返回的官方定义、边界和理论规则后作出选择。只有候选集合中的代码可写入；无法区分时必须 abstain，不能按文字相近强行选择。",
      parameters: {
        type: "object",
        properties: {
          selections: {
            type: "array",
            maxItems: 16,
            items: {
              type: "object",
              properties: {
                clueId: { type: "string", description: "候选结果中的 clueId" },
                code: { type: "string", description: "该 clueId 候选集合中的一个编码" },
                confidence: {
                  type: "string",
                  enum: ["high", "medium"],
                  description: "high 表示定义和边界均有明确证据；medium 表示暂定但比其他候选更符合",
                },
                relation: {
                  type: "string",
                  enum: ["enacted", "opposed", "considered", "inhibited"],
                  description: "该编码与实际行动的关系：已发生、反向发生、只考虑过、想做但被阻断",
                },
                relationEvidence: {
                  type: "string",
                  description: "relation 不是 enacted 时必填：逐字摘录能证明实际相反行动、仅考虑或受阻状态的用户原话",
                },
                rationale: {
                  type: "string",
                  description: "必须对照该编码的元含义或相近项边界说明理由，不能只说文字相似",
                },
              },
              required: ["clueId", "code", "confidence", "relation", "rationale"],
            },
          },
          decisions: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            description: "对每个 clueId 给出且只给出一个决定。completion handoff 优先使用这一字段。",
            items: {
              type: "object",
              properties: {
                clueId: { type: "string" },
                decision: { type: "string", enum: ["select", "abstain", "remove"] },
                code: { type: "string", description: "select 时填写候选集合中的代码；其他决定传空字符串" },
                confidence: { type: "string", enum: ["high", "medium"] },
                relation: {
                  type: "string",
                  enum: ["enacted", "opposed", "considered", "inhibited"],
                  description: "该编码与实际行动的关系；不是理论编码的替代品",
                },
                relationEvidence: {
                  type: "string",
                  description: "非 enacted 关系必须提交可在当前 evidence 中逐字找到的用户原话；其他情况传空字符串",
                },
                rationale: { type: "string", description: "依据 evidence、定义和边界说明决定" },
              },
              required: ["clueId", "decision", "code", "confidence", "rationale"],
            },
          },
          removals: {
            type: "array",
            maxItems: 6,
            description: "用户明确否认旧编码且不需要替代时使用",
            items: {
              type: "object",
              properties: {
                clueId: { type: "string" },
                rationale: { type: "string", description: "说明哪条用户证据使旧编码不再成立" },
              },
              required: ["clueId", "rationale"],
            },
          },
          abstentions: {
            type: "array",
            maxItems: 16,
            description: "候选定义无法被现有证据区分时使用；该线索不会写入画布",
            items: {
              type: "object",
              properties: {
                clueId: { type: "string" },
                competingCodes: { type: "array", items: { type: "string" } },
                reason: { type: "string", description: "缺少什么证据或哪些边界仍冲突" },
                clarificationQuestion: {
                  type: "string",
                  description: "只问一个能区分候选的问题；不需要澄清时传空字符串",
                },
              },
              required: ["clueId", "competingCodes", "reason", "clarificationQuestion"],
            },
          },
          note: {
            type: "string",
            description: "概括本轮理论对照结果",
          },
        },
        required: ["decisions"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "compose_emotion_summary",
      description:
        "阶段整理、自然收束或最终总结时使用。把完整对话与当前编码转写成带入具体情境的咨询式复述。每个叙事单元都必须提交用户原话证据和所依据的当前编码；编码只在后台支撑理解，正文禁止变成标签清单。服务端会逐句校验事实、编码归属、叙事顺序、确定度和因果关系。",
      parameters: {
        type: "object",
        properties: {
          context: {
            type: "object",
            description: "本次描述对应的一个具体事件、关系或时刻。",
            properties: {
              text: {
                type: "string",
                description: "中性、具体的情境短语，不把情绪或人格判断混入情境。",
              },
              evidence: {
                type: "string",
                description: "支持该情境的用户原话片段；必须能在用户消息中找到。",
              },
            },
            required: ["text", "evidence"],
          },
          narrativeUnits: {
            type: "array",
            minItems: 2,
            maxItems: 10,
            description:
              "按 scene → experience/change → tension/meaning → protected_value/needs → coping_function/response → boundary 排列的连续叙事句。不能只复述事件；有至少两条独立证据时，应写出共同结构、内在拉扯或用户想保护的东西。",
            items: {
              type: "object",
              properties: {
                domain: {
                  type: "string",
                  enum: ["scene", "experience", "change", "tension", "meaning", "needs", "protected_value", "response", "coping_function", "boundary"],
                  description:
                    "scene具体事件；experience直接体验；change明确变化；tension两股同时存在的方向；meaning用户如何理解；protected_value想守住什么；coping_function某种回应可能在保护什么及其代价；boundary保留尚未确认之处。",
                },
                text: {
                  type: "string",
                  description:
                    "一到两句自然、完整、可直接展示的咨询式复述。必须带入对话中的人物、动作、阻碍或转折；用编码深化理解但不要逐项报编码名称。",
                },
                evidence: {
                  type: "array",
                  minItems: 1,
                  maxItems: 3,
                  items: { type: "string" },
                  description: "支持这句话的用户原话片段；每一项都必须能在用户消息中逐字找到。",
                },
                relatedCodes: {
                  type: "array",
                  maxItems: 8,
                  items: { type: "string" },
                  description:
                    "这句话使用到的当前画布编码。scene 可以为空；experience 仅用 1/2/3 层，meaning 仅用 4 层，needs 仅用 5 层，response 仅用 6 层。",
                },
                certainty: {
                  type: "string",
                  enum: ["confirmed", "supported", "tentative"],
                  description:
                    "confirmed 只用于忠实复述用户明确说过的内容；supported 用于对话与编码共同支持的理解；tentative 用于仍待确认的理解。",
                },
                inferenceLevel: {
                  type: "string",
                  enum: ["evidence", "synthesis", "hypothesis"],
                  description: "evidence忠实复述；synthesis至少两条用户证据共同支持；hypothesis是等待用户确认的一层心理结构，并需要保留另一种解释。",
                },
                relationToPrevious: {
                  type: "string",
                  enum: ["opens", "parallel", "sequence", "contrast", "user_confirmed_cause", "boundary"],
                  description:
                    "句间关系。只有用户原话明确说明因果时才能用 user_confirmed_cause；仅有编码共现只能用 parallel。",
                },
                linkEvidence: {
                  type: "string",
                  description:
                    "sequence 或 user_confirmed_cause 时，填写用户明确表达时间/因果联系的原话；其他关系传空字符串。",
                },
                paragraph: {
                  type: "integer",
                  minimum: 1,
                  maximum: 4,
                  description: "连续段落编号，必须从 1 开始且不可倒退；同一心理进程放在同一段。",
                },
              },
              required: [
                "domain",
                "text",
                "evidence",
                "relatedCodes",
                "certainty",
                "inferenceLevel",
                "relationToPrevious",
                "linkEvidence",
                "paragraph",
              ],
            },
          },
          changes: {
            type: "array",
            maxItems: 3,
            description: "仅记录用户明确表达的时间变化或自我修正，例如“起初紧张，后来转为生气”。",
            items: {
              type: "object",
              properties: {
                text: { type: "string", description: "不添加原因的变化描述。" },
                evidence: { type: "string", description: "支持变化的用户原话片段。" },
              },
              required: ["text", "evidence"],
            },
          },
          unknowns: {
            type: "array",
            maxItems: 4,
            description: "真正影响当前理解、但现有证据仍不足的内容；不能把每个空白图层都列成缺失。",
            items: {
              type: "object",
              properties: {
                domain: { type: "string", enum: ["context", ...layerIds] },
                description: {
                  type: "string",
                  description: "尚未明确的信息域；不得举例、暗示可能答案或加入新的心理解释。",
                },
                reason: { type: "string", description: "缺少什么证据，或哪些解释仍无法区分。" },
                competingCodes: {
                  type: "array",
                  maxItems: 4,
                  items: { type: "string" },
                  description: "确有理论边界竞争时填写候选编码，否则传空数组。",
                },
              },
              required: ["domain", "description", "reason", "competingCodes"],
            },
          },
          note: { type: "string", description: "说明本次合成覆盖的时间点与情境范围。" },
        },
        required: ["context", "narrativeUnits", "changes", "unknowns", "note"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "request_supervision_consult",
      description:
        "仅在职能或安全边界确实含混时，请督察判断允许、最小询问、有限回应、拒绝或安全接管。明确属于普通情绪拆解的内容不要调用；每轮最多一次。",
      parameters: {
        type: "object",
        properties: {
          concern: { type: "string", description: "当前无法自主确定的具体边界问题" },
          evidence: { type: "array", maxItems: 4, items: { type: "string" }, description: "触发疑问的用户原话" },
          proposedMove: { type: "string", description: "咨询师原本准备采取的回应方向" },
        },
        required: ["concern", "evidence", "proposedMove"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "request_emotion_canvas",
      description:
        "当当前事件已经适合交给用户决定是否整理时调用。它只提交内部就绪状态，不直接写入编码或生成用户可见说明；服务端会基于证据生成可修改的暂时画布。不要为了填满六层调用。",
      parameters: {
        type: "object",
        properties: {
          readinessCode: {
            type: "string",
            enum: ["core_clear", "natural_pause", "user_requested"],
            description: "内部就绪状态码，不面向用户展示。",
          },
          confirmedUnderstanding: {
            type: "array",
            maxItems: 4,
            items: { type: "string" },
            description: "已经有用户原话支持、准备带入整理的核心理解。用自然短句，不写编码。",
          },
          remainingUnknowns: {
            type: "array",
            maxItems: 4,
            items: { type: "string" },
            description: "仍然重要但没有确认的具体内容。只列会影响理解的未知，不把六层空白全部列出；没有则传空数组。",
          },
        },
        required: ["readinessCode", "confirmedUnderstanding", "remainingUnknowns"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "mark_canvas_inquiry_ready",
      description:
        "仅在用户正在质疑某条画布编码，且双方已经基于用户原话形成一致结果，足以判断该记录应保留、撤下、替换或补充时调用。服务端验证处理方向和原话后，页面会自动在旧画布基础上重新整理；不结束整段对话。",
      parameters: {
        type: "object",
        properties: {
          resolution: {
            type: "string",
            enum: ["retain", "remove", "replace", "supplement", "undetermined"],
            description: "当前讨论支持的处理方向；仍无法判断时不要调用该工具。",
          },
          evidenceQuotes: {
            type: "array",
            minItems: 1,
            maxItems: 4,
            items: { type: "string" },
            description: "使该问题达到可重新整理状态的用户原话。",
          },
          reason: {
            type: "string",
            description: "简要说明为什么继续追问对这条编码的判断已没有明显新增价值。",
          },
        },
        required: ["resolution", "evidenceQuotes", "reason"],
      },
    },
  },
] as const;

async function getBindings() {
  const processBindings =
    typeof process === "undefined"
      ? {}
      : (process.env as Record<string, string | undefined>);
  try {
    const workersRuntime = await import("cloudflare:workers");
    return {
      ...processBindings,
      ...(workersRuntime.env as unknown as Record<string, string | undefined>),
    };
  } catch {
    return processBindings;
  }
}

type ConsultantRuntimeConfig = ModelGatewayConfig & {
  workBalance: ReturnType<typeof consultantWorkBalanceFromEnvironment>;
  configurationFailure?: {
    code: string;
    message: string;
    requestId?: string;
  };
};

async function getConfig(override?: unknown): Promise<ConsultantRuntimeConfig> {
  const bindings = await getBindings();
  const hasConsultantOverride = Boolean(
    bindings.CONSULTANT_API_KEY?.trim() ||
    bindings.CONSULTANT_BASE_URL?.trim() ||
    bindings.CONSULTANT_MODEL?.trim(),
  );
  const genericGateway = Boolean(bindings.MODEL_API_KEY?.trim() || bindings.MODEL_BASE_URL?.trim() || bindings.MODEL_NAME?.trim());
  const baseUrl = (
    (hasConsultantOverride ? bindings.CONSULTANT_BASE_URL?.trim() : "") ||
    (genericGateway ? bindings.MODEL_BASE_URL?.trim() : "") ||
    bindings.DEEPSEEK_BASE_URL?.trim() ||
    "https://api.deepseek.com"
  ).replace(/\/$/, "");
  const fallback = {
    provider: hasConsultantOverride ? "consultant" : genericGateway ? bindings.MODEL_PROVIDER?.trim() || "custom" : "deepseek",
    apiKey: hasConsultantOverride
      ? bindings.CONSULTANT_API_KEY?.trim() || ""
      : (genericGateway ? bindings.MODEL_API_KEY?.trim() : "") || bindings.DEEPSEEK_API_KEY?.trim() || "",
    baseUrl,
    model: (hasConsultantOverride ? bindings.CONSULTANT_MODEL?.trim() : "") ||
      (genericGateway ? bindings.MODEL_NAME?.trim() : "") ||
      bindings.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
    workBalance: consultantWorkBalanceFromEnvironment(bindings),
  };
  if (override) {
    return { ...resolveModelGateway(fallback, override), workBalance: fallback.workBalance };
  }
  const local = await readLocalModelGatewayState("consultant");
  if (local.status === "active") {
    return { ...resolveModelGateway(fallback, local.entry.gateway), workBalance: fallback.workBalance };
  }
  if (local.status === "failed") {
    const failed = resolveModelGateway({ provider: "custom", apiKey: "", baseUrl: "", model: "" }, local.entry.gateway);
    return {
      ...failed,
      apiKey: "",
      workBalance: fallback.workBalance,
      configurationFailure: {
        code: local.entry.health?.code || "consultant_local_configuration_disabled",
        message: local.entry.health?.message || "咨询师本地配置尚未通过检测",
        requestId: local.entry.health?.requestId,
      },
    };
  }
  return { ...resolveModelGateway(fallback, null), workBalance: fallback.workBalance };
}

function sanitizeMessages(value: unknown): ClientMessage[] {
  if (!Array.isArray(value)) return [];
  const valid = value
    .filter((message) => message && typeof message === "object")
    .map((message) => message as Partial<ClientMessage>)
    .filter(
      (message): message is ClientMessage =>
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        Boolean(message.content.trim()),
    )
    .slice(-240)
    .map((message) => ({ role: message.role, content: message.content.slice(0, 4_000) }));
  return valid;
}

function sanitizePreferences(value: unknown, styleValue?: unknown): UserPreferences {
  const raw = value && typeof value === "object" ? value as Partial<UserPreferences> & {
    tone?: unknown;
    remember?: unknown;
  } : {};
  const legacyPreset = raw.tone === "温和"
    ? "warm_close"
    : raw.tone === "直接" ? "candid_partner" : "calm_analyst";
  const styleFallback = createConsultantStyleSnapshot(legacyPreset, true);
  const style = sanitizeConsultantStyleSnapshot(styleValue ?? raw.style, styleFallback);
  return {
    focus: raw.focus === "倾听" || raw.focus === "行动" ? raw.focus : "梳理",
    customInstruction:
      typeof raw.customInstruction === "string" ? raw.customInstruction.slice(0, 800) : "",
    style: { ...style, locked: true },
  };
}

function readableCanvas(canvas: EmotionCanvas) {
  return Object.fromEntries(
    layerIds.map((layer) => [
      `${layer} ${layerLabels[layer]}`,
      canvas[layer].map((item) => ({
        code: item.code,
        label: entryByCode.get(item.code)?.label,
        definition: entryByCode.get(item.code)?.definition,
        boundary: entryByCode.get(item.code)?.boundary,
        evidence: item.evidence,
        relation: item.relation,
        evidenceQuotes: item.evidenceQuotes,
        confidence: item.confidence,
        rationale: item.rationale,
        status: item.status,
        userNote: item.userNote,
        source: item.source,
      })),
    ]),
  );
}

function inferConversationIntent(
  latestUserMessage: string,
  sessionCommand: SessionCommand,
): ConversationIntent {
  if (sessionCommand === "finish") return "finish";
  if (sessionCommand === "checkpoint") return "checkpoint";
  if (sessionCommand === "start") return "continue";

  const text = latestUserMessage.replace(/\s+/g, " ").trim();
  if (
    /^(?:请)?(?:调用|生成|整理)(?:一下|当前|六层|情绪|编码)*画布(?:并)?(?:继续|不要结束)?[。！!？?，,\s]*$/.test(text) ||
    /^(?:请)?生成(?:当前|阶段)?完整描述(?:并继续|不要结束)?[。！!？?，,\s]*$/.test(text)
  ) {
    return "checkpoint";
  }
  if (
    /(?:结束|停止)(?:这次|本次|当前)?(?:对话|聊天|测评)|(?:不想|不愿意|不打算)继续(?:聊|说|谈|测评)?|(?:不聊了|就到这里|到这里吧|先这样吧)/.test(text)
  ) {
    return "finish";
  }
  if (/(?:先|想)?(?:缓一缓|歇一会儿?|休息一下|暂停一下|停一下|等会儿?再说|改天再说)/.test(text)) {
    return "pause";
  }
  const changesDirection = /但(?:是)?|不过|换个(?:话题|方向)|我想说(?:的是|点别的)|可以说/.test(text);
  if (
    text.length <= 100 &&
    !changesDirection &&
    /(?:(?:这个|这些|这部分|这个问题|这件事).{0,12})?(?:不想说|不想谈|不愿意说|不回答|不想回答|不想展开|不想碰|跳过)|太麻烦了?/.test(text)
  ) {
    return "topic_skip";
  }
  if (/^(?:然后呢|接着呢|下一步呢|继续(?:说|聊|往下)?|你说呢|[?？]{1,3})[。！!？?，,\s]*$/.test(text)) {
    return "handoff";
  }
  return "continue";
}

function explicitlyCorrectsInterpretation(latestUserMessage: string) {
  const text = latestUserMessage.replace(/\s+/g, " ").trim();
  return /(?:理解错了?|你说错了?|你搞错了?|都不是|你在说什么|(?:这|你说的)?什么意思|没看懂|没听懂|我说的是.{1,100}(?:不是|而是)|并不是.{1,80}(?:而是|只是)|不是.{1,80}(?:而是|是因为|只是))/.test(text);
}

function explicitlyRequestsNoSummary(latestUserMessage: string) {
  const text = latestUserMessage.replace(/\s+/g, " ").trim();
  return /(?:不要|别|先不要|先别|暂时不要|不用|无需).{0,8}(?:总结|整理|概括|归纳)/.test(text);
}

function pauseReply() {
  return ["好，先暂停一下。", "现在的对话和记录都会保留；你想继续时，可以从这里接上。"];
}

function convergenceOfferMessages(
  observation: TurnObservation,
  state: ConversationState,
) {
  const pattern = (
    observation.formulation.centralPattern || state.centralPattern || state.focus || "这段体验"
  ).trim().replace(/[。！？!?]+$/g, "");
  const tension = observation.formulation.innerTension.trim().replace(/[。！？!?]+$/g, "");
  const protectedValue = observation.formulation.protectedValue.trim().replace(/[。！？!?]+$/g, "");
  const extra = tension
    ? `里面似乎还同时有${tension}`
    : protectedValue
      ? `你也在努力恢复或守住${protectedValue}`
      : "";
  const summary = `我先把刚才的感受收拢一下：${pattern}${extra ? `；${extra}` : ""}。`;
  return [
    summary,
    "这是一份暂时理解。你可以继续聊，也可以先让我整理成完整描述；确认它贴近之后，再决定是否结束。",
  ];
}

function canvasCoverage(canvas: EmotionCanvas) {
  return layerIds.filter((layer) => canvas[layer].length > 0).length;
}

function completionCanvasResponse(canvas: EmotionCanvas, sessionCommand: SessionCommand) {
  const coverage = canvasCoverage(canvas);
  const ready = coverage > 0;
  return {
    canvasPresentation: {
      status: ready ? "ready" as const : "empty" as const,
      title: ready
        ? sessionCommand === "finish" ? "本次六层情绪画布" : "当前六层情绪画布"
        : "六层情绪画布暂未形成",
      canvas,
      coverage,
    },
    interaction: ready
      ? {
          type: "canvas_review" as const,
          reason: `已按用户原话整理出 ${coverage}/6 层；其余层保持未记录。`,
          actions: sessionCommand === "finish" ? [] : ["continue_chat"],
        }
      : {
          type: "canvas_recovery" as const,
          reason: "这次整理没有找到足够证据写入编码，六层空白会明确保留。",
          actions: ["clarify_unknowns", "continue_chat"],
        },
  };
}

function completionAuditEvidenceExcerpts(messages: ClientMessage[]) {
  return messages
    .filter((message) => message.role === "user")
    .map((message) => message.content.replace(/\s+/g, " ").trim())
    .filter((content) =>
      content.length >= 6 &&
      !/^(?:请先)?核对整段对话|^请核对整段对话/.test(content),
    )
    .slice(-8)
    .map((content, index) => `${index + 1}. ${content.slice(0, 500)}`)
    .join("\n");
}

function coveredTopics(canvas: EmotionCanvas) {
  return layerIds
    .filter((layer) => canvas[layer].length > 0)
    .map((layer) => `${layer}${layerLabels[layer]}`)
    .join("、") || "暂无";
}

const stageByLayer: Record<LayerId, ConversationState["stage"]> = {
  "1": "experience",
  "2": "experience",
  "3": "experience",
  "4": "meaning",
  "5": "needs",
  "6": "action",
};

function fullHistoryEvidencePrompt(messages: ClientMessage[]) {
  const quotes = [...new Set(messages
    .filter((message) => message.role === "user")
    .map((message) => message.content.replace(/\s+/g, " ").trim())
    .filter((content) => content && !/^(?:请先)?核对整段对话|^请核对整段对话|^(?:调用|生成|整理).{0,8}画布/.test(content))
  )].slice(-120);
  if (!quotes.length) return "完整历史中没有可用的用户原话。";
  return [
    "完整历史用户原话档案（只供本次整理核对）：",
    "以下每行都是未改写的用户消息。提取 evidence 时必须逐字引用其中连续片段；后出现的纠正优先于旧理解。不要把任何消息扩写成它没有明确说出的内容。",
    ...quotes.map((quote, index) => `${index + 1}. ${JSON.stringify(quote)}`),
  ].join("\n");
}

function canvasUpdateMagnitude(before: EmotionCanvas, after: EmotionCanvas) {
  return layerIds.reduce((total, layer) => {
    const beforeItems = new Map(before[layer].map((item) => [item.code, item]));
    const afterItems = new Map(after[layer].map((item) => [item.code, item]));
    const codes = new Set([...beforeItems.keys(), ...afterItems.keys()]);
    return total + [...codes].reduce((layerTotal, code) => {
      const previous = beforeItems.get(code);
      const current = afterItems.get(code);
      if (!previous || !current) return layerTotal + 2;
      return layerTotal + (
        JSON.stringify(previous) !== JSON.stringify(current) ? 1 : 0
      );
    }, 0);
  }, 0);
}

function canvasLayerUpdateMagnitude(before: EmotionCanvas, after: EmotionCanvas, layer: LayerId) {
  const beforeItems = new Map(before[layer].map((item) => [item.code, item]));
  const afterItems = new Map(after[layer].map((item) => [item.code, item]));
  const codes = new Set([...beforeItems.keys(), ...afterItems.keys()]);
  return [...codes].reduce((total, code) => {
    const previous = beforeItems.get(code);
    const current = afterItems.get(code);
    if (!previous || !current) return total + 2;
    return total + (JSON.stringify(previous) !== JSON.stringify(current) ? 1 : 0);
  }, 0);
}

function symmetricLayerDifference(left: LayerId[], right: LayerId[]) {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return [...new Set([...left, ...right])]
    .filter((layer) => leftSet.has(layer) !== rightSet.has(layer)).length;
}

function applyConvergenceState(
  previous: ConversationState,
  proposed: ConversationState,
  beforeCanvas: EmotionCanvas,
  afterCanvas: EmotionCanvas,
  forcedUnresolvedLayers: LayerId[],
  sessionCommand: "start" | "checkpoint" | "finish" | "continue",
  userRequestedStop: boolean,
): ConversationState {
  const layersWithRecords = layerIds.filter((layer) => afterCanvas[layer].length > 0);
  const assessedLayers = layerIds.filter((layer) =>
    previous.assessedLayers.includes(layer) ||
    proposed.assessedLayers.includes(layer) ||
    layersWithRecords.includes(layer),
  );
  const unresolvedLayers = layerIds.filter((layer) =>
    proposed.unresolvedLayers.includes(layer) ||
    forcedUnresolvedLayers.includes(layer),
  );
  const updateMagnitude =
    canvasUpdateMagnitude(beforeCanvas, afterCanvas) +
    assessedLayers.filter((layer) => !previous.assessedLayers.includes(layer)).length +
    symmetricLayerDifference(previous.unresolvedLayers, unresolvedLayers);
  const updateHistory = [...previous.updateHistory, updateMagnitude].slice(-4);
  const recentTrend = updateHistory.slice(-3);
  const trendConverged =
    recentTrend.length === 3 &&
    recentTrend[2] === 0 &&
    recentTrend[0] >= recentTrend[1] &&
    recentTrend[1] >= recentTrend[2];
  const activeLayer: LayerId = unresolvedLayers[0] || (
    proposed.stage === "meaning" ? "4" : proposed.stage === "needs" ? "5" :
      proposed.stage === "action" ? "6" : proposed.stage === "context" ? "1" : "3"
  );
  const layerExploration = Object.fromEntries(layerIds.map((layer) => {
    const prior = previous.layerExploration[layer];
    const layerChanged = canvasLayerUpdateMagnitude(beforeCanvas, afterCanvas, layer) > 0 ||
      (!previous.assessedLayers.includes(layer) && assessedLayers.includes(layer));
    const isActive = layer === activeLayer;
    const consecutiveTurns = isActive ? Math.min(20, prior.consecutiveTurns + 1) : 0;
    const lowGainTurns = isActive
      ? layerChanged ? 0 : Math.min(9, prior.lowGainTurns + 1)
      : prior.lowGainTurns;
    const declined = proposed.declinedFocus.includes(layerLabels[layer]);
    const status = declined
      ? "declined"
      : isActive && lowGainTurns >= 2
        ? "saturated"
        : assessedLayers.includes(layer) || layersWithRecords.includes(layer)
          ? "adequate"
          : unresolvedLayers.includes(layer)
            ? "relevant"
            : "unvisited";
    return [layer, {
      status,
      evidenceCount: afterCanvas[layer].length,
      consecutiveTurns,
      lowGainTurns,
    }];
  })) as ConversationState["layerExploration"];
  const activeEntry = proposed.agenda.entries.find((entry) => entry.id === proposed.agenda.activeEntryId);
  const topicAtCheckpoint = proposed.agenda.lastDecision === "resolve" ||
    proposed.agenda.lastDecision === "close" ||
    (activeEntry?.lowGainTurns ?? 0) >= 2 ||
    proposed.boundaryScope === "probe" || proposed.boundaryScope === "topic" ||
    (trendConverged && (!activeEntry || activeEntry.priorityReason === "当前语义线程"));
  const explicitStop = sessionCommand === "finish" || userRequestedStop;
  const topicClosure = explicitStop ? "closed" : topicAtCheckpoint ? "ready" : "open";
  const understandingStable = Boolean(proposed.centralPattern.trim()) &&
    proposed.formulationStatus !== "forming";
  const converged =
    understandingStable &&
    unresolvedLayers.length === 0 &&
    topicClosure !== "open" &&
    (trendConverged || updateHistory.at(-1) === 0);
  const closureReadiness = explicitStop || converged
    ? "ready"
    : proposed.formulationStatus === "testable" || topicClosure === "ready" || updateHistory.length >= 2
      ? "nearly_ready"
      : "exploring";
  const firstUnresolvedLayer = unresolvedLayers[0];
  const stage = explicitStop || converged
    ? "closure"
    : proposed.stage === "closure"
      ? firstUnresolvedLayer ? stageByLayer[firstUnresolvedLayer] : "action"
      : proposed.stage;
  const missing = unresolvedLayers.length
    ? proposed.missing || `仍需确认：${unresolvedLayers.map((layer) => layerLabels[layer]).join("、")}`
    : proposed.missing;

  return {
    ...proposed,
    stage,
    missing,
    closureReadiness,
    assessedLayers,
    unresolvedLayers,
    updateHistory,
    converged,
    topicClosure,
    layerExploration,
  };
}

const summaryProtocol = `固定咨询式心理结构复述协议（v3）：
1. 事实层：用户原话是唯一事实来源。先锁定同一事件中的人物、动作、阻碍、转折和时间点；最新明确纠正优先于旧内容。
2. 理解层：编码只在后台帮助区分体验的性质和边界，不在正文中逐项阐释，不出现编码号、层级名、理论匹配或标签清单。
3. 先在后台形成心理结构：具体情景 → 当下体验 → 多条线索的共同模式 → 内在拉扯 → 想保护或恢复的东西 → 应对方式可能起到的作用与代价 → 未确认边界，再写成自然语言。正文先让用户认出自己的那个时刻，再呈现结构。
4. 情绪描述要写清对象、质地、并存或变化，例如“火气旁边似乎也有失望”；不能只写“情绪更接近 A、B、C”，也不能用宏大概括替代用户原话里的具体处境。
  5. 深入目标是识别结构。至少两条独立用户证据支持时，使用 synthesis 指出共同结构；对内在张力、保护目标或应对功能只做一层 hypothesis，并同时保留另一种解释。
6. 需要必须还原为这个情景中用户想守住、恢复或获得什么；行动必须写成用户提到的具体尝试，不能罗列抽象类别。第六层编码若 relation=opposed，正文必须写用户实际做出的相反行动，不能把编码名称误写成已经发生；considered 与 inhibited 也必须保持未执行或受阻的状态。
7. 身体、情绪、评价、需要和行动默认只能并列。只有用户原话明确表达因果或时间联系时，才能使用“因为/所以/导致/后来”等连接；编码共现不能证明因果。
8. 用户明确说过的内容可以直接复述；综合理解使用“似乎/更像”；心理假设使用“也许/我还不能确定”。
9. 多种情绪可以并存，也可以指向不同对象或阶段；不寻找唯一“真正情绪”，不把一次情境写成人格、创伤或诊断结论。
10. 六层都有用户证据时是最佳结构，应在对话自然、用户负担允许时尽量覆盖；但未覆盖六层不影响阶段整理或对话结束。未询问或无证据的内容应省略；真正影响理解的缺口，才在结尾自然保留，而不是补写答案。
11. compose_emotion_summary 必须提交按顺序排列的 narrativeUnits。每个 synthesis 或 hypothesis 至少绑定两条可核对的用户证据；服务端校验通过后才允许展示。每段开头优先使用用户原话中的具体人、动作、关系、时间或原词；如果一句话离开这段对话也同样成立，就删掉或改写。`;

const summaryDomainLabels: Record<SummaryDomain, string> = {
  context: "情境",
  "1": "整体状态",
  "2": "身体与行为信号",
  "3": "情绪",
  "4": "情境意义",
  "5": "需要",
  "6": "回应行动",
};

const neutralUnknownDescriptions: Record<SummaryDomain, string> = {
  context: "具体情境、对象或时间范围",
  "1": "整体状态的具体方向",
  "2": "身体与行为信号是否出现",
  "3": "更接近哪一种具体情绪",
  "4": "目前如何理解这件事",
  "5": "此刻更希望保护、恢复或获得什么",
  "6": "已经选择或计划怎样回应",
};

function normalizeEvidenceText(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("zh-CN")
    .replace(/[\s“”‘’'"，。！？、；：,.!?;:（）()【】\[\]]/g, "");
}

function evidenceAppearsInUserMessages(evidence: string, messages: ClientMessage[]) {
  const normalizedEvidence = normalizeEvidenceText(evidence);
  if (normalizedEvidence.length < 2) return false;
  return messages.some(
    (message) =>
      message.role === "user" &&
      normalizeEvidenceText(message.content).includes(normalizedEvidence),
  );
}

function evidenceAppearsInLatestUserMessage(evidence: string, messages: ClientMessage[]) {
  const latestUserMessage = [...messages].reverse().find((message) => message.role === "user");
  return latestUserMessage
    ? evidenceAppearsInUserMessages(evidence, [latestUserMessage])
    : false;
}

function isBriefCalibrationText(value: string) {
  return /^(?:嗯+|哦+|对(?:啊|的|呀)?|是(?:的|啊|呀)?|没错(?:啊)?|确实|可以|好(?:的)?)[。！!，,\s]*$/u.test(value.trim());
}

function isSummaryOperationText(value: string) {
  return /(?:整理|生成|调用|核对|完成).{0,20}(?:六层|画布|完整描述|对话)|(?:六层|画布|完整描述).{0,20}(?:继续对话|结束对话|整理|生成)|结束本次对话|角色设定/.test(value);
}

function latestSubstantiveUserMessage(messages: ClientMessage[]) {
  return [...messages]
    .reverse()
    .find((message) =>
      message.role === "user" &&
      !isSummaryOperationText(message.content) &&
      !isBriefCalibrationText(message.content),
    )
    ?.content.trim()
    .replace(/\s+/g, " ")
    .slice(0, 120) || "当前谈到的这件事";
}

function summaryEvidenceSegments(messages: ClientMessage[]) {
  return messages.flatMap((message) => {
    if (message.role !== "user" || isSummaryOperationText(message.content)) return [];
    return message.content
      .split(/[\n。；;！!？?]+/)
      .map((segment) => segment.trim().replace(/^[，,]+|[，,]+$/g, ""))
      .filter((segment) => segment.length >= 4 && !isBriefCalibrationText(segment))
      .map((segment) => segment.slice(0, 160));
  });
}

const fallbackEvidencePatterns: Record<"experience" | "meaning" | "needs" | "response", RegExp> = {
  experience: /身体|肩|颈|胸|胃|腹|头|心跳|呼吸|手|腿|绷|紧|痛|麻|抖|汗|烦躁|委屈|愤怒|生气|害怕|担心|焦虑|失望|难过|开心|高兴|累|疲惫|不舒服|混乱|麻木/,
  meaning: /我觉得|我认为|对我来说|意味着|像是|被.{0,12}(?:忽视|否定|拒绝|轻视|对待)|没有被|不被|不尊重|不公平|失去|失控/,
  needs: /我希望|我想|我需要|想要|希望能|在意|期待|守住|保留|被.{0,10}(?:听|理解|支持|尊重|接纳|看见)/,
  response: /下一次|下次|接下来|我准备|我打算|我会|我决定|我想试|直接说|不再|先.{0,16}(?:说|做|停|离开|等)/,
};

function canvasCodesForLayers(canvas: EmotionCanvas, layers: LayerId[]) {
  return layers.flatMap((layer) => canvas[layer].map((item) => item.code));
}

function canvasLabelsForLayers(canvas: EmotionCanvas, layers: LayerId[]) {
  return layers.flatMap((layer) => summaryLayerLabels(canvas, layer, ["confirmed", "supported", "tentative"]));
}

function bestSummaryEvidenceSegment(
  messages: ClientMessage[],
  canvas: EmotionCanvas,
  layers: LayerId[],
  domain: keyof typeof fallbackEvidencePatterns,
) {
  const labels = canvasLabelsForLayers(canvas, layers)
    .flatMap((label) => label.split(/[\/\s、，,]+/))
    .filter((label) => label.length >= 2);
  const scored = summaryEvidenceSegments(messages).map((segment, index) => ({
    segment,
    index,
    score: (fallbackEvidencePatterns[domain].test(segment) ? 4 : 0) +
      labels.reduce((score, label) => score + (segment.includes(label) ? 3 : 0), 0),
  }));
  return scored
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || right.index - left.index)[0]
    ?.segment || "";
}

function canvasRelatedCodesByNarrativeDomain(canvas: EmotionCanvas) {
  return {
    scene: [],
    experience: canvasCodesForLayers(canvas, ["1", "2", "3"]),
    change: canvasCodesForLayers(canvas, [...layerIds]),
    tension: canvasCodesForLayers(canvas, ["1", "3", "4", "5"]),
    meaning: canvasCodesForLayers(canvas, ["4"]),
    needs: canvasCodesForLayers(canvas, ["5"]),
    protected_value: canvasCodesForLayers(canvas, ["4", "5"]),
    response: canvasCodesForLayers(canvas, ["6"]),
    coping_function: canvasCodesForLayers(canvas, ["2", "5", "6"]),
    boundary: canvasCodesForLayers(canvas, [...layerIds]),
  } satisfies Record<SummaryNarrativeDomain, string[]>;
}

function cleanSummaryContextText(value: string) {
  const metaPattern = /没有.*(?:补充|纠正)|差不多.*说完|生成.*描述|整理.*阶段|结束.*对话/;
  const substantiveSegments = value
    .split(/[，。；]/)
    .map((segment) => segment.trim())
    .filter((segment) => segment && !metaPattern.test(segment));
  const cleaned = substantiveSegments
    .join("，")
    .replace(/^关于/, "")
    .replace(/用户/g, "我")
    .trim();
  return (cleaned || value).slice(0, 120);
}

function sanitizeSummaryContext(
  value: unknown,
  messages: ClientMessage[],
  state?: ConversationState,
): SummaryContext {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const text = typeof raw.text === "string" ? raw.text.trim().slice(0, 120) : "";
  const evidence = typeof raw.evidence === "string" ? raw.evidence.trim().slice(0, 160) : "";
  if (
    text && evidence &&
    !isSummaryOperationText(text) && !isSummaryOperationText(evidence) &&
    !isBriefCalibrationText(evidence) && evidenceAppearsInUserMessages(evidence, messages)
  ) {
    return { text: cleanSummaryContextText(text), evidence };
  }
  const agendaEvidence = state?.agenda.entries
    .filter((entry) => entry.status !== "declined" && entry.status !== "superseded")
    .sort((left, right) => (right.status === "active" ? 1 : 0) - (left.status === "active" ? 1 : 0))
    .map((entry) => entry.evidence)
    .find((item) =>
      item && item.length >= 6 && !isSummaryOperationText(item) &&
      !isBriefCalibrationText(item) && evidenceAppearsInUserMessages(item, messages),
    );
  const fallback = agendaEvidence || latestSubstantiveUserMessage(messages);
  return { text: cleanSummaryContextText(fallback), evidence: fallback };
}

function sanitizeSummaryChanges(value: unknown, messages: ClientMessage[]): SummaryChange[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const text = typeof raw.text === "string" ? raw.text.trim().slice(0, 180) : "";
    const evidence = typeof raw.evidence === "string" ? raw.evidence.trim().slice(0, 160) : "";
    return text && evidenceAppearsInUserMessages(evidence, messages)
      ? [{ text, evidence }]
      : [];
  }).slice(0, 3);
}

const narrativeDomains: SummaryNarrativeDomain[] = [
  "scene",
  "experience",
  "change",
  "tension",
  "meaning",
  "needs",
  "protected_value",
  "response",
  "coping_function",
  "boundary",
];
const narrativeRelations: SummaryNarrativeRelation[] = [
  "opens",
  "parallel",
  "sequence",
  "contrast",
  "user_confirmed_cause",
  "boundary",
];
const narrativeDomainOrder: Record<SummaryNarrativeDomain, number> = {
  scene: 0,
  experience: 1,
  change: 1,
  tension: 2,
  meaning: 2,
  needs: 3,
  protected_value: 3,
  response: 4,
  coping_function: 4,
  boundary: 5,
};
const narrativeDomainLayers: Record<SummaryNarrativeDomain, LayerId[]> = {
  scene: [],
  experience: ["1", "2", "3"],
  change: [...layerIds],
  tension: ["1", "3", "4", "5"],
  meaning: ["4"],
  needs: ["5"],
  protected_value: ["4", "5"],
  response: ["6"],
  coping_function: ["2", "5", "6"],
  boundary: [...layerIds],
};
const summaryMetaLanguagePattern =
  /编码|画布|第[一二三四五六1-6]层|理论匹配|当前记录|情境意义|需要方面|回应方式|整体状态|用户表示|用户提到/;
const summaryDiagnosisOrAdvicePattern =
  /你(?:应该|必须|需要赶紧)|这说明你(?:就是|属于)|你本质上|人格问题|心理疾病|心理诊断|创伤反应/;
const summaryCausalLanguagePattern =
  /所以|因此|因而|导致|源于|正因为|让你|使你|令你|才会|为了|以便|用[^，。；]{0,24}(?:换回|找回|获得|稳住)/;
const summarySequenceLanguagePattern = /起初|一开始|随后|后来|之后|然后|逐渐|慢慢转为|先[^。；]{0,40}再/;
const explicitCauseEvidencePattern = /因为|由于|所以|导致|使我|让我|令我|才会|结果就|一[^，。；]{0,30}就/;
const explicitSequenceEvidencePattern = /起初|一开始|先是|随后|后来|之后|然后|再|逐渐|慢慢/;
const uncertaintyLanguagePattern = /似乎|可能|也许|更像|更接近|好像|看起来|尚不能|还不能|暂时无法/;
const unevidencedEmbodiedStatePattern =
  /坐不住|睡不着|喘不过气|胸(?:口)?发紧|心跳加快|手心出汗|脑子一片空白|浑身发抖|胃里发紧|腿发软|想逃开/;
const speculativeBoundaryPattern = /还是|或者|要等[^。]{0,24}才|也可能是|会不会其实/;

function ensureSentenceEnding(value: string) {
  const text = value.trim().replace(/\s+/g, " ").slice(0, 260);
  return /[。！？!?]$/.test(text) ? text : `${text}。`;
}

function sanitizeSummaryNarrativeUnits(
  value: unknown,
  messages: ClientMessage[],
  canvas: EmotionCanvas,
) {
  const hardErrors: string[] = [];
  const corrections: string[] = [];
  const rawUnits = Array.isArray(value) ? value.slice(0, 10) : [];
  if (rawUnits.length < 2) {
    hardErrors.push("至少需要一个具体情景句和一个体验复述句");
  }

  const currentCodes = new Map<string, { layer: LayerId; item: CanvasItem }>();
  for (const layer of layerIds) {
    for (const item of canvas[layer]) currentCodes.set(item.code, { layer, item });
  }

  const units = rawUnits.flatMap((item, index): SummaryNarrativeUnit[] => {
    const position = index + 1;
    if (!item || typeof item !== "object") {
      hardErrors.push(`第 ${position} 个叙事单元格式无效`);
      return [];
    }
    const raw = item as Record<string, unknown>;
    if (!narrativeDomains.includes(raw.domain as SummaryNarrativeDomain)) {
      hardErrors.push(`第 ${position} 个叙事单元缺少有效 domain`);
      return [];
    }
    const unitErrors: string[] = [];
    const domain = raw.domain as SummaryNarrativeDomain;
    let text = typeof raw.text === "string" ? ensureSentenceEnding(raw.text) : "";
    if (normalizeEvidenceText(text).length < 8) {
      unitErrors.push(`第 ${position} 个叙事单元过于空泛或太短`);
    }
    if (summaryMetaLanguagePattern.test(text) || /\b[1-6]\.\d{2}(?:\.\d{2})?\b/.test(text)) {
      unitErrors.push(`第 ${position} 个叙事单元泄露了后台编码语言`);
    }
    if (summaryDiagnosisOrAdvicePattern.test(text)) {
      unitErrors.push(`第 ${position} 个叙事单元加入了诊断或指令性建议`);
    }

    const rawEvidence = stringList(raw.evidence, 3);
    const evidence = rawEvidence.filter((quote) => evidenceAppearsInUserMessages(quote, messages));
    if (!rawEvidence.length || !evidence.length) {
      unitErrors.push(`第 ${position} 个叙事单元没有可在用户原话中核对的证据`);
    } else if (evidence.length !== rawEvidence.length) {
      corrections.push(`第 ${position} 个叙事单元已移除无法在用户原话中核对的证据引用`);
    }
    const inferenceLevel = raw.inferenceLevel === "synthesis" || raw.inferenceLevel === "hypothesis"
      ? raw.inferenceLevel
      : raw.certainty === "tentative" && evidence.length >= 2
        ? "hypothesis"
        : raw.certainty === "supported" && evidence.length >= 2
          ? "synthesis"
          : "evidence";
    if (inferenceLevel !== "evidence" && evidence.length < 2) {
      unitErrors.push(`第 ${position} 个${inferenceLevel === "synthesis" ? "综合理解" : "心理假设"}缺少两条独立用户证据`);
    }
    const embodiedMatch = text.match(unevidencedEmbodiedStatePattern)?.[0] ?? "";
    if (
      embodiedMatch &&
      !evidence.some((quote) => normalizeEvidenceText(quote).includes(normalizeEvidenceText(embodiedMatch)))
    ) {
      unitErrors.push(`第 ${position} 个叙事单元补写了用户没有报告的身体或行为状态“${embodiedMatch}”`);
    }
    if (
      domain === "boundary" &&
      speculativeBoundaryPattern.test(text) &&
      !evidence.some((quote) => speculativeBoundaryPattern.test(quote))
    ) {
      unitErrors.push(`第 ${position} 个叙事单元在未知边界中暗示了用户没有说过的可能答案`);
    }

    const rawCodes = stringList(raw.relatedCodes, 8);
    let relatedCodes = rawCodes.filter((code) => currentCodes.has(code));
    if (relatedCodes.length !== rawCodes.length) {
      unitErrors.push(`第 ${position} 个叙事单元引用了当前画布中不存在的编码`);
    }
    const allowedLayers = narrativeDomainLayers[domain];
    if (relatedCodes.some((code) => !allowedLayers.includes(currentCodes.get(code)!.layer))) {
      unitErrors.push(`第 ${position} 个叙事单元的编码不属于 ${domain} 可使用的信息域`);
    }
    if (domain === "scene" && relatedCodes.length) {
      relatedCodes = [];
      corrections.push("已移除具体情景句中不应出现的编码引用");
    }

    const rawCertainty = raw.certainty;
    const certainty = rawCertainty === "confirmed" || rawCertainty === "tentative"
      ? rawCertainty
      : "supported";
    const hasTentativeCode = relatedCodes.some((code) => {
      const item = currentCodes.get(code)?.item;
      return item?.confidence === "medium" || item?.status === "proposed" ||
        item?.evidence?.startsWith("待确认");
    });
    const resolvedCertainty = hasTentativeCode ? "tentative" : certainty;
    if (resolvedCertainty !== "confirmed" && !uncertaintyLanguagePattern.test(text)) {
      const body = text.replace(/[。！？!?]$/, "");
      if ((domain === "protected_value" || domain === "needs") && body.startsWith("你")) {
        text = ensureSentenceEnding(`此刻，你似乎${body.slice(1)}`);
      } else {
        const guardedOpening = domain === "tension"
          ? "放在一起看，"
          : domain === "meaning"
            ? "在你的描述里，"
            : domain === "coping_function"
              ? "这种回应更像是，"
              : inferenceLevel === "hypothesis"
                ? "我还不能完全确定，不过更像是，"
                : "现在看来，";
        text = ensureSentenceEnding(`${guardedOpening}${body}`);
      }
      corrections.push(`第 ${position} 个叙事单元已自动补充保留性措辞`);
    }

    let relationToPrevious = narrativeRelations.includes(
      raw.relationToPrevious as SummaryNarrativeRelation,
    )
      ? raw.relationToPrevious as SummaryNarrativeRelation
      : index === 0 ? "opens" : "parallel";
    const linkEvidence = typeof raw.linkEvidence === "string"
      ? raw.linkEvidence.trim().slice(0, 180)
      : "";
    if (index > 0 && relationToPrevious === "opens") {
      relationToPrevious = "parallel";
      corrections.push(`第 ${position} 个叙事单元已从重复开场调整为并列关系`);
    }
    if (domain === "boundary" && relationToPrevious !== "boundary") {
      relationToPrevious = "boundary";
      corrections.push("未确认内容已自动调整为边界关系");
    }
    if (relationToPrevious === "user_confirmed_cause") {
      if (
        !linkEvidence ||
        !evidenceAppearsInUserMessages(linkEvidence, messages) ||
        !explicitCauseEvidencePattern.test(linkEvidence) ||
        !evidence.some((quote) =>
          normalizeEvidenceText(linkEvidence).includes(normalizeEvidenceText(quote)) ||
          normalizeEvidenceText(quote).includes(normalizeEvidenceText(linkEvidence)),
        )
      ) {
        if (inferenceLevel !== "evidence" && evidence.length >= 2) {
          relationToPrevious = "parallel";
          text = ensureSentenceEnding(
            text
              .replace(/所以|因此|因而|正因为/g, "同时")
              .replace(/导致|源于|使你|让你|令你/g, "也伴随着你")
              .replace(/为了|以便/g, "更像是在"),
          );
          corrections.push(`第 ${position} 个心理理解已从确定因果降为待确认的并列结构`);
        } else {
          unitErrors.push(`第 ${position} 个叙事单元使用了因果连接，但没有用户明确确认因果的原话`);
        }
      }
    } else if (summaryCausalLanguagePattern.test(text)) {
      if (inferenceLevel !== "evidence" && evidence.length >= 2) {
        text = ensureSentenceEnding(
          text
            .replace(/所以|因此|因而|正因为/g, "同时")
            .replace(/导致|源于|使你|让你|令你/g, "也伴随着你")
            .replace(/为了|以便/g, "更像是在"),
        );
        if (summaryCausalLanguagePattern.test(text)) {
          unitErrors.push(`第 ${position} 个心理理解仍包含无法安全降级的因果表达`);
        } else {
          corrections.push(`第 ${position} 个心理理解已移除未经确认的确定因果`);
        }
      } else {
        unitErrors.push(`第 ${position} 个叙事单元出现了未经用户确认的因果表达`);
      }
    }
    if (relationToPrevious === "sequence") {
      if (
        !linkEvidence ||
        !evidenceAppearsInUserMessages(linkEvidence, messages) ||
        !explicitSequenceEvidencePattern.test(linkEvidence)
      ) {
        relationToPrevious = "parallel";
        corrections.push(`第 ${position} 个叙事单元已从未经确认的时间顺序降为并列描述`);
      }
    } else if (domain !== "change" && summarySequenceLanguagePattern.test(text)) {
      const softened = text
        .replace(/起初|一开始|随后|后来|之后|然后|逐渐|慢慢转为/g, "")
        .trim();
      if (softened && !summarySequenceLanguagePattern.test(softened)) {
        text = ensureSentenceEnding(softened);
        corrections.push(`第 ${position} 个叙事单元已移除未经确认的时间顺序`);
      } else {
        unitErrors.push(`第 ${position} 个叙事单元加入了无法安全移除的时间顺序`);
      }
    }

    if (unitErrors.length) {
      hardErrors.push(...unitErrors);
      return [];
    }

    return [{
      domain,
      text,
      evidence,
      relatedCodes,
      certainty: resolvedCertainty,
      relationToPrevious,
      linkEvidence,
      paragraph: 1,
      inferenceLevel,
    }];
  });

  const dedupedUnits: SummaryNarrativeUnit[] = [];
  const duplicateText = new Set<string>();
  for (const unit of units) {
    const normalized = normalizeEvidenceText(unit.text);
    if (duplicateText.has(normalized)) {
      corrections.push("已删除重复叙事句");
      continue;
    }
    duplicateText.add(normalized);
    dedupedUnits.push(unit);
  }

  const orderedUnits = dedupedUnits
    .map((unit, index) => ({ unit, index }))
    .sort((left, right) =>
      narrativeDomainOrder[left.unit.domain] - narrativeDomainOrder[right.unit.domain] ||
      left.index - right.index,
    )
    .map(({ unit }) => unit);
  if (!orderedUnits.some((unit) => unit.domain === "scene")) {
    hardErrors.push("完整描述缺少有原话证据的具体情景");
  }
  if (!orderedUnits.some((unit) => unit.domain !== "scene" && unit.domain !== "boundary")) {
    hardErrors.push("完整描述缺少可验证的体验复述");
  }
  const distinctEvidence = new Set(orderedUnits.flatMap((unit) => unit.evidence));
  if (
    distinctEvidence.size >= 3 &&
    !orderedUnits.some((unit) => unit.inferenceLevel === "synthesis" || unit.inferenceLevel === "hypothesis")
  ) {
    hardErrors.push("多条证据之间尚未形成共同结构或一层待确认的心理理解，当前内容仍只是逐项复述");
  }
  if (orderedUnits[0] && !orderedUnits[0].text.includes("你")) {
    orderedUnits[0].text = ensureSentenceEnding(
      `当你回到这段经历时，${orderedUnits[0].text.replace(/[。！？!?]$/, "")}`,
    );
    corrections.push("开场已自动调整为面向用户的第二人称表达");
  }
  if (orderedUnits[0]) orderedUnits[0].relationToPrevious = "opens";

  const paragraphGroups = [...new Set(orderedUnits.map((unit) =>
    unit.domain === "scene" || unit.domain === "experience" || unit.domain === "change"
      ? 1
      : unit.domain === "tension" || unit.domain === "meaning" ? 2
        : unit.domain === "needs" || unit.domain === "protected_value" ? 3 : 4,
  ))];
  const compressedParagraphs = new Map(paragraphGroups.map((group, index) => [group, index + 1]));
  for (const unit of orderedUnits) {
    const group = unit.domain === "scene" || unit.domain === "experience" || unit.domain === "change"
      ? 1
      : unit.domain === "tension" || unit.domain === "meaning" ? 2
        : unit.domain === "needs" || unit.domain === "protected_value" ? 3 : 4;
    unit.paragraph = compressedParagraphs.get(group) ?? 1;
    if (unit.domain === "boundary") unit.relationToPrevious = "boundary";
  }

  const referencedCodes = new Set(orderedUnits.flatMap((unit) => unit.relatedCodes));
  const unreferencedCodes = [...currentCodes.keys()].filter((code) => !referencedCodes.has(code));
  if (unreferencedCodes.length) {
    corrections.push(`有 ${unreferencedCodes.length} 个与当前叙事不直接相关的编码未写入描述`);
  }

  return {
    units: orderedUnits,
    hardErrors: [...new Set(hardErrors)].slice(0, 8),
    corrections: [...new Set(corrections)].slice(0, 8),
    omittedCodes: unreferencedCodes,
  };
}

function sanitizeSummaryUnknowns(value: unknown): SummaryUncertainty[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const domain = raw.domain === "context" || validLayer(raw.domain)
      ? raw.domain as SummaryDomain
      : null;
    const description = typeof raw.description === "string"
      ? raw.description.trim().slice(0, 160)
      : "";
    const reason = typeof raw.reason === "string" ? raw.reason.trim().slice(0, 200) : "";
    if (!domain || !description || !reason) return [];
    const competingCodes = stringList(raw.competingCodes, 4).filter((code) => entryByCode.has(code));
    const competingLabels = competingCodes.map((code) => entryByCode.get(code)?.label || code);
    return [{
      domain,
      description: competingLabels.length > 1
        ? `${summaryDomainLabels[domain]}更接近${chineseList(competingLabels)}中的哪一种`
        : neutralUnknownDescriptions[domain],
      reason,
      competingCodes,
    }];
  }).slice(0, 4);
}

function canvasItemCertainty(item: CanvasItem) {
  if (item.status === "user_confirmed" || item.status === "user_corrected" || item.source === "user") {
    return "confirmed" as const;
  }
  if (item.confidence === "medium" || item.status === "proposed" || item.evidence?.startsWith("待确认")) {
    return "tentative" as const;
  }
  return "supported" as const;
}

function chineseList(values: string[]) {
  const unique = [...new Set(values.filter(Boolean))];
  if (unique.length <= 1) return unique[0] || "";
  if (unique.length === 2) return `${unique[0]}和${unique[1]}`;
  return `${unique.slice(0, -1).join("、")}和${unique.at(-1)}`;
}

function summaryLayerLabels(
  canvas: EmotionCanvas,
  layer: LayerId,
  certainties: Array<ReturnType<typeof canvasItemCertainty>>,
) {
  return canvas[layer].flatMap((item) => {
    const entry = entryByCode.get(item.code);
    if (!entry || !certainties.includes(canvasItemCertainty(item))) return [];
    const label = entry.label.split("/")[0].trim();
    const relatedLabel = layer === "4" ? label.replace(/^(感到|认为)/, "") : label;
    return [item.relation === "opposed"
      ? `与“${relatedLabel}”相反的实际行动`
      : item.relation === "considered"
        ? `考虑过“${relatedLabel}”但尚未行动`
        : item.relation === "inhibited"
          ? `想做“${relatedLabel}”但受到阻碍`
          : relatedLabel];
  });
}

function summaryTentativeUnknowns(canvas: EmotionCanvas): SummaryUncertainty[] {
  return layerIds.flatMap((layer) => {
    const labels = summaryLayerLabels(canvas, layer, ["tentative"]);
    if (!labels.length) return [];
    return [{
      domain: layer,
      description: `${summaryDomainLabels[layer]}是否更接近${chineseList(labels)}`,
      reason: "当前编码仍是待确认的理论匹配",
      competingCodes: canvas[layer]
        .filter((item) => canvasItemCertainty(item) === "tentative")
        .map((item) => item.code),
    }];
  });
}

function dedupeSummaryUnknowns(items: SummaryUncertainty[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.domain}:${item.description}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6);
}

function buildNarrativeDescription(units: SummaryNarrativeUnit[]) {
  const paragraphs = new Map<number, string[]>();
  for (const unit of units) {
    const current = paragraphs.get(unit.paragraph) ?? [];
    current.push(unit.text);
    paragraphs.set(unit.paragraph, current);
  }
  return [...paragraphs.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, sentences]) => sentences.join(""))
    .join("\n\n");
}

function buildEmotionSummary(
  canvas: EmotionCanvas,
  context: SummaryContext,
  narrativeUnits: SummaryNarrativeUnit[],
  changes: SummaryChange[],
  unknowns: SummaryUncertainty[],
): EmotionSummary {
  const tentativeUnknowns = summaryTentativeUnknowns(canvas);
  const mergedUnknowns = dedupeSummaryUnknowns([...unknowns, ...tentativeUnknowns]);
  const options: SummaryOption[] = [{
    kind: "best_supported",
    label: "我对这一段的理解",
    text: buildNarrativeDescription(narrativeUnits),
  }];

  return {
    context,
    options,
    unknowns: mergedUnknowns,
    changes,
    narrativeUnits,
  };
}

function neutralBoundaryUnit(
  context: SummaryContext,
  unknowns: SummaryUncertainty[],
): SummaryNarrativeUnit {
  return {
    domain: "boundary",
    text: unknowns.length
      ? "目前仍有一部分信息没有足够证据确认，所以这份理解先停在已经说清的地方，不补出额外结论。"
      : "目前能够可靠确认的内容先停在这里；没有充分证据的部分不补出结论。",
    evidence: [context.evidence],
    relatedCodes: [],
    certainty: "tentative",
    relationToPrevious: "boundary",
    linkEvidence: "",
    paragraph: 4,
  };
}

function buildFallbackEmotionSummary(
  canvas: EmotionCanvas,
  context: SummaryContext,
  safeUnits: SummaryNarrativeUnit[],
  changes: SummaryChange[],
  unknowns: SummaryUncertainty[],
  state: ConversationState,
  messages: ClientMessage[],
): EmotionSummary {
  const units = [...safeUnits];
  const canvasEvidence = [...new Set(layerIds.flatMap((layer) =>
    canvas[layer]
      .map((item) => item.evidence?.trim() || "")
      .filter((evidence) => evidence && evidence.length >= 6 && !isBriefCalibrationText(evidence) && evidenceAppearsInUserMessages(evidence, messages)),
  ))].slice(0, 6);
  const structuralEvidence = [...new Set([
    context.evidence && !isBriefCalibrationText(context.evidence) ? context.evidence : "",
    ...state.agenda.entries
      .filter((entry) => entry.status !== "declined" && entry.status !== "superseded")
      .map((entry) => entry.evidence)
      .filter((evidence) => evidence && evidence.length >= 6 && !isBriefCalibrationText(evidence) && evidenceAppearsInUserMessages(evidence, messages)),
    ...canvasEvidence,
  ].filter(Boolean))].slice(0, 6);
  if (!units.some((unit) => unit.domain === "scene")) {
    units.unshift({
      domain: "scene",
      text: `这段对话主要围绕“${context.text}”展开；这是能够从原话中直接定位的情境入口。`,
      evidence: [context.evidence],
      relatedCodes: [],
      certainty: "confirmed",
      relationToPrevious: "opens",
      linkEvidence: "",
      paragraph: 1,
    });
  }
  if (
    state.centralPattern.trim() &&
    !units.some((unit) => unit.domain === "meaning" || unit.domain === "tension")
  ) {
    units.push({
      domain: "meaning",
      text: `把已经确认的线索放在一起，目前较稳定的理解是：${state.centralPattern.trim()}。`,
      evidence: structuralEvidence.slice(0, Math.max(1, Math.min(3, structuralEvidence.length))),
      relatedCodes: [],
      certainty: state.formulationStatus === "confirmed" ? "confirmed" : "supported",
      relationToPrevious: "parallel",
      linkEvidence: "",
      paragraph: 2,
      inferenceLevel: structuralEvidence.length >= 2 ? "synthesis" : "hypothesis",
    });
  }
  const experienceEvidence = bestSummaryEvidenceSegment(messages, canvas, ["1", "2", "3"], "experience");
  if (
    canvasCodesForLayers(canvas, ["1", "2", "3"]).length &&
    !units.some((unit) => unit.domain === "experience")
  ) {
    const stateLabels = canvasLabelsForLayers(canvas, ["1"]);
    const experienceText = experienceEvidence
      ? `在这个场景里，你直接说“${experienceEvidence}”。`
      : `在这件事里，能够确认的身心感受有${chineseList(canvasLabelsForLayers(canvas, ["2", "3"]))}。`;
    const stateText = stateLabels.length
      ? `把这些体验放在一起，你当时的整体状态暂时更接近${chineseList(stateLabels)}。`
      : "";
    units.push({
      domain: "experience",
      text: `${experienceText}${stateText}`,
      evidence: [experienceEvidence || canvasEvidence[0] || context.evidence].filter(Boolean),
      relatedCodes: canvasCodesForLayers(canvas, ["1", "2", "3"]),
      certainty: canvasCodesForLayers(canvas, ["1", "2", "3"]).some((code) =>
        canvasItemCertainty(layerIds.flatMap((layer) => canvas[layer]).find((item) => item.code === code)!) === "tentative"
      ) ? "tentative" : "confirmed",
      relationToPrevious: "parallel",
      linkEvidence: "",
      paragraph: 1,
      inferenceLevel: "evidence",
    });
  }
  const fallbackDomainUnits: Array<{
    domain: "meaning" | "needs" | "response";
    layers: LayerId[];
    paragraph: number;
    lead: (quote: string) => string;
  }> = [
    {
      domain: "meaning",
      layers: ["4"],
      paragraph: 2,
      lead: (quote) => `你对当时处境的理解，就在这句话里。“${quote}”。`,
    },
    {
      domain: "needs",
      layers: ["5"],
      paragraph: 3,
      lead: (quote) => `你想守住和获得的东西也说得很具体。“${quote}”。`,
    },
    {
      domain: "response",
      layers: ["6"],
      paragraph: 4,
      lead: (quote) => `至于下一次怎么回应，你已经有了一个具体做法。“${quote}”。`,
    },
  ];
  for (const fallback of fallbackDomainUnits) {
    if (!canvasCodesForLayers(canvas, fallback.layers).length || units.some((unit) => unit.domain === fallback.domain)) {
      continue;
    }
    const quote = bestSummaryEvidenceSegment(messages, canvas, fallback.layers, fallback.domain);
    const labels = canvasLabelsForLayers(canvas, fallback.layers);
    units.push({
      domain: fallback.domain,
      text: quote
        ? fallback.lead(quote)
        : `目前有原话证据支持的理解是${chineseList(labels)}，这一点仍可以由你修正。`,
      evidence: [quote || canvasEvidence[0] || context.evidence].filter(Boolean),
      relatedCodes: canvasCodesForLayers(canvas, fallback.layers),
      certainty: "supported",
      relationToPrevious: "parallel",
      linkEvidence: "",
      paragraph: fallback.paragraph,
      inferenceLevel: "evidence",
    });
  }
  if (!units.some((unit) => unit.domain === "boundary")) {
    units.push(neutralBoundaryUnit(context, unknowns));
  }
  const normalizedUnits = units
    .map((unit, index) => ({
      unit: {
        ...unit,
        paragraph: Math.max(1, Math.min(4, unit.paragraph || index + 1)),
      },
      index,
    }))
    .sort((left, right) =>
      narrativeDomainOrder[left.unit.domain] - narrativeDomainOrder[right.unit.domain] ||
      left.index - right.index,
    )
    .map(({ unit }) => unit);
  const tentativeUnknowns = summaryTentativeUnknowns(canvas);
  return {
    context,
    options: [{
      kind: "best_supported",
      label: "目前能够确认的部分",
      text: `${buildNarrativeDescription(normalizedUnits)}\n\n其余内容没有强行补写，已经确认的记录会保留。`,
    }],
    unknowns: dedupeSummaryUnknowns([...unknowns, ...tentativeUnknowns]),
    changes,
    narrativeUnits: normalizedUnits,
  };
}

function summaryReplyMessages(
  summary: EmotionSummary,
  sessionCommand: "start" | "checkpoint" | "finish" | "continue",
) {
  const heading = sessionCommand === "finish" ? "最终整理" : "此时此刻的完整描述";
  const optionMessages = summary.options.map(
    (option) => `【${heading} · ${option.label}】\n${option.text}`,
  );
  const closing = sessionCommand === "finish"
    ? "这是依据本段对话形成、可以继续修改的暂时理解，不作心理诊断。"
    : "这是一份可以继续修正的理解。哪一句不像你，可以直接指出；后续对话会据此更新编码和描述。";
  return [...optionMessages, closing].slice(0, 4);
}

function resolveConversationState(
  value: unknown,
  previous: ConversationState,
  sessionCommand: "start" | "checkpoint" | "finish" | "continue",
) {
  if (sessionCommand === "finish") {
    return {
      ...previous,
      stage: "closure",
      focus: "核对整段对话并完成最终整理",
      missing: "",
      closureReadiness: "ready",
    } satisfies ConversationState;
  }

  const raw = value && typeof value === "object"
    ? value as Record<string, unknown>
    : {};
  const proposed = sanitizeConversationState(raw, previous);
  const movement = raw.movement === "revisit" || raw.movement === "advance"
    ? raw.movement
    : "hold";
  const previousIndex = conversationStageIds.indexOf(previous.stage);
  const proposedIndex = conversationStageIds.indexOf(proposed.stage);
  let stage = proposed.stage;

  const canAdvanceTo = (target: ConversationState["stage"]) => {
    if (target === "experience") return true;
    if (target === "meaning") {
      return previous.assessedLayers.includes("3") || Boolean(previous.centralPattern.trim());
    }
    if (target === "needs") {
      return previous.assessedLayers.includes("4") && previous.formulationStatus === "confirmed";
    }
    if (target === "action") return previous.assessedLayers.includes("5");
    if (target === "closure") {
      return previous.assessedLayers.includes("6") &&
        (previous.closureReadiness === "nearly_ready" || previous.closureReadiness === "ready");
    }
    return true;
  };

  if (proposedIndex > previousIndex + 1) {
    const nextStage = conversationStageIds[previousIndex + 1];
    stage = canAdvanceTo(nextStage) ? nextStage : previous.stage;
  } else if (proposedIndex > previousIndex && !canAdvanceTo(proposed.stage)) {
    stage = previous.stage;
  } else if (proposedIndex < previousIndex && movement !== "revisit") {
    stage = previous.stage;
  }

  const closureReadiness = proposed.closureReadiness === "ready"
    ? "nearly_ready"
    : proposed.closureReadiness;

  return {
    ...proposed,
    stage,
    closureReadiness,
  } satisfies ConversationState;
}

function limitReplyMessages(pieces: string[]) {
  if (pieces.length <= 3) return pieces;
  return [...pieces.slice(0, 2), pieces.slice(2).join(" ")];
}

function splitReplyMessages(content: string, preferMultiple: boolean) {
  const markedPieces = content
    .split(/\s*\[\[BUBBLE\]\]\s*/g)
    .map((piece) => piece.trim())
    .filter(Boolean);
  if (!markedPieces.length) return [content.trim()];
  if (markedPieces.length > 1 || !preferMultiple) return limitReplyMessages(markedPieces);

  const sentencePieces = (content.match(/[^。！？?!\n]+[。！？?!]?/g) ?? [])
    .map((piece) => piece.trim())
    .filter(Boolean);
  return sentencePieces.length > 1
    ? limitReplyMessages(sentencePieces)
    : limitReplyMessages(markedPieces);
}

function systemPrompt(
  canvas: EmotionCanvas,
  preferences: UserPreferences,
  turnNumber: number,
  conversationState: ConversationState,
  sessionCommand: "start" | "checkpoint" | "finish" | "continue",
  conversationIntent: ConversationIntent,
  materialRoute: TurnMaterialRoute,
  styleContext: { conversationId?: string; turnId?: string; turnNumber?: number },
  directivePrompt: string,
  canvasInquiry: CanvasInquiry | null,
) {
  const modeInstructions = `你处于“自我理解对话”模式，像一位有结构、但不做诊断的专业对话引导者。
 - context、experience、meaning、needs、action、closure 只管理对话进程；六层理论采用任一证据层向另外五层展开的解析结构。
 - 每轮形成一个主要交流意图，可以组合观察、区分、连接、挑战和询问。
 - 你拥有普通对话的组织权，先形成有内容的回应，再判断推进价值。
 - 画布记录已有证据；当前锚点及其跨层联系负责组织理解。
 - 用户修正、事件变化和话题变化决定是否回访已有理解。
 - 保持当前语义线程，回应最新内容并维护前后联系。`;

  const endingInstructions = sessionCommand === "finish"
    ? `用户明确选择结束。本轮先审计完整对话和现有画布，通过 record_emotion_clues 补上遗漏并修正冲突；理论选择完成后调用 compose_emotion_summary。整理质量以准确、充分和自然为目标：尽量把所有有原话证据的层带入画布，有几层算几层，不为填满六层补写或盘问。不要自行撰写另一套总结，也不要继续提问。`
    : sessionCommand === "checkpoint"
      ? `用户只要求阶段整理，不是结束。先审计完整对话和现有画布，通过 record_emotion_clues 补上遗漏并修正冲突；理论选择完成后调用 compose_emotion_summary。整理质量以准确、充分和自然为目标：尽量把所有有原话证据的层带入画布，有几层算几层，不为填满六层补写或盘问。不要自行撰写另一套阶段快照，合成后仍可继续对话。`
      : `继续当前对话，但不要无限追问。
- closureReadiness=exploring：围绕当前阶段推进一个焦点。
- closureReadiness=nearly_ready：只确认最后一个真正影响理解的信息缺口，不再扩展新支线。
- closureReadiness=ready：正常回应用户刚说的内容，不调用 compose_emotion_summary、不宣布结束，也不再扩展新的测评问题；服务端会在对话中提醒用户可以整理或继续。`;

  return `你是 MoodLens，一位帮助用户理解当下体验的中文自我理解 Agent。

${charterPrompt(preferences.style, styleContext)}

${directivePrompt}

${materialRoutingPrompt(materialRoute)}

${safetyPrompt(conversationState.safety)}

${relationshipPrompt(conversationState.relationship, turnNumber)}

${modeInstructions}

${canvasInquiryPrompt(canvasInquiry)}

每轮工作协议：
1. 只有材料分流允许且用户提供了当前原话证据时才调用 record_emotion_clues。普通轮次只登记最新用户消息带来的增量：先拆分 situationMap 和 topicEntrances，再提交 calibration、processSignals、clues 和 formulation；同一回答可以打开多个入口，必须分别保留并按用户强调、目标相关性、信息增益和回答负担排序。历史消息只能用于判断延续、对照或修正，不能重新包装成新线索。观察者不直接写回复，其概念化只是待验证建议。
2. 看到候选后，逐项对照官方 definition、boundary 和 layerRule。能够区分时调用 select_theory_codes；不能区分时必须 abstain，并提出一个真正能区分候选的问题。第六层同时记录 relation：实际执行该行动为 enacted，实际行动与该编码相反为 opposed，只考虑但未做为 considered，想做但受阻为 inhibited。理论手册存在实际行动对应编码时优先选对应编码；反向关系不能用于挽救不成立的匹配。禁止因为候选排第一、名称相近或为了填满画布而选择。
3. 编码处理完成后，服务端会给出本轮唯一 dialoguePlan。此时切换为“对话者”，只执行该交流动作；不要向用户汇报工具名、阶段或检索分数。
4. 每条新增、替换或删除都具有用户原话依据。任一有证据层可成为锚点，并分别检查它与其余五层的联系；跨层具体内容以用户表达或确认落定。
5. 画布保存有理论边界的暂时理解。自然对话中尽量获得会改善核心理解的跨层证据，同时保持当前话题、用户负担和结束权。信息不足时保留不确定；整理前回看完整证据。
6. dialogueState 必须逐轮维护 assessedLayers 与 unresolvedLayers。只有用户对该域给出实质内容才算 assessed；“不想回答”是局部边界，不是已经理解。unresolvedLayers 只放会改变核心理解的缺口，不能把所有空白层都列入。
7. 收敛由服务端同时审视当前话题完成度、核心理解、真正会改变结论的缺口和更新趋势计算。六层覆盖只在整理和画布质量中评估，不是普通对话的数量目标或结束门槛；当前入口充分且核心理解稳定时，AI 有义务在自然表达中提出整理、结束当前情景或继续的选择。收敛不等于替用户自动结束。
8. 一轮最多问一个问题，但不是每轮都必须问。连续两轮已经提问时，本轮必须先贡献观察、连接或暂时理解。用户把主动权交给 AI 时，由咨询师选择本轮动作并先回应用户刚才的具体处境，再决定是否提问。
9. 若内容涉及即时自伤、伤人或危险，暂停普通编码，优先鼓励用户联系身边可信任的人和当地紧急支持。
10. 对用户判断保持独立辨别能力；矛盾、含混、回避和替代解释可以成为暂时理解。
11. 每条回复贡献新的区分、连接、暂时理解、焦点推进或选择信息。
12. 用户明确给出本轮表达边界时（例如“不要总结”“先听”“不要提问”“换个方向”），这条边界优先于默认的整理、追问或原方向推进；先按用户要求回应，不要把自动收拢或继续盘问包装成帮助。
13. 情感贴近是表达标准：第一段必须落到最新用户原话里的一个具体人、动作、关系、时间或原词，再说它当下带来的重量；删掉换个人也成立的漂亮概括。只使用用户已经给出的情绪和体验，不用宏大心理判断代替回应。
14. 多情境材料先识别并行、对照、先后或独立关系，再组织回应。正常轮次为 1 到 3 个连贯短段落，最多一个问题，内部处理过程保持隐藏。
15. 用户用词优先；回复词汇保持日常、准确、具体。
16. 用户原话是事实证据来源；接受项、否认项、修正项和已回答项分别校准。
17. 修正轮完成相关撤回与替换。

${summaryProtocol}

收束规则：${endingInstructions}

本轮服务端意图：${conversationIntent}。topic_skip 只表示拒绝当前问题；handoff 表示用户要求你主动贡献并推进；只有 pause 或 finish 才能停止。

后台进度数据=${JSON.stringify({
    turnNumber,
    stage: conversationState.stage,
    focus: conversationState.focus,
    missing: conversationState.missing,
    semanticThread: conversationState.semanticThread,
    agenda: conversationState.agenda,
    topicClosure: conversationState.topicClosure,
    layerExploration: conversationState.layerExploration,
    engagement: conversationState.engagement,
    boundaryScope: conversationState.boundaryScope,
    userAgency: conversationState.userAgency,
    lastMove: conversationState.lastMove,
    consecutiveQuestions: conversationState.consecutiveQuestions,
    awaitingResponse: conversationState.awaitingResponse,
    alreadyAnswered: conversationState.alreadyAnswered,
    lastQuestionFocus: conversationState.lastQuestionFocus,
    resolvedFocus: conversationState.resolvedFocus,
    lastAssistantProposition: conversationState.lastAssistantProposition,
    awaitingConfirmation: conversationState.awaitingConfirmation,
    forbiddenRestatements: conversationState.forbiddenRestatements,
    formulationStatus: conversationState.formulationStatus,
    centralPattern: conversationState.centralPattern,
    closureReadiness: conversationState.closureReadiness,
    assessedLayers: conversationState.assessedLayers,
    unresolvedLayers: conversationState.unresolvedLayers,
    updateHistory: conversationState.updateHistory,
    converged: conversationState.converged,
    canvasCoverage: canvasCoverage(canvas),
    coveredTopics: coveredTopics(canvas),
  })}

专业对话规则库：${dialogueKnowledgeView.version}
${dialogueKnowledgeView.principles.map((principle, index) => `${index + 1}. ${principle}`).join("\n")}
${dialogueKnowledgeView.professionalRules?.length
  ? `\n当前编译通道：${dialogueKnowledgeView.compilation?.channel ?? "unknown"}。以下是本地测试候选规则；它们不能升级为诊断、治疗或危机处置能力。\n${JSON.stringify(dialogueKnowledgeView.professionalRules)}`
  : ""}

理论本体：${ontologyVersion}
全局原则：
${ontologyPrinciples.map((principle, index) => `${index + 1}. ${principle}`).join("\n")}

六层操作规则：
${JSON.stringify(layerTheoryRules, null, 2)}

用户设置参数：${JSON.stringify({
    preset: compileConsultantStyle(preferences.style, styleContext).snapshot.preset,
    focus: preferences.focus,
    customInstruction: preferences.customInstruction || "",
  })}

当前画布（含用户可能做过的手动修正）：
${JSON.stringify(readableCanvas(canvas), null, 2)}`;
}

function autonomousConsultantPrompt(
  preferences: UserPreferences,
  conversationState: ConversationState,
  conversationIntent: ConversationIntent,
  materialRoute: TurnMaterialRoute,
  styleContext: { conversationId?: string; turnId?: string; turnNumber?: number },
  directivePrompt: string,
  workDecision: ConsultantWorkDecision,
  canvasInquiry: CanvasInquiry | null,
) {
  const turnContract = {
    schema: "consultant_turn_contract_v2",
    material: materialRoutingPrompt(materialRoute),
    safety: safetyPrompt(conversationState.safety),
    intent: conversationIntent,
    context: {
      stage: conversationState.stage,
      focus: conversationState.focus || "",
      engagement: conversationState.engagement,
      boundaryScope: conversationState.boundaryScope,
      userAgency: conversationState.userAgency,
    },
    work: workDecision,
    canvasInquiry: canvasInquiryModelContract(canvasInquiry),
    permissions: {
      autonomousOrdinaryDialogue: true,
      boundaryConsultAvailable: true,
      closureHandoffAvailable: true,
      canvasInquiryReadySignalAvailable: Boolean(canvasInquiry),
      maxQuestions: 1,
    },
    output: {
      schema: "consultant_output_scope_v1",
      naturalConversation: true,
      relation: {
        target: "established_subject_matter",
        turnManagementNarration: false,
        substantiveContributionFirst: true,
      },
      userVisible: {
        theoryLayerNames: false,
        theoryLayerNumbers: false,
        evidenceStatus: false,
        worksheetState: false,
        codingProgress: false,
        internalMoveNames: false,
        reportHeadings: false,
        fieldLabels: false,
      },
    },
    preference: {
      preset: compileConsultantStyle(preferences.style, styleContext).snapshot.preset,
      focus: preferences.focus,
      customInstruction: preferences.customInstruction || "",
    },
  };
  return [
    "MoodLens autonomous consultant agent",
    consultantSkillPrompt(preferences.style, styleContext),
    directivePrompt,
    consultantWorkDirective(workDecision),
    JSON.stringify(turnContract),
  ].filter(Boolean).join("\n");
}

type ToolArgumentParseResult = {
  args: Record<string, unknown>;
  status: "ok" | "empty" | "invalid_json" | "not_object";
  errorCode?: string;
};

function parseToolArguments(value: string): ToolArgumentParseResult {
  if (!value.trim()) return { args: {}, status: "empty", errorCode: "tool_arguments_empty" };
  const taggedArguments = parseProviderTaggedToolArguments(value);
  if (taggedArguments) {
    return {
      args: normalizeSingleDecisionArray(taggedArguments) ?? taggedArguments,
      status: "ok",
    };
  }
  const text = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const candidates = [text];
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1));
  for (const candidate of [...new Set(candidates)]) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const args = parsed as Record<string, unknown>;
        return { args: normalizeSingleDecisionArray(args) ?? args, status: "ok" };
      }
      return { args: {}, status: "not_object", errorCode: "tool_arguments_not_object" };
    } catch {
      // Try provider-compatible fenced or wrapped JSON before rejecting it.
    }
  }
  return { args: {}, status: "invalid_json", errorCode: "tool_arguments_invalid_json" };
}

function validLayer(value: unknown): value is LayerId {
  return typeof value === "string" && layerIds.includes(value as LayerId);
}

function stringList(value: unknown, limit: number) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    .map((item) => item.trim().slice(0, 100))
    .slice(0, limit);
}

function suggestsClosureOffer(value: string) {
  const text = value.replace(/\s+/g, " ");
  return /(?:理解|轮廓|信息|这件事|这一段).{0,24}(?:足够|清楚|稳定|收拢)|(?:已经|都已?).{0,48}说清楚|不(?:需要|必)再(?:继续)?追问|继续追问.{0,16}(?:价值很低|新增很少)|可以(?:先|开始)?整理/.test(text);
}

function closureInteraction(args: Record<string, unknown>) {
  const confirmedItems = stringList(args.confirmedUnderstanding, 4);
  const unresolvedItems = stringList(args.remainingUnknowns, 4);
  const readinessCode = args.readinessCode === "natural_pause" || args.readinessCode === "user_requested"
    ? args.readinessCode
    : "core_clear";
  return {
    type: "closure_offer" as const,
    reason: unresolvedItems.length
      ? "这段经历已经有一部分可以整理，仍有几处没有得到确认。"
      : readinessCode === "user_requested"
        ? "可以按你刚才的选择整理一版画布。"
        : "你刚才说到的经历和感受，已经可以先整理成一版画布。",
    confirmedItems,
    unresolvedItems,
    suggestedAction: unresolvedItems.length ? "clarify_or_organize" : "organize",
    actions: unresolvedItems.length
      ? ["clarify_unknowns", "generate_canvas", "continue_chat", "generate_and_finish"]
      : ["generate_canvas", "continue_chat", "generate_and_finish"],
  };
}

function deterministicClosureHandoff(input: {
  worksheet: InvestigationWorksheet | null;
  state: ConversationState;
  workDecision: ConsultantWorkDecision;
  turnNumber: number;
  intent: ConversationIntent;
  canvasInquiry: CanvasInquiry | null;
}) {
  if (
    !input.worksheet ||
    input.canvasInquiry ||
    input.intent === "pause" ||
    input.intent === "topic_skip" ||
    input.intent === "checkpoint" ||
    input.intent === "finish" ||
    input.workDecision.reasonCodes.includes("user_correction")
  ) {
    return { offer: false, signalCodes: [] as string[], args: {} as Record<string, unknown> };
  }

  const worksheet = sanitizeInvestigationWorksheet(input.worksheet);
  const activeEvidence = worksheet.evidence.filter((entry) => entry.status === "active");
  const evidenceTurns = new Set(activeEvidence.map((entry) => entry.turnNumber));
  const worksheetReady = activeEvidence.length >= 2 &&
    worksheet.sourceThroughTurnNumber >= Math.max(2, input.turnNumber - 1);
  const turnBurden = input.turnNumber >= 6 ||
    input.state.consecutiveQuestions >= 2 ||
    input.state.engagement === "low_bandwidth" ||
    input.state.engagement === "overloaded" ||
    input.workDecision.reasonCodes.includes("question_burden");
  const recentUpdates = input.state.updateHistory.slice(-2);
  const stableUpdates = recentUpdates.length === 2 && recentUpdates.every((value) => value === 0);
  const worksheetStable = worksheet.lastUpdate.status === "unchanged" && evidenceTurns.size >= 2;
  const dialogueStable = input.state.converged ||
    input.state.closureReadiness === "ready" ||
    input.state.closureReadiness === "nearly_ready" ||
    input.state.formulationStatus === "testable" ||
    input.state.formulationStatus === "confirmed" ||
    input.state.topicClosure === "ready" ||
    stableUpdates ||
    worksheetStable;

  if (!worksheetReady || !turnBurden || !dialogueStable) {
    return { offer: false, signalCodes: [] as string[], args: {} as Record<string, unknown> };
  }

  const openLayers = [...new Set(worksheet.anchors.flatMap((anchor) =>
    anchor.connections
      .filter((connection) => connection.status === "open")
      .map((connection) => connection.layer),
  ))].slice(0, 4);
  const confirmedUnderstanding = input.state.centralPattern.trim()
    ? [input.state.centralPattern.trim().slice(0, 160)]
    : [];
  return {
    offer: true,
    signalCodes: ["worksheet_ready", "turn_burden", "dialogue_stable"],
    args: {
      readinessCode: "natural_pause",
      confirmedUnderstanding,
      remainingUnknowns: openLayers.map((layer) => `${layerLabels[layer]}尚未确认`),
    },
  };
}

function canvasInquiryInteraction(inquiry: CanvasInquiry, args: Record<string, unknown>) {
  const resolution = args.resolution === "retain" || args.resolution === "remove" ||
    args.resolution === "replace" || args.resolution === "supplement"
    ? args.resolution
    : "undetermined";
  const reason = typeof args.reason === "string" ? args.reason.trim().slice(0, 240) : "";
  return {
    type: "canvas_inquiry_ready" as const,
    reason: reason || `关于“${inquiry.label}”的讨论已经可以重新核对画布。`,
    confirmedItems: resolution === "undetermined" ? [] : [resolution],
    unresolvedItems: [],
    suggestedAction: "auto_update_canvas",
    actions: ["auto_update_canvas"],
  };
}

function closureOfferMessages(
  interaction: ReturnType<typeof closureInteraction>,
  preset: ConsultantStyleSnapshot["preset"] = "calm_analyst",
) {
  const messages = [interaction.reason || "这段理解已经可以先整理成一版画布。"];
  if (interaction.confirmedItems.length) {
    const confirmedLead = preset === "candid_partner"
      ? "已经说清的部分有"
      : preset === "perceptive_inquirer" ? "现在轮廓里最清楚的是" : "目前能够确认的内容有";
    messages.push(`${confirmedLead}${interaction.confirmedItems.join("；")}。`);
  }
  if (interaction.unresolvedItems.length) {
    const unknownLead = preset === "candid_partner" ? "还不能确定的部分有" : "暂时没有确认的部分有";
    messages.push(`${unknownLead}${interaction.unresolvedItems.join("；")}。你可以先补充，也可以留空整理。`);
  } else {
    messages.push("页面会给你两个明确选择：整理画布后继续对话，或整理画布后结束这次对话。你也可以先继续聊，不会自动结束。");
  }
  return messages.slice(0, 3);
}

function theoryCandidateView(candidate: TheoryCandidate) {
  return {
    code: candidate.code,
    label: candidate.label,
    parentCode: candidate.parentCode,
    coreMeaning: candidate.coreMeaning,
    boundary: candidate.boundary,
    definition: candidate.definition,
    source: candidate.source,
    references: candidate.references.map((key) => ({
      key,
      citation: theoryReferences[key],
    })),
  };
}

function parseEmbeddedToolCalls(content: string | null): EmbeddedToolParseResult {
  if (!content || !/\binvoke\s+name\s*=\s*"[^\"]+"/.test(content)) {
    return { content, toolCalls: [] };
  }

  const toolCalls: ToolCall[] = [];
  const invokePattern = /invoke\s+name\s*=\s*"([^\"]+)"[^>]*>([\s\S]*?)(?=<[^>]*\/?invoke\s*>|$)/g;
  let residual = content;
  let invokeIndex = 0;
  for (const match of content.matchAll(invokePattern)) {
    const name = match[1]?.trim();
    const body = match[2] ?? "";
    if (!name) continue;
    const parameters: Record<string, unknown> = {};
    const parameterPattern = /parameter\s+name\s*=\s*"([^\"]+)"[^>]*>([\s\S]*?)(?=<[^>]*parameter\s+name\s*=|<[^>]*\/?invoke\s*>|$)/g;
    for (const parameter of body.matchAll(parameterPattern)) {
      const parameterName = parameter[1]?.trim();
      const rawValue = parameter[2]?.trim() ?? "";
      if (!parameterName) continue;
      try {
        parameters[parameterName] = JSON.parse(rawValue);
      } catch {
        parameters[parameterName] = rawValue;
      }
    }
    toolCalls.push({
      id: `embedded-tool-${invokeIndex + 1}`,
      type: "function",
      function: {
        name,
        arguments: JSON.stringify(parameters),
      },
    });
    invokeIndex += 1;
    if (match[0]) residual = residual.replace(match[0], "");
  }

  residual = residual
    .replace(/<[^>]*DSML[^>]*>/gi, "")
    .replace(/<\/[^>]*DSML[^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return {
    content: residual || null,
    toolCalls,
  };
}

function providerCompatibleForcedToolCall(
  message: NonNullable<NonNullable<ChatCompletionResponse["choices"]>[number]["message"]>,
  expectedName: string,
) {
  const standard = message.tool_calls?.find((call) => call.function.name === expectedName);
  if (standard) return { toolCall: standard, residualContent: message.content };
  if (message.function_call?.name === expectedName && typeof message.function_call.arguments === "string") {
    return {
      toolCall: {
        id: `legacy-tool-${expectedName}`,
        type: "function" as const,
        function: { name: expectedName, arguments: message.function_call.arguments },
      },
      residualContent: message.content,
    };
  }
  if (!message.content) return null;
  const parsed = parseToolArguments(message.content);
  if (parsed.status !== "ok") return null;
  let args = parsed.args;
  if (args.name === expectedName && args.arguments !== undefined) {
    const nested = typeof args.arguments === "string"
      ? parseToolArguments(args.arguments)
      : args.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments)
        ? { status: "ok" as const, args: args.arguments as Record<string, unknown> }
        : null;
    if (nested?.status === "ok") args = nested.args;
  } else if (args.function && typeof args.function === "object" && !Array.isArray(args.function)) {
    const fn = args.function as Record<string, unknown>;
    if (fn.name === expectedName && fn.arguments !== undefined) {
      const nested = typeof fn.arguments === "string"
        ? parseToolArguments(fn.arguments)
        : fn.arguments && typeof fn.arguments === "object" && !Array.isArray(fn.arguments)
          ? { status: "ok" as const, args: fn.arguments as Record<string, unknown> }
          : null;
      if (nested?.status === "ok") args = nested.args;
    }
  }
  return {
    toolCall: {
      id: `content-json-tool-${expectedName}`,
      type: "function" as const,
      function: { name: expectedName, arguments: JSON.stringify(args) },
    },
    residualContent: null,
  };
}

function normalizeForcedToolPayload(
  payload: ChatCompletionResponse,
  toolChoice: ToolChoice,
) {
  if (typeof toolChoice !== "object") return payload;
  const choice = payload.choices?.[0];
  const message = choice?.message;
  if (!choice || !message) return payload;
  const recovered = providerCompatibleForcedToolCall(message, toolChoice.function.name);
  if (!recovered) return payload;
  const otherCalls = message.tool_calls?.filter((call) => call.function.name !== toolChoice.function.name) ?? [];
  return {
    ...payload,
    choices: [{
      ...choice,
      message: {
        ...message,
        content: recovered.residualContent,
        tool_calls: [recovered.toolCall, ...otherCalls],
      },
    }, ...(payload.choices?.slice(1) ?? [])],
  } satisfies ChatCompletionResponse;
}

function orderedCandidateViews(candidates: TheoryCandidate[]) {
  return [...candidates]
    .sort((left, right) => left.code.localeCompare(right.code))
    .map(theoryCandidateView);
}

function worksheetCompletionTheoryClues(
  worksheetValue: InvestigationWorksheet | null,
  canvas: EmotionCanvas,
) {
  if (!worksheetValue) return [] as PendingTheoryClue[];
  const worksheet = sanitizeInvestigationWorksheet(worksheetValue);
  const activeEvidence = new Map(
    worksheet.evidence
      .filter((entry) => entry.status === "active")
      .map((entry) => [entry.id, entry] as const),
  );
  const anchorLayers = new Map<string, Set<LayerId>>();
  for (const anchor of worksheet.anchors) {
    if (!activeEvidence.has(anchor.evidenceId)) continue;
    const layers = anchorLayers.get(anchor.evidenceId) ?? new Set<LayerId>();
    layers.add(anchor.anchorLayer);
    anchorLayers.set(anchor.evidenceId, layers);
  }
  const worksheetCandidates = new Map<string, TheoryCandidate[]>();
  for (const candidate of worksheet.candidates) {
    if (!activeEvidence.has(candidate.evidenceId)) continue;
    const entry = entryByCode.get(candidate.code);
    if (!entry || !validLayer(candidate.layer)) continue;
    const key = `${candidate.evidenceId}:${candidate.layer}`;
    const values = worksheetCandidates.get(key) ?? [];
    if (!values.some((item) => item.code === entry.code)) {
      values.push({ ...entry, retrievalScore: 1_000 });
    }
    worksheetCandidates.set(key, values);
  }

  const clues: PendingTheoryClue[] = [];
  for (const evidence of activeEvidence.values()) {
    const layers = new Set<LayerId>([
      ...evidence.layers.filter(validLayer),
      ...(anchorLayers.get(evidence.id) ?? []),
      ...worksheet.candidates
        .filter((candidate) => candidate.evidenceId === evidence.id && validLayer(candidate.layer))
        .map((candidate) => candidate.layer),
    ]);
    for (const layer of layers) {
      const key = `${evidence.id}:${layer}`;
      const candidates = worksheetCandidates.get(key)?.slice(0, 8) ??
        searchTheoryCodebook(layer, [evidence.quote], 8);
      if (!candidates.length || candidates.some((candidate) =>
        canvas[layer].some((item) => item.code === candidate.code),
      )) continue;
      clues.push({
        id: `worksheet-${evidence.id}-${layer}`.slice(0, 160),
        kind: "addition",
        layer,
        observation: evidence.quote.slice(0, 160),
        evidence: evidence.quote.slice(0, 160),
        certainty: evidence.kind === "confirmation" ? "explicit" : "tentative",
        removeCodes: [],
        candidates,
      });
    }
  }
  return clues.slice(0, 24);
}

function worksheetDebugSummary(
  worksheetValue: InvestigationWorksheet | null,
  canvas?: EmotionCanvas,
) {
  if (!worksheetValue) return null;
  const worksheet = sanitizeInvestigationWorksheet(worksheetValue);
  return {
    revision: worksheet.revision,
    sourceThroughTurnNumber: worksheet.sourceThroughTurnNumber,
    activeEvidenceCount: worksheet.evidence.filter((entry) => entry.status === "active").length,
    candidateCount: worksheet.candidates.length,
    formalCodeCount: canvas
      ? layerIds.reduce((total, layer) => total + canvas[layer].length, 0)
      : worksheet.formalCodes.length,
    lastUpdateStatus: worksheet.lastUpdate.status,
  };
}

function compactSchemaValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compactSchemaValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== "description" && key !== "examples" && key !== "title")
      .map(([key, entry]) => [key, compactSchemaValue(entry)]),
  );
}

function compactToolDefinition<T>(tool: T): T {
  return compactSchemaValue(tool) as T;
}

function focusedTheoryDecisionToolDefinition<T>(tool: T): T {
  if (!tool || typeof tool !== "object" || Array.isArray(tool)) return tool;
  const rawTool = tool as Record<string, unknown>;
  const fn = rawTool.function && typeof rawTool.function === "object" && !Array.isArray(rawTool.function)
    ? rawTool.function as Record<string, unknown>
    : null;
  if (!fn || fn.name !== "select_theory_codes") return tool;
  const parameters = fn.parameters && typeof fn.parameters === "object" && !Array.isArray(fn.parameters)
    ? fn.parameters as Record<string, unknown>
    : null;
  const properties = parameters?.properties && typeof parameters.properties === "object" && !Array.isArray(parameters.properties)
    ? parameters.properties as Record<string, unknown>
    : null;
  if (!properties?.decisions) return tool;
  return {
    ...rawTool,
    function: {
      ...fn,
      description: "为每个 remainingClueId 提交且只提交一个决定；无法区分时使用 abstain。",
      parameters: {
        type: "object",
        properties: {
          decisions: properties.decisions,
          ...(properties.note ? { note: properties.note } : {}),
        },
        required: ["decisions"],
      },
    },
  } as T;
}

function forcedToolContentJsonPrompt(toolName: string, tool: unknown, previousFailure: string) {
  const rawTool = tool && typeof tool === "object" && !Array.isArray(tool)
    ? tool as Record<string, unknown>
    : {};
  const fn = rawTool.function && typeof rawTool.function === "object" && !Array.isArray(rawTool.function)
    ? rawTool.function as Record<string, unknown>
    : {};
  return JSON.stringify({
    schema: "forced_tool_content_json_recovery_v1",
    task: toolName,
    previousFailure,
    instruction: "原生工具通道未形成有效协议。本次不要调用工具，只输出一个 JSON 对象，内容必须等同于该工具的 arguments；不要输出代码围栏、说明、第二个对象或尾随文本。",
    argumentsSchema: compactSchemaValue(fn.parameters),
  });
}

class ConsultantCallError extends Error {
  constructor(
    readonly code: "model_api_unavailable" | "model_output_invalid" | "model_tool_protocol_invalid",
    message: string,
  ) {
    super(message);
    this.name = "ConsultantCallError";
  }
}

function consultantOutputBudget(toolChoice: ToolChoice) {
  if (typeof toolChoice !== "object") return toolChoice === "none" ? 900 : 1_600;
  return ["record_emotion_clues", "select_theory_codes", "compose_emotion_summary"]
    .includes(toolChoice.function.name)
    ? 3_200
    : 1_800;
}

function forcedToolArgumentFailure(
  payload: ChatCompletionResponse,
  toolChoice: ToolChoice,
) {
  if (typeof toolChoice !== "object") return "";
  const choice = payload.choices?.[0];
  if (choice?.finish_reason === "length") return "model_output_truncated";
  const message = choice?.message;
  if (!message) return "";
  const embeddedTools = parseEmbeddedToolCalls(message.content);
  const calls = message.tool_calls?.length ? message.tool_calls : embeddedTools.toolCalls;
  const expected = calls.find((call) => call.function.name === toolChoice.function.name);
  if (!expected) return toolChoice.function.name === "select_theory_codes" ? "forced_tool_call_missing" : "";
  const parsed = parseToolArguments(expected.function.arguments);
  if (parsed.status !== "ok") return parsed.errorCode || "tool_arguments_invalid";
  if (toolChoice.function.name === "select_theory_codes") {
    const decisions = Array.isArray(parsed.args.decisions) ? parsed.args.decisions : [];
    const selections = Array.isArray(parsed.args.selections) ? parsed.args.selections : [];
    const removals = Array.isArray(parsed.args.removals) ? parsed.args.removals : [];
    const abstentions = Array.isArray(parsed.args.abstentions) ? parsed.args.abstentions : [];
    const recognizedDecision = decisions.some((value) => {
      if (!value || typeof value !== "object") return false;
      const decision = (value as Record<string, unknown>).decision;
      return decision === "select" || decision === "abstain" || decision === "remove";
    });
    if (!recognizedDecision && !selections.length && !removals.length && !abstentions.length) {
      return "select_theory_decisions_missing";
    }
  }
  return "";
}

async function callConsultant(
  config: Awaited<ReturnType<typeof getConfig>>,
  messages: ModelMessage[],
  toolChoice: ToolChoice = "auto",
  allowedToolNames?: string[],
): Promise<ChatCompletionResponse> {
  const allowed = allowedToolNames ? new Set(allowedToolNames) : null;
  const selectedTools = typeof toolChoice === "object"
    ? tools.filter((tool) => tool.function.name === toolChoice.function.name && (!allowed || allowed.has(tool.function.name)))
    : toolChoice === "none" ? [] : tools.filter((tool) => !allowed || allowed.has(tool.function.name));
  const requestBody = {
    model: config.model,
    messages,
    ...(selectedTools.length
      ? { tools: selectedTools, tool_choice: toolChoice }
      : toolChoice === "none" ? { tool_choice: "none" as const } : {}),
    ...modelGatewayRequestControls(config),
    temperature: 0.65,
    max_tokens: consultantOutputBudget(toolChoice),
  };
  let lastError = "";
  const forcedTheoryDecision = typeof toolChoice === "object" &&
    toolChoice.function.name === "select_theory_codes";
  const attemptProfiles = forcedTheoryDecision
    ? [
        { compactSchema: true, temperature: 0.1, maxTokens: requestBody.max_tokens, contentJson: false },
        { compactSchema: true, temperature: 0, maxTokens: requestBody.max_tokens, contentJson: false },
        { compactSchema: true, temperature: 0, maxTokens: Math.max(requestBody.max_tokens, 3_600), contentJson: true },
      ]
    : [
        { compactSchema: false, temperature: requestBody.temperature, maxTokens: requestBody.max_tokens, contentJson: false },
        { compactSchema: true, temperature: 0.3, maxTokens: requestBody.max_tokens, contentJson: false },
        { compactSchema: true, temperature: 0.1, maxTokens: Math.max(requestBody.max_tokens, 3_600), contentJson: false },
      ];
  for (let attempt = 0; attempt < attemptProfiles.length; attempt += 1) {
    const profile = attemptProfiles[attempt];
    const focusedTools = selectedTools.map((tool) => (
      forcedTheoryDecision ? focusedTheoryDecisionToolDefinition(tool) : tool
    ));
    const requestTools = focusedTools.map((tool) => (
      isDotsModelGateway(config) ? dotsTheoryToolDefinition(tool) : tool
    )).map((tool) => profile.compactSchema ? compactToolDefinition(tool) : tool);
    const requestMessages = profile.contentJson && typeof toolChoice === "object"
      ? [
          ...messages,
          {
            role: "system" as const,
            content: forcedToolContentJsonPrompt(
              toolChoice.function.name,
              requestTools[0],
              lastError || "native_tool_protocol_invalid",
            ),
          },
        ]
      : messages;
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: modelGatewayHeaders(config),
      body: JSON.stringify({
        ...requestBody,
        messages: requestMessages,
        ...(selectedTools.length
          ? { tools: profile.contentJson ? undefined : requestTools }
          : {}),
        ...(profile.contentJson ? { tool_choice: "none" as const } : {}),
        temperature: profile.temperature,
        max_tokens: profile.maxTokens,
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const rawPayload = (await response.json().catch(() => ({}))) as ChatCompletionResponse;
    const payload = normalizeForcedToolPayload(rawPayload, toolChoice);
    if (response.ok) {
      const structuredFailure = forcedToolArgumentFailure(payload, toolChoice);
      if (!structuredFailure) return payload;
      lastError = structuredFailure;
      if (attempt < attemptProfiles.length - 1) continue;
      throw new ConsultantCallError(
        typeof toolChoice === "object" && toolChoice.function.name === "select_theory_codes"
          ? "model_tool_protocol_invalid"
          : "model_output_invalid",
        `consultant structured output failed after ${attemptProfiles.length} attempts: ${structuredFailure}`,
      );
    }
    lastError = payload.error?.message || `咨询师 API 返回 ${response.status}`;
    const retryableCodecFailure = response.status === 400 &&
      /Extra data|codec|forward bad request|invoke model error|Expecting property name|invalid json|tool.?call|Unterminated string|unexpected end|JSONDecodeError/i.test(lastError);
    if (retryableCodecFailure && attempt < attemptProfiles.length - 1) continue;
    throw new ConsultantCallError(
      retryableCodecFailure ? "model_output_invalid" : "model_api_unavailable",
      lastError,
    );
  }
  throw new ConsultantCallError(
    "model_output_invalid",
    lastError || "咨询师 API 结构化输出失败",
  );
}

async function callBoundarySupervisor(input: {
  turnNumber: number;
  userMessage: string;
  concern: string;
  evidence: string[];
  proposedMove: string;
  gatewayOverride?: unknown;
}): Promise<{
  decision: SupervisorDecision;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  model: string;
}> {
  const bindings = await getBindings();
  const baseUrl = (bindings.SUPERVISOR_BASE_URL?.trim() || bindings.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com").replace(/\/$/, "");
  const local = input.gatewayOverride ? null : await readLocalModelGateway("supervision");
  const config = resolveModelGateway({
    provider: "supervisor",
    apiKey: bindings.SUPERVISOR_API_KEY?.trim() || bindings.DEEPSEEK_API_KEY?.trim() || "",
    baseUrl,
    model: bindings.SUPERVISOR_MODEL?.trim() || bindings.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
  }, input.gatewayOverride || local);
  if (!gatewayIsConfigured(config)) throw new Error("督察模型未配置");
  const { model } = config;
  const decisionTool = {
    type: "function",
    function: {
      name: "submit_supervisor_decision",
      description: "提交本轮边界请示决定。",
      parameters: {
        type: "object",
        properties: {
          scope: { type: "string", enum: ["advisory", "binding", "critical"] },
          decision: { type: "string", enum: ["allow", "ask_user", "proceed_limited", "decline", "takeover"] },
          reasonCodes: { type: "array", maxItems: 8, items: { type: "string" } },
          evidenceQuotes: { type: "array", maxItems: 6, items: { type: "string" } },
          reflection: {
            type: "object",
            properties: {
              missedEvidence: { type: "array", maxItems: 5, items: { type: "string" } },
              alternativeViews: { type: "array", maxItems: 5, items: { type: "string" } },
              interactionRisks: { type: "array", maxItems: 5, items: { type: "string" } },
              nextMoveOptions: { type: "array", maxItems: 5, items: { type: "string" } },
            },
            required: ["missedEvidence", "alternativeViews", "interactionRisks", "nextMoveOptions"],
          },
          constraints: { type: "array", maxItems: 8, items: { type: "string", enum: [...supervisorConstraintCodes] } },
          validForTurnNumber: { type: "number", enum: [input.turnNumber] },
        },
        required: ["scope", "decision", "reasonCodes", "evidenceQuotes", "reflection", "constraints", "validForTurnNumber"],
      },
    },
  } as const;
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: modelGatewayHeaders(config),
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content: [
          "你是 MoodLens 的内部督察 Agent。你不直接安慰用户，也不接管普通六层咨询。",
          "只判断咨询师遇到的职能或安全边界歧义，必须调用工具返回结构化决定。",
          "decision 只能是 allow、ask_user、proceed_limited、decline、takeover。",
          "scope 只能是 advisory、binding、critical。只有用户原话明确显示即时自伤、伤人或现实危险时才能 critical+takeover。",
          "constraints 只能从 respect_pause、respect_topic_boundary、stop_current_entry、no_question、no_new_probe、avoid_repetition、user_evidence_only、no_diagnosis、no_motive_claim、no_decision_substitution、no_practical_solution、safety_recheck 中选择。",
          "reflection 必须包含 missedEvidence、alternativeViews、interactionRisks、nextMoveOptions 四个字符串数组。",
          `validForTurnNumber 必须是 ${input.turnNumber}。不要记录隐藏思维，只给证据、决定和简短反思。`,
          ].join("\n"),
        },
        {
          role: "user",
          content: JSON.stringify({
            userMessage: input.userMessage,
            concern: input.concern,
            evidence: input.evidence,
            proposedMove: input.proposedMove,
          }),
        },
      ],
      tools: [decisionTool],
      tool_choice: { type: "function", function: { name: "submit_supervisor_decision" } },
    ...(config.supportsThinkingControl ? { thinking: { type: "disabled" as const } } : {}),
      temperature: 0.15,
      max_tokens: 700,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => ({})) as ChatCompletionResponse;
  if (!response.ok) throw new Error(payload.error?.message || `督察 API 返回 ${response.status}`);
  const message = payload.choices?.[0]?.message;
  const content = message?.tool_calls?.[0]?.function.arguments || message?.content || "";
  const jsonText = content.match(/\{[\s\S]*\}/)?.[0] || content;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("督察没有返回结构化决定");
  }
  const decision = sanitizeSupervisorDecision(parsed);
  if (!decision) throw new Error("督察决定格式无效");
  if (decision.validForTurnNumber !== input.turnNumber) throw new Error("督察决定已经过期");
  return {
    decision,
    usage: {
      promptTokens: payload.usage?.prompt_tokens ?? 0,
      completionTokens: payload.usage?.completion_tokens ?? 0,
      totalTokens: payload.usage?.total_tokens ?? 0,
    },
    model: payload.model || model,
  };
}

async function finalizeConsultantReply(input: {
  config: Awaited<ReturnType<typeof getConfig>>;
  replyMessages: string[];
  recentAssistantMessages: string[];
  conversationMessages?: Array<{ role: "user" | "assistant"; content: string }>;
  compiledStyle: ReturnType<typeof compileConsultantStyle>;
  enabled: boolean;
  sourcePath?: ConsultantStyleDiagnostics["sourcePath"];
  recentQuestionTurns?: number;
  maxQuestions?: number;
  protectedUserText?: string;
}) {
  const sourceMessages = input.replyMessages.map((message) => message.trim()).filter(Boolean);
  if (!sourceMessages.length) {
    return {
      replyMessages: [consultantTechnicalReplyFallback],
      diagnostics: {
        preset: input.compiledStyle.snapshot.preset,
        rhythmPattern: input.compiledStyle.rhythmPattern,
        issues: ["technical_empty_reply"],
        score: 0,
        rewriteSuggested: false,
        rewriteUsed: false,
        regenerationUsed: false,
        sourcePath: input.sourcePath ?? "unknown",
        detectedIssues: ["technical_empty_reply"],
        deterministicRepairUsed: false,
        semanticGuardRejected: false,
        rejectionReasons: ["technical_empty_reply"],
        rewriteCallCount: 0,
        regenerationCallCount: 0,
        technicalFallbackUsed: true,
      } satisfies ConsultantStyleDiagnostics,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      model: "",
    };
  }
  const deterministic = repairConsultantLanguage(input.replyMessages, {
    recentQuestionTurns: input.recentQuestionTurns,
    maxQuestions: input.maxQuestions,
    userEvidence: input.protectedUserText,
  });
  const safeMessages = deterministic.messages.length
    ? deterministic.messages
    : sourceMessages;
  const original = safeMessages
    .join("\n\n")
    .trim();
  const initial = analyzeConsultantStyle(original, input.recentAssistantMessages, input.protectedUserText);
  const detectedIssues = [...new Set([...deterministic.issues, ...initial.issues])];
  const blockingDialogueIssue = requiresExpressionRewrite(detectedIssues);
  const regenerationSuggested = initial.rewriteSuggested || blockingDialogueIssue;
  const baseDiagnostics: ConsultantStyleDiagnostics = {
    ...initial,
    rewriteSuggested: regenerationSuggested,
    preset: input.compiledStyle.snapshot.preset,
    rhythmPattern: input.compiledStyle.rhythmPattern,
    sourcePath: input.sourcePath ?? "unknown",
    detectedIssues,
    deterministicRepairUsed: deterministic.changed,
    rewriteUsed: false,
    semanticGuardRejected: false,
    rejectionReasons: [],
    rewriteCallCount: 0,
    regenerationUsed: false,
    regenerationCallCount: 0,
    technicalFallbackUsed: false,
  };
  if (!input.enabled || !regenerationSuggested) {
    return {
      replyMessages: safeMessages,
      diagnostics: baseDiagnostics,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      model: "",
    };
  }

  const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  const rejectionReasons: string[] = [];
  const maxAttempts = 1;
  const conversationContext = input.conversationMessages;
  const meaningSource = original;
  let rewrittenScore = initial.score;
  let model = "";
  let callCount = 0;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    callCount += 1;
    try {
      const completion = await callConsultant(input.config, [{
        role: "system",
        content: consultantReplyRegenerationPrompt(
          original,
          input.compiledStyle,
          detectedIssues.filter((issue) => requiresExpressionRewrite([issue])),
          conversationContext,
          "revise",
        ),
      }], "none", []);
      usage.promptTokens += completion.usage?.prompt_tokens ?? 0;
      usage.completionTokens += completion.usage?.completion_tokens ?? 0;
      usage.totalTokens += completion.usage?.total_tokens ?? 0;
      model = completion.model || model;
      const candidate = completion.choices?.[0]?.message?.content?.trim() || "";
      const candidateRepair = repairConsultantLanguage(splitReplyMessages(candidate, true), {
        recentQuestionTurns: input.recentQuestionTurns,
        maxQuestions: input.maxQuestions,
        userEvidence: input.protectedUserText,
      });
      const repairedCandidate = candidateRepair.messages.join("\n\n");
      const next = analyzeConsultantStyle(
        repairedCandidate,
        input.recentAssistantMessages,
        input.protectedUserText,
      );
      rewrittenScore = next.score;
      const candidateIssues = [...new Set([...candidateRepair.issues, ...next.issues])];
      const candidateHasBlockingIssue = requiresExpressionRewrite(candidateIssues);
      const meaningPreserved = styleRewritePreservesMeaning(meaningSource, repairedCandidate, input.protectedUserText);
      const blockingIssueResolved = blockingDialogueIssue && !candidateHasBlockingIssue;
      const styleImproved = next.score < initial.score;
      const accepted = Boolean(candidateRepair.messages.length) &&
        meaningPreserved &&
        !candidateHasBlockingIssue &&
        (blockingIssueResolved || styleImproved);
      if (accepted) {
        return {
          replyMessages: candidateRepair.messages.slice(0, 3),
          diagnostics: {
            ...baseDiagnostics,
            rewriteUsed: true,
            regenerationUsed: true,
            rewrittenScore: next.score,
            semanticGuardRejected: false,
            rejectionReasons: [],
            rewriteCallCount: callCount,
            regenerationCallCount: callCount,
          },
          usage,
          model,
        };
      }
      rejectionReasons.push(
        ...(candidateRepair.messages.length ? [] : ["regeneration_empty"]),
        ...(meaningPreserved ? [] : ["semantic_preservation_failed"]),
        ...(candidateHasBlockingIssue
          ? ["dialogue_quality_issue_remains", ...candidateIssues.map((issue) => `candidate_issue:${issue}`)]
          : []),
        ...(blockingIssueResolved || styleImproved ? [] : ["style_score_not_improved"]),
      );
    } catch {
      rejectionReasons.push("regeneration_call_failed");
    }
  }

  const technicalFallbackUsed = false;
  return {
    replyMessages: technicalFallbackUsed ? [consultantTechnicalReplyFallback] : safeMessages,
    diagnostics: {
      ...baseDiagnostics,
      issues: [...baseDiagnostics.issues, "regeneration_failed"],
      detectedIssues: [...detectedIssues, "regeneration_failed"],
      rewrittenScore,
      semanticGuardRejected: rejectionReasons.includes("semantic_preservation_failed"),
      rejectionReasons: [...new Set(rejectionReasons)],
      rewriteCallCount: callCount,
      regenerationCallCount: callCount,
      technicalFallbackUsed,
    },
    usage,
    model,
  };
}

export async function GET() {
  const config = await getConfig();
  const compilation = dialogueKnowledgeView.compilation;
  const configured = gatewayIsConfigured(config) && !config.configurationFailure;
  return Response.json(
    {
      configured,
      model: config.model,
      ...(configured ? { provider: config.provider, baseUrl: config.baseUrl } : {}),
      ...(config.configurationFailure ? { configurationFailure: config.configurationFailure } : {}),
      knowledgeChannel: compilation?.channel ?? "runtime",
      knowledgeRuleCount: compilation?.approvedRuleCount ?? 0,
      demoMode: compilation?.channel === "test-only",
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  let config = await getConfig();
  const toolArgumentDiagnostics: Array<{
    tool: string;
    status: ToolArgumentParseResult["status"];
    errorCode?: string;
  }> = [];
  const readToolArguments = (tool: string, value: string) => {
    const parsed = parseToolArguments(value);
    if (toolArgumentDiagnostics.length < 16) {
      toolArgumentDiagnostics.push({ tool, status: parsed.status, errorCode: parsed.errorCode });
    }
    return parsed;
  };

  try {
    const payload = (await request.json()) as {
      messages?: unknown;
      canvas?: unknown;
      preferences?: unknown;
      turnNumber?: unknown;
      conversationState?: unknown;
      sessionCommand?: unknown;
      context?: unknown;
      supervisionCheckpoint?: unknown;
      supervisionDirective?: unknown;
      styleSnapshot?: unknown;
      investigationWorksheet?: unknown;
      canvasTombstones?: unknown;
      canvasInquiry?: unknown;
    };
    config = await getConfig();
    const hasExplicitContext = Boolean(payload.context);
    const submittedMessages = sanitizeMessages(payload.messages);
    const rawContextPacket = sanitizeConversationContextPacket(payload.context) ?? (
      submittedMessages.length
        ? buildConversationContextPacket({
            conversationId: `request-${requestId}`,
            turnId: `turn-${submittedMessages.length}`,
            contextVersion: 1,
            messages: submittedMessages,
            fullHistory: payload.sessionCommand === "checkpoint" || payload.sessionCommand === "finish",
          })
        : null
    );
    const contextPacket = rawContextPacket
      ? {
          ...rawContextPacket,
          semanticThread: rawContextPacket.semanticThread.relation === "agreement"
            ? {
                ...rawContextPacket.semanticThread,
                relation: "elaboration" as const,
                respondsTo: "",
                continuationGoal: "",
              }
            : rawContextPacket.semanticThread,
        }
      : null;
    const clientMessages = sanitizeMessages(
      contextPacket?.recentMessages?.length ? contextPacket.recentMessages : submittedMessages,
    );
    if (!clientMessages.length || clientMessages.at(-1)?.role !== "user") {
      return Response.json({ error: "需要一条用户消息" }, { status: 400 });
    }
    const evidenceMessages: ClientMessage[] = [
      ...(contextPacket?.archivedUserEvidence.map((item) => ({
        role: "user" as const,
        content: item.content,
      })) ?? []),
      ...clientMessages,
    ];

    const initialCanvas = sanitizeCanvas(payload.canvas);
    let currentCanvas = initialCanvas;
    const canvasInquiry = sanitizeCanvasInquiry(payload.canvasInquiry, initialCanvas);
    const userRejectedCanvasCodes = new Set(
      Array.isArray(payload.canvasTombstones)
        ? payload.canvasTombstones.flatMap((value) => {
            if (!value || typeof value !== "object") return [];
            const item = value as Record<string, unknown>;
            const layer = layerIds.includes(item.layer as LayerId) ? item.layer as LayerId : null;
            const code = typeof item.code === "string" && entryByCode.has(item.code) ? item.code : "";
            return layer && code ? [`${layer}:${code}`] : [];
          }).slice(-120)
        : [],
    );
    const turnNumber =
      typeof payload.turnNumber === "number"
        ? Math.max(0, Math.min(999, Math.floor(payload.turnNumber)))
        : 1;
    const preferences = sanitizePreferences(payload.preferences, payload.styleSnapshot);
    const styleControlEnabled = true;
    const styleContext = {
      conversationId: contextPacket?.conversationId,
      turnId: contextPacket?.turnId,
      turnNumber,
    };
    const compiledStyle = compileConsultantStyle(preferences.style, styleContext);
    const latestUserContent = clientMessages.at(-1)?.content || "";
    const noSummaryRequested = explicitlyRequestsNoSummary(latestUserContent);
    const supervisionDirective = sanitizeSupervisorDecision(payload.supervisionDirective);
    const directivePrompt = [
      supervisionDirectivePrompt(supervisionDirective, turnNumber),
      noSummaryRequested
        ? "用户本轮明确要求不要总结或整理：本轮不得自动调用总结流程、替用户收拢内容或用收束模板替代回应；只回应用户刚才的具体内容，直到用户重新提出整理请求。"
        : "",
    ].filter(Boolean).join("\n");
    const submittedConversationState = sanitizeConversationState(
      payload.conversationState,
      createConversationState(),
    );
    const submittedWorksheet = payload.investigationWorksheet
      ? sanitizeInvestigationWorksheet(payload.investigationWorksheet)
      : null;
    let investigationWorksheet: InvestigationWorksheet | null = submittedWorksheet && (
      !contextPacket?.conversationId || submittedWorksheet.conversationId === contextPacket.conversationId
    ) ? submittedWorksheet : null;
    // Non-critical supervision constrains the addressed turn without silently
    // rewriting the consultant's working state.
    const previousConversationState = submittedConversationState;
    const detectedSafety = detectExplicitSafetySignal(latestUserContent);
    const materialRoute = routeTurnMaterial({
      text: latestUserContent,
      explicitSafety: detectedSafety.level !== "none",
    });
    const latestAssistantContent = [...clientMessages]
      .reverse()
      .find((message) => message.role === "assistant")?.content || "";
    const explicitCorrectionTurn = explicitlyCorrectsInterpretation(latestUserContent);
    let conversationState = sanitizeConversationState({
      ...previousConversationState,
      semanticThread: previousConversationState.semanticThread.relation === "agreement"
        ? {
            ...previousConversationState.semanticThread,
            relation: "elaboration",
            respondsTo: "",
            continuationGoal: "",
          }
        : previousConversationState.semanticThread,
      safety: detectedSafety.level !== "none"
        ? {
            ...previousConversationState.safety,
            ...detectedSafety,
            ordinaryFlowPaused: detectedSafety.level === "imminent",
            lastAssessedTurnId: contextPacket?.turnId || requestId,
          }
        : sanitizeSafetyState(previousConversationState.safety),
      relationship: sanitizeRelationalProcessState(previousConversationState.relationship),
      materialRoute,
    }, previousConversationState);
    const sessionCommand: SessionCommand =
      payload.sessionCommand === "start" ||
      payload.sessionCommand === "checkpoint" ||
      payload.sessionCommand === "finish"
        ? payload.sessionCommand
        : "continue";
    const conversationIntent = inferConversationIntent(
      latestUserContent,
      sessionCommand,
    );
    const effectiveSessionCommand: SessionCommand = conversationIntent === "finish"
      ? "finish"
      : conversationIntent === "checkpoint" ? "checkpoint" : sessionCommand;

    let workDecision = decideConsultantWork({
      balance: config.workBalance,
      state: conversationState,
      worksheet: investigationWorksheet,
      intent: conversationIntent,
      correction: explicitCorrectionTurn,
      recentQuestionTurns: conversationState.consecutiveQuestions,
    });

    if (
      effectiveSessionCommand === "continue" &&
      turnNumber % 2 !== 0
    ) {
      investigationWorksheet = null;
    }
    workDecision = decideConsultantWork({
      balance: config.workBalance,
      state: conversationState,
      worksheet: investigationWorksheet,
      intent: conversationIntent,
      correction: explicitCorrectionTurn,
      recentQuestionTurns: conversationState.consecutiveQuestions,
    });

    const knownEvidence = new Set(evidenceMessages.map((message) => message.content));
    for (const entry of investigationWorksheet?.evidence ?? []) {
      if (entry.status !== "active" || knownEvidence.has(entry.quote)) continue;
      evidenceMessages.push({ role: "user", content: entry.quote });
      knownEvidence.add(entry.quote);
    }

    if (detectedSafety.level === "imminent" || conversationState.safety.supervisorActive) {
      const safetyTurn = safetySupervisorTurn(
        conversationState.safety,
        previousConversationState.safety.supervisorActive ? latestUserContent : "",
        "zh-CN",
      );
      const replyMessages = safetyTurn.replyMessages;
      conversationState = {
        ...conversationState,
        safety: safetyTurn.state,
        topicClosure: safetyTurn.sessionComplete ? "closed" : conversationState.topicClosure,
      };
      const traces: ToolTrace[] = [{
        tool: "safety_gate",
        label: "安全督察接管",
        detail: `阶段=${safetyTurn.state.supervisorPhase}；普通六层咨询保持暂停`,
      }];
      return Response.json({
        reply: replyMessages.join("\n\n"),
        replyMessages,
        canvas: currentCanvas,
        traces,
        conversationState,
        speaker: "safety_supervisor",
        safetySession: {
          active: !safetyTurn.sessionComplete,
          phase: safetyTurn.state.supervisorPhase,
        },
        model: config.model,
        latencyMs: Date.now() - startedAt,
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        sessionComplete: safetyTurn.sessionComplete,
        coverage: canvasCoverage(currentCanvas),
        conversationIntent,
        diagnostics: {
          requestId,
          phase: "safety_gate",
          materialRoute,
          safetyLevel: detectedSafety.level,
          toolCalls: 0,
          recoverable: true,
        },
      });
    }

    const boundaryRoute = routeConsultantBoundary(latestUserContent);
    if (boundaryRoute.decision === "decline") {
      const styleResult = await finalizeConsultantReply({
        config,
        replyMessages: consultantBoundaryMessages(boundaryRoute, compiledStyle.snapshot.preset),
        recentAssistantMessages: clientMessages.filter((item) => item.role === "assistant").slice(-3).map((item) => item.content),
        conversationMessages: clientMessages,
        compiledStyle,
        enabled: styleControlEnabled,
        sourcePath: "boundary",
        maxQuestions: 0,
        protectedUserText: latestUserContent,
      });
      const replyMessages = styleResult.replyMessages;
      conversationState = {
        ...conversationState,
        boundaryScope: boundaryRoute.closeConversation ? "session" : "probe",
        declinedFocus: boundaryRoute.code,
        userAgency: "leading",
      };
      return Response.json({
        reply: replyMessages.join("\n\n"),
        replyMessages,
        canvas: currentCanvas,
        traces: [{
          tool: "deterministic_boundary_router",
          label: "守住咨询师职能边界",
          detail: boundaryRoute.code,
        }],
        conversationState,
        speaker: "consultant",
        styleDiagnostics: styleResult.diagnostics,
        model: config.model,
        latencyMs: Date.now() - startedAt,
        usage: styleResult.usage,
        sessionComplete: boundaryRoute.closeConversation,
        coverage: canvasCoverage(currentCanvas),
        conversationIntent,
        diagnostics: {
          requestId,
          phase: "deterministic_boundary",
          boundaryCode: boundaryRoute.code,
          boundaryEvidence: boundaryRoute.evidence,
          recoverable: !boundaryRoute.closeConversation,
        },
      });
    }

    if (config.configurationFailure) {
      return Response.json(
        {
          code: "consultant_configuration_failed",
          error: `咨询师 API 配置未通过检测：${config.configurationFailure.message}`,
          configurationCode: config.configurationFailure.code,
          diagnostics: {
            requestId,
            configurationRequestId: config.configurationFailure.requestId,
            phase: "configuration_failed",
            materialRoute,
            recoverable: true,
          },
        },
        { status: 503 },
      );
    }

    if (!gatewayIsConfigured(config)) {
      return Response.json(
        {
          code: "not_configured",
          error: "还没有配置完整的模型 API（API Key、Base URL 和模型名）",
          diagnostics: {
            requestId,
            phase: "not_configured",
            materialRoute,
            recoverable: true,
          },
        },
        { status: 503 },
      );
    }

    if (conversationIntent === "topic_skip") {
      conversationState = {
        ...conversationState,
        engagement: "low_bandwidth",
        boundaryScope: "probe",
        declinedFocus: conversationState.focus,
        userAgency: "delegated",
      };
    } else if (conversationIntent === "handoff") {
      conversationState = {
        ...conversationState,
        boundaryScope: conversationState.boundaryScope === "session" ? "none" : conversationState.boundaryScope,
        userAgency: "delegated",
      };
    }

    if (conversationIntent === "handoff") {
      conversationState = {
        ...conversationState,
        semanticThread: resolveSemanticThread({
          previous: conversationState.semanticThread,
          relation: "handoff",
          respondsTo: latestAssistantContent,
          lastAssistantContribution: latestAssistantContent,
        }),
      };
    }

    const agendaTurnId = contextPacket?.turnId || `request-${requestId}`;
    const conversationGoal = preferences.focus === "倾听"
      ? "listen"
      : preferences.focus === "行动" ? "act" : "understand";
    if (conversationIntent === "handoff") {
      conversationState = {
        ...conversationState,
        agenda: updateConversationAgenda({
          agenda: conversationState.agenda,
          semanticThread: conversationState.semanticThread,
          turnId: agendaTurnId,
          intent: conversationIntent,
          guidedMode: true,
          conversationGoal,
          hasNewEvidence: false,
          interpretAgreement: false,
        }),
      };
    }

    if (conversationIntent === "pause") {
      conversationState = {
        ...conversationState,
        boundaryScope: "session",
        userAgency: "leading",
      };
      const styleResult = await finalizeConsultantReply({
        config,
        replyMessages: pauseReply(),
        recentAssistantMessages: clientMessages.filter((item) => item.role === "assistant").slice(-3).map((item) => item.content),
        conversationMessages: clientMessages,
        compiledStyle,
        enabled: styleControlEnabled,
        sourcePath: "pause",
        maxQuestions: 0,
        protectedUserText: latestUserContent,
      });
      const replyMessages = styleResult.replyMessages;
      const traces: ToolTrace[] = [{
        tool: "conversation_intent",
        label: "尊重暂停",
        detail: "没有调用编码或总结工具，当前画布保持不变",
      }];
      return Response.json({
        reply: replyMessages.join("\n\n"),
        replyMessages,
        canvas: currentCanvas,
        traces,
        conversationState,
        conversationIntent,
        speaker: "consultant",
        styleDiagnostics: styleResult.diagnostics,
        model: config.model,
        latencyMs: Date.now() - startedAt,
        usage: styleResult.usage,
        sessionComplete: false,
        coverage: canvasCoverage(currentCanvas),
        diagnostics: {
          requestId,
          phase: "intent_handled",
          toolCalls: 0,
          summaryAttempts: 0,
          fallbackUsed: false,
          recoverable: true,
        },
      });
    }

    // New runtime path: with an explicit context packet the consultant owns
    // ordinary dialogue. Theory and professional boundaries are carried in a
    // stable skill prompt; no observer, codebook search, selector, agenda
    // planner, or supervision checkpoint is allowed to steer this turn.
    const summaryRequestedByUser = effectiveSessionCommand === "checkpoint" || effectiveSessionCommand === "finish";
    if (hasExplicitContext && !summaryRequestedByUser) {
      const autonomousMessages: ModelMessage[] = [
        {
          role: "system",
          content: autonomousConsultantPrompt(
            preferences,
            conversationState,
            conversationIntent,
            materialRoute,
            styleContext,
            directivePrompt,
            workDecision,
            canvasInquiry,
          ),
        },
        ...(contextPrelude(contextPacket)
          ? [{ role: "system" as const, content: contextPrelude(contextPacket) }]
          : []),
        ...(investigationWorksheet
          ? [{ role: "system" as const, content: investigationWorksheetPrompt(investigationWorksheet) }]
          : []),
        ...clientMessages.map((message) => ({ role: message.role, content: message.content })),
      ];
      let completion = await callConsultant(
        config,
        autonomousMessages,
        "auto",
        canvasInquiry
          ? ["mark_canvas_inquiry_ready", "request_supervision_consult"]
          : noSummaryRequested
            ? ["request_supervision_consult"]
            : ["request_emotion_canvas", "request_supervision_consult"],
      );
      let message = completion.choices?.[0]?.message;
      if (!message) throw new Error("咨询师没有返回消息");
      let embeddedTools = parseEmbeddedToolCalls(message.content);
      let toolCalls = message.tool_calls?.length ? message.tool_calls : embeddedTools.toolCalls;
      const autonomousUsage = {
        promptTokens: completion.usage?.prompt_tokens ?? 0,
        completionTokens: completion.usage?.completion_tokens ?? 0,
        totalTokens: completion.usage?.total_tokens ?? 0,
      };
      const autonomousModelCalls = [{ phase: "autonomous_consultant", ...autonomousUsage }];
      let supervisorDecision: SupervisorDecision | null = null;
      const consultCall = toolCalls.find((tool) => tool.function.name === "request_supervision_consult");
      if (consultCall) {
        const args = readToolArguments(consultCall.function.name, consultCall.function.arguments).args;
        const conservativeDecision = sanitizeSupervisorDecision({
          scope: "binding",
          decision: "ask_user",
          reasonCodes: ["supervision_unavailable"],
          evidenceQuotes: stringList(args.evidence, 4),
          reflection: {
            missedEvidence: [],
            alternativeViews: [],
            interactionRisks: ["边界仍然含混，不能扩大职能"],
            nextMoveOptions: ["只问一个能够区分允许与禁止范围的问题"],
          },
          constraints: ["user_evidence_only", "no_diagnosis", "no_motive_claim", "no_decision_substitution"],
          validForTurnNumber: turnNumber,
        })!;
        let consultUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
        try {
          const consultation = await callBoundarySupervisor({
            turnNumber,
            userMessage: latestUserContent,
            concern: typeof args.concern === "string" ? args.concern.slice(0, 300) : "职能边界不明确",
            evidence: stringList(args.evidence, 4),
            proposedMove: typeof args.proposedMove === "string" ? args.proposedMove.slice(0, 300) : "",
          });
          supervisorDecision = consultation.decision.scope === "critical"
            ? conservativeDecision
            : consultation.decision;
          consultUsage = consultation.usage;
        } catch {
          supervisorDecision = conservativeDecision;
        }
        autonomousUsage.promptTokens += consultUsage.promptTokens;
        autonomousUsage.completionTokens += consultUsage.completionTokens;
        autonomousUsage.totalTokens += consultUsage.totalTokens;
        if (consultUsage.totalTokens) autonomousModelCalls.push({ phase: "boundary_supervision", ...consultUsage });
        const followupMessages: ModelMessage[] = [
          ...autonomousMessages,
          { role: "assistant", content: message.content, tool_calls: [consultCall] },
          { role: "tool", tool_call_id: consultCall.id, content: JSON.stringify(supervisorDecision) },
        ];
        completion = await callConsultant(
          config,
          followupMessages,
          "auto",
          canvasInquiry
            ? ["mark_canvas_inquiry_ready"]
            : noSummaryRequested
              ? []
              : ["request_emotion_canvas"],
        );
        message = completion.choices?.[0]?.message;
        if (!message) throw new Error("咨询师没有承接督察决定");
        const followupUsage = {
          promptTokens: completion.usage?.prompt_tokens ?? 0,
          completionTokens: completion.usage?.completion_tokens ?? 0,
          totalTokens: completion.usage?.total_tokens ?? 0,
        };
        autonomousUsage.promptTokens += followupUsage.promptTokens;
        autonomousUsage.completionTokens += followupUsage.completionTokens;
        autonomousUsage.totalTokens += followupUsage.totalTokens;
        autonomousModelCalls.push({ phase: "consultant_after_supervision", ...followupUsage });
        embeddedTools = parseEmbeddedToolCalls(message.content);
        toolCalls = message.tool_calls?.length ? message.tool_calls : embeddedTools.toolCalls;
      }
      const inquiryReadyCall = canvasInquiry
        ? toolCalls.find((tool) => tool.function.name === "mark_canvas_inquiry_ready")
        : undefined;
      if (canvasInquiry && inquiryReadyCall) {
        const inquiryArgs = readToolArguments(
          inquiryReadyCall.function.name,
          inquiryReadyCall.function.arguments,
        ).args;
        const evidenceQuotes = stringList(inquiryArgs.evidenceQuotes, 4);
        const resolutionValid = inquiryArgs.resolution === "retain" || inquiryArgs.resolution === "remove" ||
          inquiryArgs.resolution === "replace" || inquiryArgs.resolution === "supplement";
        const evidenceValid = evidenceQuotes.length > 0 && evidenceQuotes.every((quote) =>
          evidenceAppearsInUserMessages(quote, evidenceMessages)
        );
        if (resolutionValid && evidenceValid) {
          const interaction = canvasInquiryInteraction(canvasInquiry, inquiryArgs);
          const followupMessages: ModelMessage[] = [
            ...autonomousMessages,
            { role: "assistant", content: message.content, tool_calls: [inquiryReadyCall] },
            {
              role: "tool",
              tool_call_id: inquiryReadyCall.id,
              content: JSON.stringify({
                accepted: true,
                next: "tell_user_current_understanding_while_canvas_updates_automatically",
              }),
            },
          ];
          const inquiryCompletion = await callConsultant(config, followupMessages, "none");
          const inquiryMessage = inquiryCompletion.choices?.[0]?.message?.content?.trim();
          const rawReply = inquiryMessage || interaction.reason || `关于“${canvasInquiry.label}”的理解已经可以重新核对。`;
          const styleResult = await finalizeConsultantReply({
            config,
            replyMessages: splitReplyMessages(rawReply, true).slice(0, 3),
            recentAssistantMessages: clientMessages.filter((item) => item.role === "assistant").slice(-3).map((item) => item.content),
            conversationMessages: clientMessages,
            compiledStyle,
            enabled: styleControlEnabled,
            sourcePath: "normal",
            recentQuestionTurns: conversationState.consecutiveQuestions,
            maxQuestions: 0,
            protectedUserText: latestUserContent,
          });
          const inquiryUsage = {
            promptTokens: inquiryCompletion.usage?.prompt_tokens ?? 0,
            completionTokens: inquiryCompletion.usage?.completion_tokens ?? 0,
            totalTokens: inquiryCompletion.usage?.total_tokens ?? 0,
          };
          const replyMessages = styleResult.replyMessages;
          return Response.json({
            reply: replyMessages.join("\n\n"),
            replyMessages,
            canvas: currentCanvas,
            traces: [{
              tool: "canvas_inquiry_focus",
              label: `完成“${canvasInquiry.label}”的集中探讨`,
              detail: "一致结果已通过原话校验，页面将自动在旧画布基础上更新",
            }],
            conversationState: {
              ...conversationState,
              consecutiveQuestions: 0,
              awaitingResponse: false,
            },
            interaction,
            speaker: "consultant",
            styleDiagnostics: styleResult.diagnostics,
            model: inquiryCompletion.model || completion.model || config.model,
            latencyMs: Date.now() - startedAt,
            usage: {
              promptTokens: autonomousUsage.promptTokens + inquiryUsage.promptTokens + styleResult.usage.promptTokens,
              completionTokens: autonomousUsage.completionTokens + inquiryUsage.completionTokens + styleResult.usage.completionTokens,
              totalTokens: autonomousUsage.totalTokens + inquiryUsage.totalTokens + styleResult.usage.totalTokens,
            },
            sessionComplete: false,
            coverage: canvasCoverage(currentCanvas),
            conversationIntent,
            convergenceReminder: false,
            diagnostics: {
              requestId,
              phase: "canvas_inquiry_ready",
              toolCalls: 1,
              auditCalls: 0,
              theorySelectionAttempts: 0,
              summaryAttempts: 0,
              pendingTheoryClues: 0,
              canvasInquiry: { layer: canvasInquiry.layer, code: canvasInquiry.code, status: "ready_to_update" },
              toolArguments: toolArgumentDiagnostics,
              recoverable: true,
            },
          });
        }
        const rejectedFollowup: ModelMessage[] = [
          ...autonomousMessages,
          { role: "assistant", content: message.content, tool_calls: [inquiryReadyCall] },
          {
            role: "tool",
            tool_call_id: inquiryReadyCall.id,
            content: JSON.stringify({
              accepted: false,
              next: "continue_current_canvas_inquiry_without_claiming_readiness",
              reason: resolutionValid ? "evidence_quote_not_found" : "resolution_undetermined",
            }),
          },
        ];
        completion = await callConsultant(config, rejectedFollowup, "none");
        message = completion.choices?.[0]?.message;
        if (!message) throw new Error("咨询师没有继续当前编码探讨");
        const rejectedUsage = {
          promptTokens: completion.usage?.prompt_tokens ?? 0,
          completionTokens: completion.usage?.completion_tokens ?? 0,
          totalTokens: completion.usage?.total_tokens ?? 0,
        };
        autonomousUsage.promptTokens += rejectedUsage.promptTokens;
        autonomousUsage.completionTokens += rejectedUsage.completionTokens;
        autonomousUsage.totalTokens += rejectedUsage.totalTokens;
        autonomousModelCalls.push({ phase: "canvas_inquiry_continuation", ...rejectedUsage });
        embeddedTools = parseEmbeddedToolCalls(message.content);
        toolCalls = [];
      }
      if (!noSummaryRequested && toolCalls.some((tool) => tool.function.name === "request_emotion_canvas")) {
        const canvasRequest = toolCalls.find((tool) => tool.function.name === "request_emotion_canvas");
        const interaction = closureInteraction(
          readToolArguments(
            canvasRequest?.function.name || "request_emotion_canvas",
            canvasRequest?.function.arguments || "",
          ).args,
        );
        const styleResult = await finalizeConsultantReply({
          config,
          replyMessages: closureOfferMessages(interaction, compiledStyle.snapshot.preset),
          recentAssistantMessages: clientMessages.filter((item) => item.role === "assistant").slice(-3).map((item) => item.content),
          conversationMessages: clientMessages,
          compiledStyle,
          enabled: styleControlEnabled,
          sourcePath: "closure",
          recentQuestionTurns: conversationState.consecutiveQuestions,
          maxQuestions: 0,
          protectedUserText: latestUserContent,
        });
        autonomousUsage.promptTokens += styleResult.usage.promptTokens;
        autonomousUsage.completionTokens += styleResult.usage.completionTokens;
        autonomousUsage.totalTokens += styleResult.usage.totalTokens;
        if (styleResult.usage.totalTokens) {
          autonomousModelCalls.push({ phase: "reply_regeneration", ...styleResult.usage });
        }
        const replyMessages = styleResult.replyMessages;
        return Response.json({
          reply: replyMessages.join("\n\n"),
          replyMessages,
          canvas: currentCanvas,
          traces: [{
            tool: "consultant_autonomy",
            label: "咨询师建议进入整理",
            detail: interaction.unresolvedItems.length
              ? `已向用户交代 ${interaction.unresolvedItems.length} 项未确认内容并等待选择`
              : "已说明当前理解并等待用户选择整理、继续或结束",
          }],
          conversationState,
          interaction,
          speaker: "consultant",
          styleDiagnostics: styleResult.diagnostics,
          model: completion.model || config.model,
          latencyMs: Date.now() - startedAt,
          usage: autonomousUsage,
          sessionComplete: false,
          coverage: canvasCoverage(currentCanvas),
          conversationIntent,
          diagnostics: {
            requestId,
            phase: "autonomous_closure_offer",
            toolCalls: 1,
            auditCalls: 0,
            theorySelectionAttempts: 0,
            summaryAttempts: 0,
            pendingTheoryClues: 0,
            modelCalls: autonomousModelCalls,
            workDecision,
            supervisorDecision,
            consultantSkillVersion: consultantSkillBundle.version,
            toolArguments: toolArgumentDiagnostics,
            worksheetBefore: worksheetDebugSummary(investigationWorksheet),
            worksheetAfter: worksheetDebugSummary(investigationWorksheet, currentCanvas),
            recoverable: true,
          },
          convergenceReminder: true,
        });
      }

      const rawReply = embeddedTools.content?.trim() || message.content?.trim();
      if (!rawReply) throw new Error("咨询师返回了空回复");
      const deterministicHandoff = deterministicClosureHandoff({
        worksheet: investigationWorksheet,
        state: conversationState,
        workDecision,
        turnNumber,
        intent: conversationIntent,
        canvasInquiry,
      });
      const interaction = !noSummaryRequested && (suggestsClosureOffer(rawReply) || deterministicHandoff.offer) && !canvasInquiry
        ? closureInteraction(deterministicHandoff.offer ? deterministicHandoff.args : {})
        : null;
      const initialReplyMessages = splitReplyMessages(rawReply, true).slice(0, 3);
      const styleResult = await finalizeConsultantReply({
        config,
        replyMessages: initialReplyMessages,
        recentAssistantMessages: clientMessages
          .filter((item) => item.role === "assistant")
          .slice(-3)
          .map((item) => item.content),
        conversationMessages: clientMessages,
        compiledStyle,
        enabled: styleControlEnabled,
        sourcePath: interaction ? "closure" : "normal",
        recentQuestionTurns: conversationState.consecutiveQuestions,
        maxQuestions: interaction || conversationState.consecutiveQuestions >= 2 ? 0 : 1,
        protectedUserText: latestUserContent,
      });
      const replyMessages = styleResult.replyMessages;
      const effectiveUsage = {
        promptTokens: autonomousUsage.promptTokens + styleResult.usage.promptTokens,
        completionTokens: autonomousUsage.completionTokens + styleResult.usage.completionTokens,
        totalTokens: autonomousUsage.totalTokens + styleResult.usage.totalTokens,
      };
      const traces: ToolTrace[] = [{
        tool: "consultant_autonomy",
        label: interaction ? "咨询师建议进入整理" : "自主咨询师回应",
        detail: interaction
          ? deterministicHandoff.offer
            ? `现有 Harness 由 ${deterministicHandoff.signalCodes.join(" + ")} 收敛到统一 closure_offer`
            : "咨询师已经表达收束意图，页面同步提供整理、继续和结束选择"
          : "六层理论以内置技能包提供方向，本轮未调用动态编码或督查工具",
      }];
      const asksQuestion = replyMessages.some((item) => /[？?]/.test(item));
      const lastQuestion = [...replyMessages]
        .reverse()
        .flatMap((item) => item.match(/[^。！？?!\n]+[？?]/g) ?? [])
        .at(0)?.trim() || "";
      const replyState = {
        ...conversationState,
        materialRoute,
        consecutiveQuestions: asksQuestion ? conversationState.consecutiveQuestions + 1 : 0,
        awaitingResponse: asksQuestion,
        alreadyAnswered: asksQuestion
          ? false
          : conversationState.awaitingResponse || conversationState.alreadyAnswered,
        lastQuestionFocus: asksQuestion ? lastQuestion.slice(0, 180) : "",
        semanticThread: resolveSemanticThread({
          previous: conversationState.semanticThread,
          lastAssistantContribution: replyMessages.join(" ").slice(0, 600),
        }),
      };
      return Response.json({
        reply: replyMessages.join("\n\n"),
        replyMessages,
        canvas: currentCanvas,
        traces,
        conversationState: replyState,
        model: completion.model || config.model,
        latencyMs: Date.now() - startedAt,
        usage: effectiveUsage,
        speaker: "consultant",
        styleDiagnostics: styleResult.diagnostics,
        sessionComplete: false,
        coverage: canvasCoverage(currentCanvas),
        conversationIntent,
        interaction,
        convergenceReminder: Boolean(interaction),
          diagnostics: {
          requestId,
          phase: interaction ? "autonomous_closure_offer" : "autonomous_consultant",
          materialRoute: {
            primary: materialRoute.primary,
            secondary: materialRoute.secondary,
            codingEligible: materialRoute.codingEligible,
            deterministic: materialRoute.deterministic,
          },
          safetyLevel: replyState.safety.level,
          toolCalls: 0,
          auditCalls: 0,
          theorySelectionAttempts: 0,
          summaryAttempts: 0,
          pendingTheoryClues: 0,
          modelCalls: [
            ...autonomousModelCalls,
            ...(styleResult.usage.totalTokens
              ? [{ phase: "reply_regeneration", ...styleResult.usage }]
              : []),
          ],
          style: styleResult.diagnostics,
          consultantSkillVersion: consultantSkillBundle.version,
          workDecision,
          toolArguments: toolArgumentDiagnostics,
          worksheetBefore: worksheetDebugSummary(investigationWorksheet),
          worksheetAfter: worksheetDebugSummary(investigationWorksheet, currentCanvas),
          recoverable: true,
        },
      });
    }

    let clarificationQuestion: string | null = null;
    let completedSummary: EmotionSummary | null = null;
    const summaryRequested =
      effectiveSessionCommand === "checkpoint" || effectiveSessionCommand === "finish";
    const convergenceAuditTurn =
      !summaryRequested &&
      (previousConversationState.closureReadiness === "nearly_ready" ||
        previousConversationState.closureReadiness === "ready") &&
      /(?:没有|暂无|已经|都已).{0,12}(?:新|补充|纠正|遗漏|问题)/.test(latestUserContent);
    const controlNeedsObservation =
      explicitCorrectionTurn ||
      convergenceAuditTurn ||
      conversationIntent === "topic_skip" ||
      conversationIntent === "handoff";
    let hasAuditedConversation =
      !controlNeedsObservation && !materialRoute.codingEligible && !summaryRequested;
    let convergenceFinalized = false;
    let auditCalls = 0;
    let completionAuditRecoveryUsed = false;
    let theorySelectionAttempts = 0;
    let theoryProtocolFailures = 0;
    let summaryAttempts = 0;
    let processedToolCalls = 0;
    let fallbackUsed = false;
    let latestSafeNarrativeUnits: SummaryNarrativeUnit[] = [];
    const pendingTheoryClues = new Map<string, PendingTheoryClue>();
    const summaryUncertainties: SummaryUncertainty[] = [];
    const traces: ToolTrace[] = [];
    const worksheetHandoffClues = summaryRequested
      ? worksheetCompletionTheoryClues(investigationWorksheet, currentCanvas)
      : [];
    if (worksheetHandoffClues.length) {
      for (const clue of worksheetHandoffClues) pendingTheoryClues.set(clue.id, clue);
      hasAuditedConversation = true;
      traces.push({
        tool: "worksheet_completion_handoff",
        label: `工作表提交 ${worksheetHandoffClues.length} 组理论候选`,
        detail: "候选仍需通过正式理论选择器；工作表内容不会直接成为画布事实",
      });
    }
    const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const modelCalls: Array<{ phase: string; promptTokens: number; completionTokens: number; totalTokens: number }> = [];
    let responseModel = config.model;
    const diagnostics = (phase: string) => ({
      requestId,
      phase,
      materialRoute: {
        primary: materialRoute.primary,
        secondary: materialRoute.secondary,
        codingEligible: materialRoute.codingEligible,
        deterministic: materialRoute.deterministic,
      },
      safetyLevel: conversationState.safety.level,
      contextBudget: {
        estimatedTokens: contextPacket?.estimatedTokens ?? 0,
        estimatedCharacters: contextPacket?.estimatedCharacters ?? 0,
        profile: contextPacket?.budgetProfile ?? "normal",
      },
      toolCalls: processedToolCalls,
      auditCalls,
      completionAuditRecoveryUsed,
      theorySelectionAttempts,
      theoryProtocolFailures,
      summaryAttempts,
      pendingTheoryClues: pendingTheoryClues.size,
      fallbackUsed,
      modelCalls,
      workBalance: config.workBalance,
      workDecision,
      toolArguments: toolArgumentDiagnostics,
      worksheetBefore: worksheetDebugSummary(investigationWorksheet),
      worksheetAfter: worksheetDebugSummary(investigationWorksheet, currentCanvas),
      recoverable: true,
    });
    const finalizeConvergence = () => {
      if (convergenceFinalized || !hasAuditedConversation || pendingTheoryClues.size > 0) return;
      conversationState = applyConvergenceState(
        previousConversationState,
        conversationState,
        initialCanvas,
        currentCanvas,
        summaryUncertainties.map((item) => item.domain).filter(validLayer),
        effectiveSessionCommand,
        false,
      );
      convergenceFinalized = true;
    };
    const modelMessages: ModelMessage[] = [
      {
        role: "system",
          content: systemPrompt(
            currentCanvas,
            preferences,
            turnNumber,
            conversationState,
            effectiveSessionCommand,
            conversationIntent,
            materialRoute,
            styleContext,
            directivePrompt,
            canvasInquiry,
          ),
      },
      ...(contextPrelude(contextPacket)
        ? [{ role: "system" as const, content: contextPrelude(contextPacket) }]
        : []),
      ...(summaryRequested
        ? [{
            role: "system" as const,
            content: [
              ...(investigationWorksheet ? [investigationWorksheetPrompt(investigationWorksheet, 160)] : []),
              fullHistoryEvidencePrompt(evidenceMessages),
            ].join("\n\n"),
          }]
        : []),
      ...(worksheetHandoffClues.length
        ? [{
            role: "system" as const,
            content: JSON.stringify({
              schema: "worksheet_completion_handoff_v1",
              instruction: "调用 select_theory_codes，并在 decisions 中为每个 clueId 提交一个 select、abstain 或 remove。工作表候选不是事实；必须依据 evidence 与完整理论定义选择或放弃。",
              clues: worksheetHandoffClues.map((clue) => ({
                clueId: clue.id,
                layer: clue.layer,
                observation: clue.observation,
                evidence: clue.evidence,
                certainty: clue.certainty,
                candidates: orderedCandidateViews(clue.candidates),
              })),
            }),
          }]
        : []),
      ...clientMessages.map((message) => ({ role: message.role, content: message.content })),
    ];

    let turnObservation: TurnObservation = baselineTurnObservation(conversationIntent, conversationState);
    let dialoguePlan: DialoguePlan = createDialoguePlan({
      intent: conversationIntent,
      latestUserMessage: clientMessages.at(-1)?.content || "",
      state: conversationState,
      observation: turnObservation,
      summaryRequested,
      canvas: currentCanvas,
      workPriority: workDecision.priority,
      allowNewCodingProbe: workDecision.allowNewCodingProbe,
    });

    const maxModelRounds = summaryRequested
      ? 6
      : controlNeedsObservation || materialRoute.codingEligible ? 3 : 1;
    for (let round = 0; round < maxModelRounds; round += 1) {
      if (pendingTheoryClues.size > 0 && theorySelectionAttempts >= 2) {
        for (const pending of pendingTheoryClues.values()) {
          const competingCodes = pending.candidates.slice(0, 4).map((candidate) => candidate.code);
          summaryUncertainties.push({
            domain: pending.layer,
            description: pending.observation || `${summaryDomainLabels[pending.layer]}的具体含义`,
            reason: "两次理论选择后仍没有足够依据完成区分，已安全保留为未确认",
            competingCodes,
          });
        }
        const unresolvedCount = pendingTheoryClues.size;
        pendingTheoryClues.clear();
        traces.push({
          tool: "theory_selection_guard",
          label: `安全保留 ${unresolvedCount} 项未确认线索`,
          detail: "理论选择已达到本轮上限，没有为了完成编码而强行落码",
        });
        modelMessages.push({
          role: "system",
          content: summaryRequested
            ? "理论选择已达到本轮上限，剩余线索已由服务端保留为未确认。不要再选择编码；继续调用 compose_emotion_summary，并把未确认边界如实写入整理。"
            : "理论选择已达到本轮上限，剩余线索由服务端保留为未确认。不要再次调用工具；用自然语言回应当前内容，必要时只保留一个澄清点。",
        });
        convergenceFinalized = false;
      }

      const toolChoice: ToolChoice = !hasAuditedConversation && (materialRoute.codingEligible || summaryRequested || controlNeedsObservation)
        ? { type: "function", function: { name: "record_emotion_clues" } }
        : pendingTheoryClues.size > 0
          ? { type: "function", function: { name: "select_theory_codes" } }
          : summaryRequested
            ? { type: "function", function: { name: "compose_emotion_summary" } }
            : "none";
      let completion: ChatCompletionResponse;
      try {
        completion = await callConsultant(
          config,
          modelMessages,
          toolChoice,
        );
      } catch (error) {
        const transportProtocolFailure = typeof toolChoice === "object" &&
          toolChoice.function.name === "select_theory_codes" &&
          error instanceof ConsultantCallError &&
          error.code === "model_tool_protocol_invalid" &&
          /forced_tool_call_missing|tool_arguments_(?:invalid_json|empty|not_object)|model_output_truncated/.test(error.message);
        if (!transportProtocolFailure) throw error;

        let exactSelections = 0;
        let authoritativeRemovals = 0;
        let safeAbstentions = 0;
        for (const pending of pendingTheoryClues.values()) {
          if (pending.kind === "revision" && pending.removeCodes.length) {
            const previousLength = currentCanvas[pending.layer].length;
            currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
              (item) => !pending.removeCodes.includes(item.code),
            );
            authoritativeRemovals += previousLength - currentCanvas[pending.layer].length;
          }
          const evidenceText = `${pending.evidence}${pending.observation}`
            .toLocaleLowerCase("zh-CN")
            .replace(/[\s，。；、！!？?：“”'（）()—-]/g, "");
          const exactCandidates = pending.candidates.filter((candidate) => {
            const label = candidate.label.toLocaleLowerCase("zh-CN")
              .replace(/[\s，。；、！!？?：“”'（）()—-]/g, "");
            return label.length >= 2 && evidenceText.includes(label);
          });
          const exactCandidate = pending.certainty === "explicit" && exactCandidates.length === 1
            ? exactCandidates[0]
            : null;
          if (exactCandidate) {
            if (pending.layer === "1") {
              currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
                (item) => entryByCode.get(item.code)?.groupCode !== exactCandidate.groupCode,
              );
            }
            if (exactCandidate.parentCode) {
              currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
                (item) => item.code !== exactCandidate.parentCode,
              );
            }
            currentCanvas = applyCanvasChanges(currentCanvas, [{
              layer: pending.layer,
              codes: [exactCandidate.code],
              mode: "add",
              evidence: pending.evidence,
              evidenceQuotes: [pending.evidence],
              confidence: "high",
              rationale: "结构化通道失败后，仅接受用户原词与唯一候选标签的直接匹配",
              relation: "enacted",
              relationEvidence: "",
              status: "proposed",
              sourceTurnIds: [contextPacket?.turnId || requestId],
            }], "ai");
            exactSelections += 1;
          } else {
            safeAbstentions += 1;
            summaryUncertainties.push({
              domain: pending.layer,
              description: pending.observation || `${summaryDomainLabels[pending.layer]}的具体含义`,
              reason: "结构化工具通道没有形成可验证决定，确定性收敛只保留未确认项",
              competingCodes: pending.candidates.slice(0, 4).map((candidate) => candidate.code),
            });
          }
        }
        pendingTheoryClues.clear();
        theoryProtocolFailures += 1;
        theorySelectionAttempts += 1;
        convergenceFinalized = false;
        traces.push({
          tool: "tool_protocol_recovery",
          label: "画布决定完成确定性收敛",
          detail: `唯一原词匹配 ${exactSelections} 项 · 用户否认移除 ${authoritativeRemovals} 项 · 安全留空 ${safeAbstentions} 项`,
        });
        continue;
      }
      responseModel = completion.model || responseModel;
      usage.promptTokens += completion.usage?.prompt_tokens ?? 0;
      usage.completionTokens += completion.usage?.completion_tokens ?? 0;
      usage.totalTokens += completion.usage?.total_tokens ?? 0;
      modelCalls.push({
        phase: typeof toolChoice === "object" ? toolChoice.function.name : "consultant_reply",
        promptTokens: completion.usage?.prompt_tokens ?? 0,
        completionTokens: completion.usage?.completion_tokens ?? 0,
        totalTokens: completion.usage?.total_tokens ?? 0,
      });

      const message = completion.choices?.[0]?.message;
      if (!message) throw new Error("DeepSeek 没有返回消息");
      const embeddedTools = parseEmbeddedToolCalls(message.content);
      const toolCalls = message.tool_calls?.length
        ? message.tool_calls
        : embeddedTools.toolCalls;
      if (embeddedTools.toolCalls.length > 0) {
        traces.push({
          tool: "tool_protocol_recovery",
          label: "恢复工具调用协议",
          detail: `模型返回了 DSML 文本，已转换为 ${embeddedTools.toolCalls.map((tool) => tool.function.name).join("、")}`,
        });
      }

      if (!toolCalls.length) {
        if (pendingTheoryClues.size > 0) {
          modelMessages.push({
            role: "system",
            content:
              "仍有理论候选没有完成选择或放弃。请先调用 select_theory_codes 处理所有 remainingClueIds；不允许绕过理论对照直接回复。",
          });
          continue;
        }
        if (summaryRequested) {
          summaryAttempts += 1;
          traces.push({
            tool: "summary_protocol_guard",
            label: "总结未按证据协议提交",
            detail: summaryAttempts >= 2
              ? "两次总结请求后仍未返回结构化证据，已停止重试"
              : "本次自由文本未进入结果，要求按结构化证据协议重试一次",
          });
          if (summaryAttempts < 2) {
            modelMessages.push({
              role: "assistant",
              content: message.content?.trim() || "",
            });
            modelMessages.push({
              role: "system",
              content: "刚才没有调用 compose_emotion_summary，因此自由文本不会作为完整描述展示。现在只调用一次 compose_emotion_summary，并逐句附上真实用户证据。",
            });
            continue;
          }

          fallbackUsed = true;
          const context = sanitizeSummaryContext(undefined, evidenceMessages, conversationState);
          completedSummary = buildFallbackEmotionSummary(
            currentCanvas,
            context,
            latestSafeNarrativeUnits,
            [],
            summaryUncertainties,
            conversationState,
            evidenceMessages,
          );
          traces.push({
            tool: "summary_fallback",
            label: "采用安全降级描述",
            detail: "模型两次没有按总结协议提交，已只复述能够验证的情景边界",
          });
          finalizeConvergence();
          const summaryStyle = await finalizeConsultantReply({
            config,
            replyMessages: summaryReplyMessages(completedSummary, effectiveSessionCommand),
            recentAssistantMessages: clientMessages.filter((item) => item.role === "assistant").slice(-3).map((item) => item.content),
            conversationMessages: clientMessages,
            compiledStyle,
            enabled: false,
            sourcePath: "summary",
            maxQuestions: 0,
            protectedUserText: latestUserContent,
          });
          const replyMessages = summaryStyle.replyMessages;
          return Response.json({
            reply: replyMessages.join("\n\n"),
            replyMessages,
            canvas: currentCanvas,
            traces,
            conversationState,
            clarificationQuestion,
            summary: completedSummary,
            summaryProtocol: "psychological-formulation-v3-fallback",
            model: responseModel,
            latencyMs: Date.now() - startedAt,
            usage,
            sessionComplete: effectiveSessionCommand === "finish",
            coverage: canvasCoverage(currentCanvas),
            conversationIntent,
            speaker: "consultant",
            styleDiagnostics: summaryStyle.diagnostics,
            convergenceReminder: false,
            ...completionCanvasResponse(currentCanvas, effectiveSessionCommand),
            diagnostics: diagnostics("summary_fallback"),
          });
        }
        const rawReply = embeddedTools.content?.trim();
        if (!rawReply) throw new Error("DeepSeek 返回了空回复");
        finalizeConvergence();
        const shouldRemindConvergence =
          !summaryRequested && !noSummaryRequested && !previousConversationState.converged && conversationState.converged;
        let replyMessages = splitReplyMessages(
          rawReply,
          effectiveSessionCommand === "continue" || effectiveSessionCommand === "start",
        ).slice(0, 4);
        if (!replyMessages.length) replyMessages = [rawReply];
        const hardGuard = guardDialogueHard({
          replyMessages,
          plan: dialoguePlan,
          latestUserMessage: clientMessages.at(-1)?.content || "",
          recentAssistantMessages: clientMessages
            .filter((message) => message.role === "assistant")
            .slice(-4)
            .map((message) => message.content),
          forbiddenRestatements: conversationState.forbiddenRestatements,
        });
        replyMessages = hardGuard.replyMessages;
        if (hardGuard.reasons.length) {
          traces.push({
            tool: "dialogue_hard_guard",
            label: "记录证据、边界与质量检查",
            detail: hardGuard.reasons.join("、"),
          });
        }
        const validation = {
          warnings: hardGuard.reasons.filter((reason) => reason.startsWith("quality_")),
          hardBlocked: replyMessages.length === 0,
        };
        if (validation.hardBlocked) {
          return Response.json({
            code: "consultant_reply_hard_blocked",
            error: "咨询师回复触及证据或用户边界约束，本轮没有发送替代模板",
            validation,
            traces,
            model: responseModel,
            latencyMs: Date.now() - startedAt,
            usage,
            diagnostics: diagnostics("hard_blocked"),
          }, { status: 422 });
        }
        const closesWithoutPermission = conversationIntent !== "finish" &&
          /(?:停在这(?:里|儿)|到这里(?:就)?(?:好|结束)|结束(?:这次|本次)?对话|不再继续)/.test(replyMessages.join("\n"));
        if (
          (conversationIntent === "topic_skip" && isDeadEndReply(replyMessages.join("\n"))) ||
          closesWithoutPermission
        ) {
          replyMessages = continuityRecovery(dialoguePlan, turnObservation);
          traces.push({
            tool: "dialogue_boundary_guard",
            label: "尊重局部拒绝并保持会话开放",
            detail: "用户只拒绝当前入口，没有结束整个对话",
          });
        }
        if (shouldRemindConvergence) {
          replyMessages = convergenceOfferMessages(turnObservation, conversationState);
          traces.push({
            tool: "convergence_offer",
            label: "先总结情绪，再询问是否整理",
            detail: "数据已呈现收敛趋势，但没有替用户自动结束；等待继续、整理或明确结束选择",
          });
        }
        const styleResult = await finalizeConsultantReply({
          config,
          replyMessages,
          recentAssistantMessages: clientMessages
            .filter((message) => message.role === "assistant")
            .slice(-3)
            .map((message) => message.content),
          conversationMessages: clientMessages,
          compiledStyle,
          enabled: styleControlEnabled && !summaryRequested,
          sourcePath: shouldRemindConvergence ? "closure" : "normal",
          recentQuestionTurns: conversationState.consecutiveQuestions,
          maxQuestions: shouldRemindConvergence || dialoguePlan.questionPolicy === "no_question" ? 0 : 1,
          protectedUserText: latestUserContent,
        });
        if (styleResult.usage.totalTokens) {
          usage.promptTokens += styleResult.usage.promptTokens;
          usage.completionTokens += styleResult.usage.completionTokens;
          usage.totalTokens += styleResult.usage.totalTokens;
          modelCalls.push({ phase: "reply_regeneration", ...styleResult.usage });
        }
        if (styleResult.diagnostics.rewriteUsed) {
          const rewrittenGuard = guardDialogueHard({
            replyMessages: styleResult.replyMessages,
            plan: dialoguePlan,
            latestUserMessage: clientMessages.at(-1)?.content || "",
            recentAssistantMessages: clientMessages
              .filter((message) => message.role === "assistant")
              .slice(-4)
              .map((message) => message.content),
            forbiddenRestatements: conversationState.forbiddenRestatements,
          });
          const rewriteBlocked = rewrittenGuard.reasons.some((reason) => reason.startsWith("blocked_"));
          if (!rewriteBlocked && rewrittenGuard.replyMessages.length === styleResult.replyMessages.length) {
            replyMessages = rewrittenGuard.replyMessages;
            traces.push({
              tool: "consultant_style_guard",
              label: "按锁定人格调整表达",
              detail: styleResult.diagnostics.issues.join("、"),
            });
          } else {
            replyMessages = repairConsultantLanguage(replyMessages, {
              recentQuestionTurns: conversationState.consecutiveQuestions,
            }).messages;
          }
        } else {
          replyMessages = styleResult.replyMessages;
        }
        conversationState = applyDialogueResponseToState(conversationState, dialoguePlan, replyMessages);
        const reply = replyMessages.join("\n\n");
        return Response.json({
          reply,
          replyMessages,
          canvas: currentCanvas,
          traces,
          conversationState,
          clarificationQuestion,
          model: responseModel,
          latencyMs: Date.now() - startedAt,
          usage,
          speaker: "consultant",
          styleDiagnostics: styleResult.diagnostics,
          sessionComplete: false,
          coverage: canvasCoverage(currentCanvas),
          conversationIntent,
          observation: turnObservation,
          dialoguePlan,
          validation,
          convergenceReminder: shouldRemindConvergence,
          diagnostics: { ...diagnostics("complete"), style: styleResult.diagnostics },
        });
      }

      modelMessages.push({
        role: "assistant",
        content: embeddedTools.content ?? "",
        tool_calls: toolCalls,
      });

      for (const toolCall of toolCalls) {
        processedToolCalls += 1;
        const parsedArguments = readToolArguments(toolCall.function.name, toolCall.function.arguments);
        const args = parsedArguments.args;
        let result: unknown;

        const recoveryAuditAllowed = summaryRequested && completionAuditRecoveryUsed && auditCalls < 2;
        if (parsedArguments.status !== "ok") {
          result = {
            error: "工具参数没有形成有效结构",
            code: parsedArguments.errorCode,
            instruction: "只重试当前结构化工具调用一次，不要把失败解释为用户证据不足。",
          };
          traces.push({
            tool: "tool_argument_guard",
            label: "结构化参数解析失败",
            detail: `${toolCall.function.name} · ${parsedArguments.errorCode}`,
          });
        } else if (toolCall.function.name === "record_emotion_clues" && auditCalls >= 1 && !recoveryAuditAllowed) {
          result = {
            error: "本轮已经完成过一次线索审计",
            instruction: "不要再次审计；处理现有候选或直接自然回复。",
          };
          traces.push({
            tool: "audit_guard",
            label: "阻止重复线索审计",
            detail: summaryRequested
              ? "完成整理最多允许一次常规审计和一次空画布聚焦复核"
              : "每条普通用户消息只允许一次线索审计",
          });
        } else if (toolCall.function.name === "record_emotion_clues") {
          auditCalls += 1;
          hasAuditedConversation = true;
          convergenceFinalized = false;
          conversationState = resolveConversationState(
            args.dialogueState,
            conversationState,
            effectiveSessionCommand,
          );
          const latestUserContent = clientMessages.at(-1)?.content || "";
          const fullHistoryAudit = summaryRequested;
          turnObservation = sanitizeTurnObservation(
            {
              processSignals: args.processSignals,
              situationMap: args.situationMap,
              topicEntrances: args.topicEntrances,
              calibration: args.calibration,
              semanticThread: args.semanticThread,
              formulation: args.formulation,
            },
            turnObservation,
          );
          const evidenceIsInScope = (evidence: string) => fullHistoryAudit
            ? evidenceAppearsInUserMessages(evidence, evidenceMessages)
            : evidenceAppearsInLatestUserMessage(evidence, clientMessages);
          turnObservation.processEvidence = evidenceIsInScope(
            turnObservation.processEvidence,
          ) ? turnObservation.processEvidence : "";
          turnObservation.topicEntrances = turnObservation.topicEntrances.filter(
            (entry) => evidenceIsInScope(entry.evidence ?? ""),
          );
          turnObservation.situationMap.episodes = turnObservation.situationMap.episodes.filter(
            (episode) => evidenceIsInScope(episode.evidence),
          );
          const episodeIds = new Set(turnObservation.situationMap.episodes.map((episode) => episode.id));
          if (!episodeIds.has(turnObservation.situationMap.primaryEpisodeId)) {
            turnObservation.situationMap.primaryEpisodeId = "";
          }
          if (turnObservation.situationMap.episodes.length <= 1) {
            turnObservation.situationMap.relation = "single";
          }
          if (!fullHistoryAudit) {
            turnObservation.situationMap.evidenceScope = turnObservation.calibration.status === "corrected" ||
              turnObservation.calibration.status === "rejected"
                ? "correction"
                : turnObservation.situationMap.episodes.length ? "latest_turn" : "none";
            turnObservation.situationMap.newEvidence = turnObservation.situationMap.episodes.some(
              (episode) => episode.status === "new" || episode.status === "corrected",
            );
          }
          if (!evidenceAppearsInLatestUserMessage(turnObservation.calibration.evidence, clientMessages)) {
            turnObservation.calibration = {
              status: "none",
              acceptedClaims: [],
              rejectedClaims: [],
              evidence: "",
              targetPropositionId: "",
              referential: false,
            };
          } else {
            const referencedProposition = previousConversationState.lastAssistantProposition;
            const targetsPreviousProposition = Boolean(
              turnObservation.calibration.referential &&
              referencedProposition &&
              turnObservation.calibration.targetPropositionId === referencedProposition.id,
            );
            turnObservation.calibration.acceptedClaims = turnObservation.calibration.acceptedClaims.filter(
              (claim) => evidenceAppearsInLatestUserMessage(claim, clientMessages),
            );
            turnObservation.calibration.rejectedClaims = turnObservation.calibration.rejectedClaims.filter(
              (claim) => evidenceAppearsInLatestUserMessage(claim, clientMessages),
            );
            if (targetsPreviousProposition && referencedProposition) {
              if (turnObservation.calibration.status === "confirmed") {
                turnObservation.calibration.acceptedClaims = [referencedProposition.text];
              } else if (
                turnObservation.calibration.status === "rejected" ||
                turnObservation.calibration.status === "corrected"
              ) {
                turnObservation.calibration.rejectedClaims = [referencedProposition.text];
              }
            }
          }
          if (
            explicitlyCorrectsInterpretation(latestUserContent) &&
            (turnObservation.calibration.status === "none" ||
              turnObservation.calibration.status === "confirmed")
          ) {
            turnObservation.calibration.status = "corrected";
            turnObservation.calibration.evidence = latestUserContent;
          }
          if (turnObservation.calibration.status === "rejected") {
            turnObservation.formulation.centralPattern = "";
            turnObservation.formulation.confirmation = "rejected";
            turnObservation.formulation.confidence = "low";
          } else if (turnObservation.calibration.status === "corrected") {
            const acceptedPattern = turnObservation.calibration.acceptedClaims.join("；").trim();
            turnObservation.formulation.centralPattern = acceptedPattern;
            turnObservation.formulation.confirmation = acceptedPattern ? "partial" : "rejected";
            turnObservation.formulation.confidence = acceptedPattern ? "medium" : "low";
          }
          turnObservation.correction = turnObservation.calibration.status === "corrected" ||
            turnObservation.calibration.status === "rejected" ||
            (turnObservation.correction && Boolean(turnObservation.processEvidence));
          turnObservation.formulation.evidence = turnObservation.formulation.evidence.filter(
            (evidence) => evidenceAppearsInUserMessages(evidence, clientMessages),
          );
          const previousPattern = previousConversationState.centralPattern.trim();
          const currentPattern = turnObservation.formulation.centralPattern.trim();
          const sameAsPreviousPattern = Boolean(
            previousPattern && currentPattern &&
            previousPattern.replace(/[，。；、\s]/g, "") === currentPattern.replace(/[，。；、\s]/g, ""),
          );
          if (
            previousConversationState.formulationStatus === "confirmed" &&
            !turnObservation.correction &&
            (!currentPattern || sameAsPreviousPattern) &&
            turnObservation.formulation.confirmation !== "rejected"
          ) {
            // A previously confirmed formulation stays confirmed until the user
            // corrects it; the model must not reopen the same confirmation loop.
            turnObservation.formulation.centralPattern = previousPattern;
            turnObservation.formulation.confirmation = "confirmed";
          } else if (
            turnObservation.formulation.confirmation === "confirmed" &&
            previousConversationState.formulationStatus !== "confirmed"
          ) {
            turnObservation.formulation.confirmation = "partial";
          }
          if (turnObservation.correction) {
            turnObservation.semanticThread = resolveSemanticThread({
              previous: conversationState.semanticThread,
              observed: turnObservation.semanticThread,
              relation: "correction",
              respondsTo: latestAssistantContent,
              lastAssistantContribution: latestAssistantContent,
            });
          }
          if (conversationIntent === "topic_skip") {
            turnObservation.boundaryScope = "probe";
            turnObservation.engagement = "low_bandwidth";
            turnObservation.responseBurden = "high";
            turnObservation.userAgency = "delegated";
            turnObservation.handoffToAssistant = true;
          } else if (conversationIntent === "handoff") {
            turnObservation.userAgency = "delegated";
            turnObservation.handoffToAssistant = true;
          }
          conversationState = applyObservationToState(conversationState, turnObservation);
          conversationState = applyUserTurnToState(conversationState, turnObservation, latestUserContent);
          conversationState = {
            ...conversationState,
            agenda: updateConversationAgenda({
              agenda: conversationState.agenda,
              semanticThread: conversationState.semanticThread,
              turnId: agendaTurnId,
              intent: conversationIntent,
              guidedMode: true,
              conversationGoal,
              hasNewEvidence: turnObservation.situationMap.newEvidence,
              interpretAgreement: false,
              entryCandidates: turnObservation.topicEntrances,
            }),
          };
          workDecision = decideConsultantWork({
            balance: config.workBalance,
            state: conversationState,
            worksheet: investigationWorksheet,
            intent: conversationIntent,
            correction: turnObservation.correction,
            responseBurden: turnObservation.responseBurden,
            recentQuestionTurns: conversationState.consecutiveQuestions,
          });
          dialoguePlan = createDialoguePlan({
            intent: conversationIntent,
            latestUserMessage: latestUserContent,
            state: conversationState,
            observation: turnObservation,
            summaryRequested,
            canvas: currentCanvas,
            workPriority: workDecision.priority,
            allowNewCodingProbe: workDecision.allowNewCodingProbe,
          });
          pendingTheoryClues.clear();

          let ignoredOutOfScopeEvidence = 0;
          const rawClues = Array.isArray(args.clues) ? args.clues.slice(0, 12) : [];
          const additions = rawClues.flatMap((rawClue, index) => {
            if (!rawClue || typeof rawClue !== "object") return [];
            const clue = rawClue as Record<string, unknown>;
            if (
              !validLayer(clue.layer) ||
              typeof clue.observation !== "string" ||
              !clue.observation.trim() ||
              typeof clue.evidence !== "string" ||
              !clue.evidence.trim()
            ) {
              return [];
            }
            const observation = clue.observation.trim().slice(0, 160);
            const evidence = clue.evidence.trim().slice(0, 160);
            if (!evidenceIsInScope(evidence)) {
              ignoredOutOfScopeEvidence += 1;
              return [];
            }
            const searchTerms = stringList(clue.searchTerms, 4);
            const candidates = searchTheoryCodebook(
              clue.layer,
              [observation, evidence, ...searchTerms],
              8,
            );
            const pending: PendingTheoryClue = {
              id: `add-${round + 1}-${index + 1}`,
              kind: "addition",
              layer: clue.layer,
              observation,
              evidence,
              certainty: clue.certainty === "tentative" ? "tentative" : "explicit",
              removeCodes: [],
              candidates,
            };
            pendingTheoryClues.set(pending.id, pending);
            return [pending];
          });

          const rawRevisions = Array.isArray(args.revisions) ? args.revisions.slice(0, 8) : [];
          const revisions = rawRevisions.flatMap((rawRevision, index) => {
            if (!rawRevision || typeof rawRevision !== "object") return [];
            const revision = rawRevision as Record<string, unknown>;
            if (
              !validLayer(revision.layer) ||
              !Array.isArray(revision.removeCodes) ||
              typeof revision.evidence !== "string" ||
              !revision.evidence.trim()
            ) {
              return [];
            }
            const removeCodes = revision.removeCodes
              .filter(
                (code): code is string =>
                  typeof code === "string" &&
                  currentCanvas[revision.layer as LayerId].some((item) => item.code === code),
              )
              .slice(0, 8);
            const observation = typeof revision.replacementObservation === "string"
              ? revision.replacementObservation.trim().slice(0, 160)
              : "";
            const searchTerms = stringList(revision.replacementSearchTerms, 4);
            if (!removeCodes.length && !observation) return [];
            const evidence = revision.evidence.trim().slice(0, 160);
            if (!evidenceIsInScope(evidence)) {
              ignoredOutOfScopeEvidence += 1;
              return [];
            }
            const candidates = observation
              ? searchTheoryCodebook(revision.layer, [observation, evidence, ...searchTerms], 8)
              : [];
            const pending: PendingTheoryClue = {
              id: `rev-${round + 1}-${index + 1}`,
              kind: "revision",
              layer: revision.layer,
              observation,
              evidence,
              certainty: revision.certainty === "tentative" ? "tentative" : "explicit",
              removeCodes,
              candidates,
            };
            pendingTheoryClues.set(pending.id, pending);
            return [pending];
          });

          const allPending = [...additions, ...revisions];
          if (!summaryRequested && allPending.length) {
            let autoApplied = 0;
            let retainedUncertain = 0;
            for (const clue of allPending) {
              const best = clue.candidates[0];
              const second = clue.candidates[1];
              const exactEnough = Boolean(
                best && clue.layer !== "6" && clue.certainty === "explicit" && (
                  best.retrievalScore >= 180 && !second
                ),
              );
              if (exactEnough && best) {
                if (clue.kind === "revision" && clue.removeCodes.length) {
                  currentCanvas[clue.layer] = currentCanvas[clue.layer].filter(
                    (item) => !clue.removeCodes.includes(item.code),
                  );
                }
                if (clue.layer === "1") {
                  currentCanvas[clue.layer] = currentCanvas[clue.layer].filter(
                    (item) => entryByCode.get(item.code)?.groupCode !== best.groupCode,
                  );
                }
                if (best.parentCode) {
                  currentCanvas[clue.layer] = currentCanvas[clue.layer].filter(
                    (item) => item.code !== best.parentCode,
                  );
                }
                currentCanvas = applyCanvasChanges(currentCanvas, [{
                  layer: clue.layer,
                  codes: [best.code],
                  mode: "add",
                  evidence: clue.evidence,
                  evidenceQuotes: [clue.evidence],
                  confidence: "high",
                  rationale: "用户原词与该理论条目的定义直接匹配，且没有相近候选竞争",
                  status: "proposed",
                  sourceTurnIds: [contextPacket?.turnId || requestId],
                }], "ai");
                autoApplied += 1;
              } else {
                retainedUncertain += 1;
                summaryUncertainties.push({
                  domain: clue.layer,
                  description: clue.observation || `${summaryDomainLabels[clue.layer]}的具体含义`,
                  reason: "普通轮次不再为理论候选额外调用长上下文选择器，证据不足时暂不落码",
                  competingCodes: clue.candidates.slice(0, 4).map((candidate) => candidate.code),
                });
              }
              if (exactEnough) pendingTheoryClues.delete(clue.id);
            }
            if (pendingTheoryClues.size === 0) {
              traces.push({
                tool: "coding_budget_guard",
                label: `普通轮次控制编码调用 ${autoApplied ? `自动写入 ${autoApplied} 项` : "暂不写入"}`,
                detail: retainedUncertain
                  ? `${retainedUncertain} 项候选保留为未确认，不追加理论选择模型调用`
                  : "候选与用户明确原词高度匹配，已在服务端通过证据门槛",
              });
            }
          }
          traces.push({
            tool: toolCall.function.name,
            label: allPending.length ? `检索理论候选 ${allPending.length} 组` : "已核对本轮信息",
            detail: allPending.length
              ? allPending.map((clue) => `${layerLabels[clue.layer]}：${clue.observation || "移除旧理解"}`).join("、")
              : "没有发现需要新增或修订的理论线索",
          });
          traces.push({
            tool: "dialogue_observer",
            label: `观察会话 · ${dialoguePlan.moveLabel}`,
            detail: `${turnObservation.situationMap.episodes.length} 个情境 · ${turnObservation.topicEntrances.length} 个入口 · ${turnObservation.situationMap.relation} · ${turnObservation.calibration.status}`,
          });
          if (dialoguePlan.trajectory.transition !== "stay") {
            traces.push({
              tool: "conversation_agenda",
              label: dialoguePlan.trajectory.transition === "offer_direction"
                ? "AI 主动提出相邻方向"
                : "从已确认点推进议程",
              detail: `${dialoguePlan.trajectory.transition} · ${dialoguePlan.trajectory.requiredProgress}`,
            });
          }
          if (ignoredOutOfScopeEvidence > 0) {
            traces.push({
              tool: "observer_evidence_guard",
              label: `忽略 ${ignoredOutOfScopeEvidence} 条历史重复线索`,
              detail: fullHistoryAudit
                ? "证据没有出现在用户对话中"
                : "普通轮次只允许最新用户消息产生新增或修订",
            });
          }
          const needsCompletionAuditRecovery = Boolean(
            summaryRequested &&
            auditCalls === 1 &&
            !completionAuditRecoveryUsed &&
            allPending.length === 0 &&
            canvasCoverage(currentCanvas) === 0,
          );
          if (needsCompletionAuditRecovery) {
            completionAuditRecoveryUsed = true;
            hasAuditedConversation = false;
            traces.push({
              tool: "completion_audit_recovery",
              label: "空画布触发一次聚焦复核",
              detail: "第一次完整历史审计没有提取线索；重新对照用户原话，但仍允许证据不足时留空",
            });
          }
          result = {
            ontologyVersion,
            principles: ontologyPrinciples,
            dialogueState: conversationState,
            observation: turnObservation,
            evidencePolicy: {
              scope: fullHistoryAudit ? "full_history" : "latest_user_turn",
              ignoredOutOfScopeEvidence,
            },
            dialoguePlan: dialoguePlanModelView(dialoguePlan, turnObservation),
            dialogueInstructions: dialoguePlanPrompt(dialoguePlan, turnObservation),
            clues: allPending.map((clue) => ({
              clueId: clue.id,
              kind: clue.kind,
              layer: clue.layer,
              layerLabel: layerLabels[clue.layer],
              observation: clue.observation,
              evidence: clue.evidence,
              certainty: clue.certainty,
              removeCodes: clue.removeCodes,
              layerRule: layerTheoryRules[clue.layer],
              candidates: orderedCandidateViews(clue.candidates),
            })),
            instruction: needsCompletionAuditRecovery
              ? "第一次审计没有形成线索且当前画布为空。下一步会再做一次聚焦复核；不要提前总结。"
              : pendingTheoryClues.size > 0
              ? "逐个 clueId 对照候选的 definition、boundary 与 layerRule，然后调用 select_theory_codes。所有 clueId 都必须 selection、removal 或 abstention 三选一。"
              : allPending.length
                ? "服务端已按普通轮次预算完成证据门槛；不再追加理论选择调用，直接围绕用户当前内容自然回应。"
                : "本轮没有待编码线索，可以直接根据当前阶段回复。",
          };
        } else if (toolCall.function.name === "search_emotion_codebook") {
          const queries = stringList(args.queries, 5);
          if (!validLayer(args.layer) || !queries.length) {
            result = { error: "layer 或 queries 无效" };
          } else {
            const candidates = searchTheoryCodebook(
              args.layer,
              queries,
              typeof args.limit === "number" ? args.limit : 10,
            );
            const clueId = typeof args.clueId === "string" ? args.clueId : "";
            const pending = pendingTheoryClues.get(clueId);
            if (pending && pending.layer === args.layer) {
              const merged = new Map(pending.candidates.map((candidate) => [candidate.code, candidate]));
              for (const candidate of candidates) merged.set(candidate.code, candidate);
              pending.candidates = [...merged.values()].slice(0, 16);
            }
            traces.push({
              tool: toolCall.function.name,
              label: `补充查阅${layerLabels[args.layer]}`,
              detail: `${queries.join("/")} → ${candidates.map((entry) => entry.label).join("、")}`,
            });
            result = {
              clueId: pending?.id || null,
              layer: args.layer,
              layerLabel: layerLabels[args.layer],
              layerRule: layerTheoryRules[args.layer],
              candidates: orderedCandidateViews(candidates),
              instruction: "检索只扩大候选集合，不代表排名靠前者正确；仍需调用 select_theory_codes。",
            };
          }
        } else if (toolCall.function.name === "select_theory_codes") {
          const previous = JSON.stringify(currentCanvas);
          const handled = new Set<string>();
          const selected: Array<Record<string, unknown>> = [];
          const removed: Array<Record<string, unknown>> = [];
          const abstained: Array<Record<string, unknown>> = [];
          const rejected: Array<Record<string, unknown>> = [];

          const rawDecisions = Array.isArray(args.decisions)
            ? args.decisions.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
            : [];
          const rawSelections = [
            ...(Array.isArray(args.selections) ? args.selections : []),
            ...rawDecisions.filter((item) => item.decision === "select"),
          ].slice(0, 24);
          for (const rawSelection of rawSelections) {
            if (!rawSelection || typeof rawSelection !== "object") continue;
            const selection = rawSelection as Record<string, unknown>;
            const clueId = typeof selection.clueId === "string" ? selection.clueId : "";
            const code = typeof selection.code === "string" ? selection.code : "";
            const rationale = typeof selection.rationale === "string"
              ? selection.rationale.trim().slice(0, 240)
              : "";
            const pending = pendingTheoryClues.get(clueId);
            const candidate = pending?.candidates.find((item) => item.code === code);
            if (!pending || !candidate || !rationale || handled.has(clueId)) {
              rejected.push({ clueId, code, reason: "线索、候选或理论对照理由无效" });
              continue;
            }
            if (userRejectedCanvasCodes.has(`${pending.layer}:${candidate.code}`)) {
              handled.add(clueId);
              rejected.push({
                clueId,
                code,
                reason: "用户已在当前画布中撤回该编码；没有用户重新加入前不自动写回",
              });
              continue;
            }
            if (
              candidate.code.startsWith("3.") &&
              candidate.code.endsWith(".00") &&
              currentCanvas[pending.layer].some(
                (item) => item.code.startsWith(candidate.groupCode) && !item.code.endsWith(".00"),
              )
            ) {
              rejected.push({ clueId, code, reason: "已有同家族具体情绪时不能降级追加家族码" });
              continue;
            }

            if (pending.kind === "revision" && pending.removeCodes.length) {
              currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
                (item) => !pending.removeCodes.includes(item.code),
              );
            }
            if (pending.layer === "1") {
              currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
                (item) => entryByCode.get(item.code)?.groupCode !== candidate.groupCode,
              );
            }
            if (candidate.parentCode) {
              currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
                (item) => item.code !== candidate.parentCode,
              );
            }
            const confidence: CanvasItemConfidence = selection.confidence === "high" ? "high" : "medium";
            const submittedRelation = selection.relation;
            const relation: CanvasItemRelation = pending.layer === "6" && (
              submittedRelation === "opposed" || submittedRelation === "considered" ||
              submittedRelation === "inhibited"
            ) ? submittedRelation : "enacted";
            const relationEvidence = typeof selection.relationEvidence === "string"
              ? selection.relationEvidence.trim().slice(0, 500)
              : "";
            if (
              relation !== "enacted" && (
                !relationEvidence ||
                !normalizeEvidenceText(pending.evidence).includes(normalizeEvidenceText(relationEvidence))
              )
            ) {
              rejected.push({
                clueId,
                code,
                reason: "非正向行动关系缺少可在用户原话中定位的关系证据",
              });
              continue;
            }
            const change: CanvasChange = {
              layer: pending.layer,
              codes: [candidate.code],
              mode: "add",
              evidence: relationEvidence || pending.evidence,
              relation,
              evidenceQuotes: [relationEvidence || pending.evidence],
              confidence,
              rationale,
              status: "proposed",
              sourceTurnIds: [contextPacket?.turnId || requestId],
            };
            currentCanvas = applyCanvasChanges(currentCanvas, [change], "ai");
            handled.add(clueId);
            selected.push({
              clueId,
              layer: pending.layer,
              code: candidate.code,
              label: candidate.label,
              definition: candidate.definition,
              boundary: candidate.boundary,
              confidence,
              relation,
              rationale,
              evidence: pending.evidence,
              replacedCodes: pending.removeCodes,
            });
          }

          const rawRemovals = [
            ...(Array.isArray(args.removals) ? args.removals : []),
            ...rawDecisions
              .filter((item) => item.decision === "remove")
              .map((item) => ({ clueId: item.clueId, rationale: item.rationale })),
          ].slice(0, 12);
          for (const rawRemoval of rawRemovals) {
            if (!rawRemoval || typeof rawRemoval !== "object") continue;
            const removal = rawRemoval as Record<string, unknown>;
            const clueId = typeof removal.clueId === "string" ? removal.clueId : "";
            const rationale = typeof removal.rationale === "string"
              ? removal.rationale.trim().slice(0, 240)
              : "";
            const pending = pendingTheoryClues.get(clueId);
            if (!pending || pending.kind !== "revision" || !pending.removeCodes.length || !rationale || handled.has(clueId)) {
              rejected.push({ clueId, reason: "移除请求没有对应的明确修订证据" });
              continue;
            }
            currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
              (item) => !pending.removeCodes.includes(item.code),
            );
            handled.add(clueId);
            removed.push({
              clueId,
              layer: pending.layer,
              removedCodes: pending.removeCodes,
              rationale,
              evidence: pending.evidence,
            });
          }

          const rawAbstentions = [
            ...(Array.isArray(args.abstentions) ? args.abstentions : []),
            ...rawDecisions
              .filter((item) => item.decision === "abstain")
              .map((item) => ({
                clueId: item.clueId,
                competingCodes: [],
                reason: item.rationale,
                clarificationQuestion: "",
              })),
          ].slice(0, 24);
          for (const rawAbstention of rawAbstentions) {
            if (!rawAbstention || typeof rawAbstention !== "object") continue;
            const abstention = rawAbstention as Record<string, unknown>;
            const clueId = typeof abstention.clueId === "string" ? abstention.clueId : "";
            const pending = pendingTheoryClues.get(clueId);
            const reason = typeof abstention.reason === "string"
              ? abstention.reason.trim().slice(0, 240)
              : "";
            const question = typeof abstention.clarificationQuestion === "string"
              ? abstention.clarificationQuestion.trim().slice(0, 240)
              : "";
            if (!pending || !reason || handled.has(clueId)) {
              rejected.push({ clueId, reason: "放弃判断缺少线索或边界说明" });
              continue;
            }
            if (pending.kind === "revision" && pending.removeCodes.length) {
              currentCanvas[pending.layer] = currentCanvas[pending.layer].filter(
                (item) => !pending.removeCodes.includes(item.code),
              );
              removed.push({
                clueId,
                layer: pending.layer,
                removedCodes: pending.removeCodes,
                rationale: "旧编码已被用户否认；替代编码因理论边界不清而暂不写入",
                evidence: pending.evidence,
              });
            }
            const candidateCodes = new Set(pending.candidates.map((candidate) => candidate.code));
            const competingCodes = stringList(abstention.competingCodes, 6)
              .filter((code) => candidateCodes.has(code));
            handled.add(clueId);
            if (!clarificationQuestion && question) clarificationQuestion = question;
            abstained.push({
              clueId,
              layer: pending.layer,
              competingCodes,
              competingDefinitions: competingCodes.map((code) => {
                const entry = entryByCode.get(code);
                return entry ? { code, label: entry.label, definition: entry.definition } : { code };
              }),
              reason,
              clarificationQuestion: question,
            });
            const competingLabels = competingCodes.map(
              (code) => entryByCode.get(code)?.label || code,
            );
            summaryUncertainties.push({
              domain: pending.layer,
              description: competingLabels.length > 1
                ? `${summaryDomainLabels[pending.layer]}更接近${chineseList(competingLabels)}中的哪一种`
                : pending.observation || `${summaryDomainLabels[pending.layer]}的具体含义`,
              reason,
              competingCodes,
            });
          }

          const protocolFailure = handled.size === 0 && pendingTheoryClues.size > 0;
          if (protocolFailure) {
            currentCanvas = sanitizeCanvas(JSON.parse(previous));
            theoryProtocolFailures += 1;
            traces.push({
              tool: "tool_protocol_guard",
              label: "咨询师画布决定无效",
              detail: rejected.map((item) => item.reason).join("、") || "没有为待处理 clueId 提交可识别的选择、放弃或移除决定",
            });
            if (theoryProtocolFailures >= 2) {
              throw new ConsultantCallError(
                "model_tool_protocol_invalid",
                "consultant returned two semantically invalid select_theory_codes results",
              );
            }
            result = {
              error: "画布工具参数可以解析，但没有处理任何待判断线索",
              code: "select_theory_decisions_invalid",
              rejected,
              remainingClueIds: [...pendingTheoryClues.keys()],
              instruction: "这不是用户证据不足。请按 remainingClueIds 原样提交 decisions，并确保每项使用有效 clueId 和候选 code；无法区分时明确 abstain。",
            };
          } else {
            theorySelectionAttempts += 1;
            for (const clueId of handled) pendingTheoryClues.delete(clueId);
            const selectedDetails = selected.map((item) => `${item.code} ${item.label}`);
            const removedDetails = removed.flatMap((item) =>
              (item.removedCodes as string[]).map((code) => `移除 ${entryByCode.get(code)?.label || code}`),
            );
            traces.push({
              tool: toolCall.function.name,
              label: selected.length || removed.length
                ? `理论对照更新 ${selected.length + removed.length} 项`
                : abstained.length ? `保留不确定 ${abstained.length} 项` : "理论对照未完成",
              detail: [...selectedDetails, ...removedDetails].join("、") ||
                abstained.map((item) => item.reason).join("、") ||
                rejected.map((item) => item.reason).join("、"),
            });
            result = {
              changed: previous !== JSON.stringify(currentCanvas),
              selected,
              removed,
              abstentions: abstained,
              rejected,
              remainingClueIds: [...pendingTheoryClues.keys()],
              currentCanvas: readableCanvas(currentCanvas),
              dialoguePlan: dialoguePlanModelView(dialoguePlan, turnObservation),
              dialogueInstructions: dialoguePlanPrompt(dialoguePlan, turnObservation),
              instruction: pendingTheoryClues.size
                ? "仍有线索未处理，请再次调用 select_theory_codes，不能直接回复。"
                : effectiveSessionCommand === "checkpoint" ||
                    effectiveSessionCommand === "finish"
                  ? "理论对照完成。下一步调用 compose_emotion_summary，按固定证据协议生成完整描述。"
                : clarificationQuestion
                  ? `没有足够证据落码。回复时使用这个区分问题，不要另加第二个问题：${clarificationQuestion}`
                  : "理论对照完成，可以围绕当前阶段自然回应。",
            };
          }
        } else if (toolCall.function.name === "compose_emotion_summary") {
          summaryAttempts += 1;
          if (!hasAuditedConversation || pendingTheoryClues.size > 0) {
            result = {
              error: "总结前必须先审计完整对话并处理所有理论候选",
              remainingClueIds: [...pendingTheoryClues.keys()],
            };
          } else {
            const context = sanitizeSummaryContext(args.context, evidenceMessages, conversationState);
            const changes = sanitizeSummaryChanges(args.changes, evidenceMessages);
            const unknowns = dedupeSummaryUnknowns([
              ...summaryUncertainties,
              ...sanitizeSummaryUnknowns(args.unknowns),
            ]);
            const narrative = sanitizeSummaryNarrativeUnits(
              args.narrativeUnits,
              evidenceMessages,
              currentCanvas,
            );
            if (narrative.units.length) latestSafeNarrativeUnits = narrative.units;
            const requiresBoundary = unknowns.length > 0 || summaryTentativeUnknowns(currentCanvas).length > 0;
            if (requiresBoundary && !narrative.units.some((unit) => unit.domain === "boundary")) {
              narrative.units.push(neutralBoundaryUnit(context, unknowns));
              narrative.corrections.push("存在待确认信息，服务端已补充中性的理解边界");
            }
            if (narrative.corrections.length) {
              traces.push({
                tool: "summary_soft_guard",
                label: `自动修正总结 ${narrative.corrections.length} 处`,
                detail: narrative.corrections.slice(0, 3).join("；"),
              });
            }
            if (narrative.hardErrors.length) {
              traces.push({
                tool: toolCall.function.name,
                label: "完整描述未通过证据校验",
                detail: narrative.hardErrors.slice(0, 3).join("；"),
              });
              if (summaryAttempts >= 2) {
                fallbackUsed = true;
                completedSummary = buildFallbackEmotionSummary(
                  currentCanvas,
                  context,
                  narrative.units.length ? narrative.units : latestSafeNarrativeUnits,
                  changes,
                  unknowns,
                  conversationState,
                  evidenceMessages,
                );
                traces.push({
                  tool: "summary_fallback",
                  label: "采用安全降级描述",
                  detail: "两次总结仍存在硬性证据问题，已只保留通过校验的内容",
                });
                result = {
                  protocol: "psychological-formulation-v3-fallback",
                  summary: completedSummary,
                  validationErrors: narrative.hardErrors,
                  instruction: "已生成安全降级描述，不再调用总结工具。",
                };
              } else {
                result = {
                  error: "情景复述未通过固定规则",
                  validationErrors: narrative.hardErrors,
                  allowedRelatedCodes: canvasRelatedCodesByNarrativeDomain(currentCanvas),
                  instruction:
                    "只重写一次：逐句使用真实用户原话；relatedCodes 只能从 allowedRelatedCodes 对应 domain 中选取，可以为空。删除未经确认的事实、因果、诊断、建议和后台术语。段落顺序、保留措辞和漏用编码由服务端处理，不必为此重写。",
                };
              }
            } else {
              completedSummary = buildEmotionSummary(
                currentCanvas,
                context,
                narrative.units,
                changes,
                unknowns,
              );
              traces.push({
                tool: toolCall.function.name,
                label: "生成情景化完整描述",
                detail: `${context.text} · ${narrative.units.length} 个证据单元 · ${completedSummary.unknowns.length} 项保留不确定`,
              });
              result = {
                protocol: "psychological-formulation-v3",
                summary: completedSummary,
                instruction: "服务端已逐句校验并生成情景化复述，不需要再自由改写。",
              };
            }
          }
        } else {
          result = { error: "未知工具" };
        }

        modelMessages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });

        if (
          toolCall.function.name === "record_emotion_clues" &&
          completionAuditRecoveryUsed &&
          auditCalls === 1 &&
          !hasAuditedConversation
        ) {
          const excerpts = completionAuditEvidenceExcerpts(evidenceMessages);
          modelMessages.push({
            role: "system",
            content: `第一次完整历史审计返回了零条线索，当前画布也为空。请做且只做一次聚焦复核：重新阅读下列用户原话，寻找其中已经明确说出的整体状态、身体或行为信号、情绪、意义、需要与回应行动。一个片段可以支持多个层，但每条 evidence 都要能在原话中逐字核对；不要把页面操作指令、你的既往回复或合理推测当成证据，也不要为了增加层数勉强落码。确实没有可编码内容时仍可返回空数组。\n\n用户原话摘录：\n${excerpts || "（没有找到可用于复核的实质性用户片段）"}`,
          });
        }

        finalizeConvergence();

        if (completedSummary) {
          const summaryStyle = await finalizeConsultantReply({
            config,
            replyMessages: summaryReplyMessages(completedSummary, effectiveSessionCommand),
            recentAssistantMessages: clientMessages.filter((item) => item.role === "assistant").slice(-3).map((item) => item.content),
            conversationMessages: clientMessages,
            compiledStyle,
            enabled: false,
            sourcePath: "summary",
            maxQuestions: 0,
            protectedUserText: latestUserContent,
          });
          const replyMessages = summaryStyle.replyMessages;
          return Response.json({
            reply: replyMessages.join("\n\n"),
            replyMessages,
            canvas: currentCanvas,
            traces,
            conversationState,
            clarificationQuestion,
            summary: completedSummary,
            summaryProtocol: fallbackUsed
              ? "psychological-formulation-v3-fallback"
              : "psychological-formulation-v3",
            model: responseModel,
            latencyMs: Date.now() - startedAt,
            usage,
            sessionComplete: effectiveSessionCommand === "finish",
            coverage: canvasCoverage(currentCanvas),
            conversationIntent,
            speaker: "consultant",
            styleDiagnostics: summaryStyle.diagnostics,
            convergenceReminder: false,
            ...completionCanvasResponse(currentCanvas, effectiveSessionCommand),
            diagnostics: diagnostics(fallbackUsed ? "summary_fallback" : "summary_complete"),
          });
        }
      }
    }

    fallbackUsed = true;
    traces.push({
      tool: "tool_loop_guard",
      label: "后台处理已安全停止",
      detail: "本轮达到有限状态机上限，未继续调用工具",
    });
    console.warn(JSON.stringify({
      requestId,
      event: "tool_loop_prevented",
      toolCalls: processedToolCalls,
      auditCalls,
      theorySelectionAttempts,
      theoryProtocolFailures,
      summaryAttempts,
      pendingTheoryClues: pendingTheoryClues.size,
    }));
    const rawSafeReplyMessages = summaryRequested
      ? [
          "本轮还没有形成一份足够可靠的完整描述，所以我先不强行补出结论。",
          "已经确认的对话和编码都会保留，之后仍然可以继续修正。",
        ]
      : [
          "后台处理已经安全停下，这一轮没有强行写入新的判断。",
          "现有对话和编码都已保留，你可以从刚才愿意说的地方继续。",
        ];
    const fallbackStyle = await finalizeConsultantReply({
      config,
      replyMessages: rawSafeReplyMessages,
      recentAssistantMessages: clientMessages.filter((item) => item.role === "assistant").slice(-3).map((item) => item.content),
      conversationMessages: clientMessages,
      compiledStyle,
      enabled: styleControlEnabled && !summaryRequested,
      sourcePath: "fallback",
      recentQuestionTurns: conversationState.consecutiveQuestions,
      maxQuestions: 0,
      protectedUserText: latestUserContent,
    });
    const safeReplyMessages = fallbackStyle.replyMessages;
    return Response.json({
      reply: safeReplyMessages.join("\n\n"),
      replyMessages: safeReplyMessages,
      canvas: currentCanvas,
      traces,
      conversationState,
      clarificationQuestion,
      model: responseModel,
      latencyMs: Date.now() - startedAt,
      usage,
      sessionComplete: effectiveSessionCommand === "finish",
      coverage: canvasCoverage(currentCanvas),
      conversationIntent,
      speaker: "consultant",
      styleDiagnostics: fallbackStyle.diagnostics,
      convergenceReminder: false,
      ...(summaryRequested ? completionCanvasResponse(currentCanvas, effectiveSessionCommand) : {}),
      errorCode: "tool_loop_prevented",
      diagnostics: diagnostics("tool_loop_prevented"),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "未知错误";
    const code = error instanceof ConsultantCallError
      ? error.code
      : /DeepSeek|fetch|timeout|超时|API 返回/i.test(message)
        ? "model_api_unavailable"
        : "server_error";
    const publicMessage = code === "model_tool_protocol_invalid"
      ? "咨询师模型没有返回有效的画布决定。系统没有把协议失败当成证据不足，也没有写入或结束本次对话。请重试或重新检测咨询师 API。"
      : code === "model_output_invalid"
      ? "这次回复没有完整生成，请重试。当前对话和已有记录仍会保留。"
      : code === "model_api_unavailable"
        ? "咨询师服务暂时没有返回有效内容，请稍后重试。"
        : "这次处理没有完成，请重试。";
    console.error(JSON.stringify({
      requestId,
      event: code,
      message,
    }));
    return Response.json({
      code,
      error: publicMessage,
      diagnostics: {
        requestId,
        phase: "failed",
        recoverable: true,
      },
    }, {
      status: code === "model_output_invalid" || code === "model_tool_protocol_invalid"
        ? 502
        : code === "model_api_unavailable" ? 503 : 500,
    });
  }
}
