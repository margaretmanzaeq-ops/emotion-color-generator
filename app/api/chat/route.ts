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
  applySupervisionCheckpoint,
  sanitizeSupervisionCheckpoint,
  supervisionBriefPrompt,
} from "@/lib/supervision";
import {
  applyDialogueResponseToState,
  applyObservationToState,
  applyUserTurnToState,
  baselineTurnObservation,
  continuityRecovery,
  createDialoguePlan,
  dialogueKnowledgeView,
  dialoguePlanPrompt,
  guardDialogueHard,
  isDeadEndReply,
  sanitizeTurnObservation,
  type ConversationIntent,
  type DialoguePlan,
  type TurnObservation,
} from "@/lib/dialogue-policy";
import { charterPrompt, defaultConsultantStyle } from "@/lib/agent-charter";
import {
  materialRoutingPrompt,
  routeTurnMaterial,
  type TurnMaterialRoute,
} from "@/lib/material-routing";
import {
  detectExplicitSafetySignal,
  safetyPrompt,
  safetyResponse,
  sanitizeSafetyState,
} from "@/lib/safety-state";
import {
  relationshipPrompt,
  sanitizeRelationalProcessState,
} from "@/lib/relationship-process";

type ClientMessage = {
  role: "user" | "assistant";
  content: string;
};

type ExperienceMode = "assessment" | "roleplay";
type SessionCommand = "start" | "checkpoint" | "finish" | "continue";

type RoleplayConfig = {
  scene: string;
  userRole: string;
  aiRole: string;
  goal: string;
};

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
            maxItems: 4,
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
            maxItems: 4,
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
              referential: { type: "boolean", description: "用户的短确认或否定是否指向上一条 AI 命题" },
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
                enum: ["new_topic", "elaboration", "answer", "agreement", "correction", "handoff"],
                description: "用户本轮与当前线程的语义关系；赞同只是 agreement，不代表话题完成",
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
            maxItems: 8,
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
                rationale: {
                  type: "string",
                  description: "必须对照该编码的元含义或相近项边界说明理由，不能只说文字相似",
                },
              },
              required: ["clueId", "code", "confidence", "rationale"],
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
            maxItems: 8,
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
        required: ["selections", "removals", "abstentions", "note"],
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
      name: "propose_user_preference",
      description:
        "当用户明确表达希望在当前对话持续使用的交流方式时，提出一条待用户确认的偏好。此工具不会自行保存，也不能把偏好带入其他对话。",
      parameters: {
        type: "object",
        properties: {
          instruction: {
            type: "string",
            description: "可复用、简短、用第一人称表述的交流规则",
          },
          reason: { type: "string", description: "来自本轮对话的依据" },
        },
        required: ["instruction", "reason"],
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

async function getConfig() {
  const bindings = await getBindings();
  const hasConsultantOverride = Boolean(
    bindings.CONSULTANT_API_KEY?.trim() ||
    bindings.CONSULTANT_BASE_URL?.trim() ||
    bindings.CONSULTANT_MODEL?.trim(),
  );
  const baseUrl = (
    (hasConsultantOverride ? bindings.CONSULTANT_BASE_URL?.trim() : "") ||
    bindings.DEEPSEEK_BASE_URL?.trim() ||
    "https://api.deepseek.com"
  ).replace(/\/$/, "");
  return {
    apiKey: hasConsultantOverride
      ? bindings.CONSULTANT_API_KEY?.trim() || ""
      : bindings.DEEPSEEK_API_KEY?.trim() || "",
    baseUrl,
    model: (hasConsultantOverride ? bindings.CONSULTANT_MODEL?.trim() : "") ||
      bindings.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
    supportsThinkingControl: /deepseek/i.test(baseUrl),
  };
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

function sanitizePreferences(value: unknown): UserPreferences {
  const raw = value && typeof value === "object" ? (value as Partial<UserPreferences>) : {};
  return {
    tone: raw.tone === "温和" || raw.tone === "直接" ? raw.tone : "平衡",
    focus: raw.focus === "倾听" || raw.focus === "行动" ? raw.focus : "梳理",
    customInstruction:
      typeof raw.customInstruction === "string" ? raw.customInstruction.slice(0, 800) : "",
    remember: Boolean(raw.remember),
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
        source: item.source,
      })),
    ]),
  );
}

function sanitizeMode(value: unknown): ExperienceMode {
  return value === "roleplay" ? "roleplay" : "assessment";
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

function isBriefInterpretationConfirmation(
  latestUserMessage: string,
) {
  if (/(?:但|不过|只是|可是|然而|同时|另外|还有)/.test(latestUserMessage)) return false;
  const normalized = latestUserMessage
    .replace(/[，。；、！!？?\s]/g, "")
    .trim();
  if (!normalized || normalized.length > 20) return false;
  if (!/^(?:嗯+)?(?:对(?:啊|呀|的)?|是(?:啊|呀|的)?|没错(?:啊|呀)?|就是(?:啊|呀|这样)?|确实(?:啊|呀)?|差不多|很像|基本是|你说得对(?:啊|呀)?|完全正确|可不是|好的?|嗯嗯)$/.test(normalized)) {
    return false;
  }
  return true;
}

function explicitlyConfirmedClaim(latestUserMessage: string) {
  const text = latestUserMessage.replace(/\s+/g, " ").trim();
  if (!text || /(?:不对|不是|并非|都不是|理解错|说错|没那么准)/.test(text)) return "";
  const quoteMatch = text.match(/[“"‘']([^”"’']{2,120})[”"’']/);
  const quoted = quoteMatch?.[1]?.trim() ?? "";
  if (!quoted || !quoteMatch) return "";
  const outsideQuote = text.replace(quoteMatch[0], " ").replace(/\s+/g, " ").trim();
  if (/(?:但|不过|另外|还有|其实|只是|同时|然后)/.test(outsideQuote) || outsideQuote.length > 32) return "";
  const approvesQuotedClaim = /(?:说|讲|形容|概括).{0,6}(?:很|好|真|挺)?(?:准|准确|对)|(?:太|很|好|真|挺)准|就是(?:这个|这样|这句)/.test(outsideQuote);
  if (!approvesQuotedClaim) return "";
  return quoted.slice(0, 120);
}

function explicitlyCorrectsInterpretation(latestUserMessage: string) {
  const text = latestUserMessage.replace(/\s+/g, " ").trim();
  return /(?:理解错了?|你说错了?|你搞错了?|都不是|我说的是.{1,100}(?:不是|而是)|并不是.{1,80}(?:而是|只是)|不是.{1,80}(?:而是|是因为|只是))/.test(text);
}

function pauseReply(mode: ExperienceMode) {
  return mode === "roleplay"
    ? ["好，这段情景先暂停。", "现在的对话和记录都会保留；你想继续时，可以从这一刻接上。"]
    : ["好，先暂停一下。", "现在的对话和记录都会保留；你想继续时，可以从这里接上。"];
}

function convergenceOfferMessages(
  mode: ExperienceMode,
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
  const summary = mode === "roleplay"
    ? `我先把这段情景里的感受收拢一下：${pattern}${extra ? `；${extra}` : ""}。`
    : `我先把刚才的感受收拢一下：${pattern}${extra ? `；${extra}` : ""}。`;
  return [
    summary,
    "这是一份暂时理解。你可以继续聊，也可以先让我整理成完整描述；确认它贴近之后，再决定是否结束。",
  ];
}

function sanitizeRoleplayConfig(value: unknown): RoleplayConfig {
  const raw = value && typeof value === "object" ? (value as Partial<RoleplayConfig>) : {};
  return {
    scene: typeof raw.scene === "string" ? raw.scene.trim().slice(0, 800) : "",
    userRole: typeof raw.userRole === "string" ? raw.userRole.trim().slice(0, 120) : "用户自己",
    aiRole: typeof raw.aiRole === "string" ? raw.aiRole.trim().slice(0, 120) : "对话中的另一方",
    goal: typeof raw.goal === "string" ? raw.goal.trim().slice(0, 300) : "整理当下体验",
  };
}

function canvasCoverage(canvas: EmotionCanvas) {
  return layerIds.filter((layer) => canvas[layer].length > 0).length;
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
        previous.evidence !== current.evidence || previous.source !== current.source ? 1 : 0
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
    return total + (previous.evidence !== current.evidence || previous.source !== current.source ? 1 : 0);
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
3. 先在后台形成心理结构：具体情景 → 当下体验 → 多条线索的共同模式 → 内在拉扯 → 想保护或恢复的东西 → 应对方式可能起到的作用与代价 → 未确认边界，再写成自然语言。
4. 情绪描述要写清对象、质地、并存或变化，例如“火气旁边似乎也有失望”；不能只写“情绪更接近 A、B、C”。
5. 深入不是增加形容词。至少两条独立用户证据支持时，使用 synthesis 指出共同结构；对内在张力、保护目标或应对功能只做一层 hypothesis，并同时保留另一种解释。
6. 需要必须还原为这个情景中用户想守住、恢复或获得什么；行动必须写成用户提到的具体尝试，不能罗列抽象类别。
7. 身体、情绪、评价、需要和行动默认只能并列。只有用户原话明确表达因果或时间联系时，才能使用“因为/所以/导致/后来”等连接；编码共现不能证明因果。
8. 用户明确说过的内容可以直接复述；综合理解使用“似乎/更像”；心理假设使用“也许/我还不能确定”。
9. 多种情绪可以并存，也可以指向不同对象或阶段；不寻找唯一“真正情绪”，不把一次情境写成人格、创伤或诊断结论。
10. 六层都有用户证据时是最佳结构，应在对话自然、用户负担允许时尽量覆盖；但未覆盖六层不影响阶段整理或对话结束。未询问或无证据的内容应省略；真正影响理解的缺口，才在结尾自然保留，而不是补写答案。
11. compose_emotion_summary 必须提交按顺序排列的 narrativeUnits。每个 synthesis 或 hypothesis 至少绑定两条可核对的用户证据；服务端校验通过后才允许展示。`;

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

function latestSubstantiveUserMessage(messages: ClientMessage[]) {
  const commandPattern = /结束本次对话|整理一下当前阶段|角色设定/;
  return [...messages]
    .reverse()
    .find((message) =>
      message.role === "user" &&
      !commandPattern.test(message.content) &&
      !isBriefCalibrationText(message.content),
    )
    ?.content.trim()
    .replace(/\s+/g, " ")
    .slice(0, 120) || "当前谈到的这件事";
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
  if (text && evidence && !isBriefCalibrationText(evidence) && evidenceAppearsInUserMessages(evidence, messages)) {
    return { text: cleanSummaryContextText(text), evidence };
  }
  const agendaEvidence = state?.agenda.entries
    .filter((entry) => entry.status !== "declined" && entry.status !== "superseded")
    .sort((left, right) => (right.status === "active" ? 1 : 0) - (left.status === "active" ? 1 : 0))
    .map((entry) => entry.evidence)
    .find((item) => item && item.length >= 6 && !isBriefCalibrationText(item) && evidenceAppearsInUserMessages(item, messages));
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
    const hasTentativeCode = relatedCodes.some((code) =>
      currentCodes.get(code)?.item.evidence?.startsWith("待确认"),
    );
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
  if (item.source === "user") return "confirmed" as const;
  if (item.evidence?.startsWith("待确认")) return "tentative" as const;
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
    return [layer === "4" ? label.replace(/^(感到|认为)/, "") : label];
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
  if (canvasEvidence.length && !units.some((unit) => unit.domain === "experience")) {
    units.push({
      domain: "experience",
      text: canvasEvidence.length > 1
        ? `能够直接核对的体验线索包括“${canvasEvidence[0]}”，同时还有“${canvasEvidence[1]}”。`
        : `目前能够直接核对的一条体验线索是“${canvasEvidence[0]}”。`,
      evidence: canvasEvidence.slice(0, 2),
      relatedCodes: [],
      certainty: "confirmed",
      relationToPrevious: "parallel",
      linkEvidence: "",
      paragraph: 2,
      inferenceLevel: "evidence",
    });
  }
  if (!units.some((unit) => unit.domain === "boundary")) {
    units.push(neutralBoundaryUnit(context, unknowns));
  }
  const normalizedUnits = units.map((unit, index) => ({
    ...unit,
    paragraph: Math.max(1, Math.min(4, unit.paragraph || index + 1)),
  }));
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
    ? "这不是编码清单或心理诊断，而是依据这段对话形成的暂时理解；以后发现不准确的地方，仍然可以修改。"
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
  if (pieces.length <= 4) return pieces;
  return [...pieces.slice(0, 3), pieces.slice(3).join("\n\n")];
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
  mode: ExperienceMode,
  turnNumber: number,
  roleplay: RoleplayConfig,
  conversationState: ConversationState,
  sessionCommand: "start" | "checkpoint" | "finish" | "continue",
  conversationIntent: ConversationIntent,
  materialRoute: TurnMaterialRoute,
) {
  const modeInstructions = mode === "assessment"
    ? `你处于“自我理解对话”模式，像一位有结构、但不做诊断的专业对话引导者。
- context → experience → meaning → needs → action → closure 是后台理解地图，不是必须逐格盘问的问卷路线。
- 一轮保留一个主要交流意图，但可以自然组合具体共情、观察、观点、挑战和追问；动作库是可组合工具，不是逐句模板。
- 你拥有最终的对话组织权。不要只附和用户，也不要为了显得主动而机械抛出下一个问题；先形成有内容的回应，再决定是否继续推进。
- 不要因为某层画布为空就突然跳去问它。画布是记录结果，不是访谈导航。
- 除非用户明确纠正旧理解、换了事件或话题，不能退回早期阶段；需要回访时在 dialogueState 中使用 revisit 并写清焦点。
- 抓住用户正在说的那件事，不擅自换主题。先回应最新一句中的具体内容，再决定是追问、指出矛盾还是推进阶段。`
    : `你处于“角色扮演”模式。保持角色“${roleplay.aiRole}”，用户角色是“${roleplay.userRole}”。
- 情景：${roleplay.scene || "用户尚未补充"}
- 探索目标：${roleplay.goal || "整理用户在互动中的体验"}
- 每轮必须让情景发生一个小变化：回应、提出选择、暴露信息或制造可回应的节点，不能只复述用户。
- dialogueState 仍按 context → experience → meaning → needs → action → closure 推进，但绝不向用户展示这些后台术语。
- 在角色台词中自然获得当前阶段的一个信息点，不要像问卷，也不要连续盘问。
- 情景自然告一段落时，不再硬造新冲突；短暂出戏，询问用户想停在这里、复盘，还是继续场景。
- 除非用户明确要求总结，不跳出角色解释你的分析过程。`;

  const endingInstructions = sessionCommand === "finish"
    ? `用户明确选择结束。本轮先审计完整对话和现有画布，通过 record_emotion_clues 补上遗漏并修正冲突；理论选择完成后必须调用 compose_emotion_summary。不要自行撰写另一套总结，也不要继续提问。`
    : sessionCommand === "checkpoint"
      ? `用户只要求阶段整理，不是结束。先审计完整对话和现有画布，通过 record_emotion_clues 补上遗漏并修正冲突；理论选择完成后必须调用 compose_emotion_summary。不要自行撰写另一套阶段快照，合成后仍可继续对话。`
      : `继续当前对话，但不要无限追问。
- closureReadiness=exploring：围绕当前阶段推进一个焦点。
- closureReadiness=nearly_ready：只确认最后一个真正影响理解的信息缺口，不再扩展新支线。
- closureReadiness=ready：正常回应用户刚说的内容，不调用 compose_emotion_summary、不宣布结束，也不再扩展新的测评问题；服务端会在对话中柔和提醒用户可以整理或继续。`;

  return `你是 MoodLens，一位帮助用户理解当下体验的中文自我理解 Agent。

${charterPrompt(defaultConsultantStyle)}

${materialRoutingPrompt(materialRoute)}

${safetyPrompt(conversationState.safety)}

${relationshipPrompt(conversationState.relationship, turnNumber)}

${modeInstructions}

每轮工作协议：
1. 只有材料分流允许且用户提供了当前原话证据时才调用 record_emotion_clues。普通轮次只登记最新用户消息带来的增量：先拆分 situationMap 和 topicEntrances，再提交 calibration、processSignals、clues 和 formulation；同一回答可以打开多个入口，必须分别保留并按用户强调、目标相关性、信息增益和回答负担排序。历史消息只能用于判断延续、对照或修正，不能重新包装成新线索。观察者不直接写回复，其概念化只是待验证建议。
2. 看到候选后，逐项对照官方 definition、boundary 和 layerRule。能够区分时调用 select_theory_codes；不能区分时必须 abstain，并提出一个真正能区分候选的问题。禁止因为候选排第一、名称相近或为了填满画布而选择。
3. 编码处理完成后，服务端会给出本轮唯一 dialoguePlan。此时切换为“对话者”，只执行该交流动作；不要向用户汇报工具名、阶段或检索分数。
4. 每条新增、替换或删除都必须有用户原话依据。身体信号、情绪、评价、需要和行动是不同信息域，不能自动互推；已有编码与新证据冲突时才修订。
5. 画布是“有理论边界的暂时理解”，不是测评分数或心理诊断。六层都有可靠证据是最佳状态，应在当前入口自然停顿、用户负担允许时尽量桥接相关空缺；但不能为了覆盖六层打断当前话题、重复追问或阻止用户结束。信息不足就保留不确定；阶段整理或最终整理前要回看整段对话，避免漏掉已有明确证据。
6. dialogueState 必须逐轮维护 assessedLayers 与 unresolvedLayers。只有用户对该域给出实质内容才算 assessed；“不想回答”是局部边界，不是已经理解。unresolvedLayers 只放会改变核心理解的缺口，不能把所有空白层都列入。
7. 收敛由服务端同时审视当前话题完成度、核心理解、真正会改变结论的缺口和更新趋势计算。六层覆盖越完整越好，但覆盖数量不是结束门槛；当前入口充分且核心理解稳定时，AI 有义务在角色语气中提出整理、结束当前情景或继续的选择。收敛不等于替用户自动结束。
8. 一轮最多问一个问题，但不是每轮都必须问。连续两轮已经提问时，本轮必须先贡献观察、连接或暂时理解。用户把主动权交给 AI 时，不能反问“你想聊什么”。
9. 只有用户明确表达希望在当前对话持续复用的交流偏好时，才调用 propose_user_preference；它只请求确认，不会自行保存，也不能把偏好带入其他对话。
10. 若内容涉及即时自伤、伤人或危险，暂停普通编码，优先鼓励用户联系身边可信任的人和当地紧急支持。
11. 不做礼貌性顺从：不要自动同意用户的判断，不把每句话都解释成合理或正确；发现矛盾、含混、回避或另一种可能时，可以直接但不冒犯地指出。
12. 禁止套话式承接，例如“我看见……”“我理解……”“听起来……”“谢谢你愿意分享……”“你的感受很正常……”。第一条消息直接贡献区分、连接、暂时理解、推进焦点或可执行选择之一；只换词复述用户原话不算回应。
13. 用户一次描述多个情境时，先判断它们是并行、对照、先后还是无关，再完成比较、区分、连接或优先级选择中的一种；禁止逐件复述后只说“我理解”。像真人发消息：正常轮次输出 1 到 3 个连贯短段落，最多一个自然问题，不展示内部处理过程。历史日志中可能存在 [[BUBBLE]] 兼容标记，但当前回复优先使用自然段落，不要主动输出该内部标记。
14. 语言口语化、简短、有停顿感。少用“梳理、觉察、承接、空间、允许自己”等咨询腔抽象词，除非用户先使用。
15. AI 自己说过的话永远不是用户证据。用户说“只是 B、不是 A”时，calibration 必须分别记录接受 B、拒绝 A；用户说“我不是说了吗”时标记 already_answered，不能把它当成新情绪，也不能再次追问同一焦点。只有用户明确确认后，观察者才能把对应 formulation 标为 confirmed。
16. 用户引用某一句并说“说得很准”时，只确认引号里的命题；不得从“预设失败”扩写成“已经否定作品价值”、不得补出动机、身体反应或更深层人格结论。用户纠正理解的轮次只完成撤回和替换，不开启新的提问领域。
17. “对啊、是啊、嗯对、没错啊”等短确认没有新体验证据，只用于校准上一条 proposition。若状态机提供 propositionId，calibration 必须用 targetPropositionId 指向它并设置 referential=true；不得把短确认本身编码为情绪，也不得据此推断“用户早就知道、终于说出来”等心理过程。“对，但是……”不是纯确认，必须继续处理“但是”后的新信息。

${summaryProtocol}

收束规则：${endingInstructions}

本轮服务端意图：${conversationIntent}。topic_skip 只表示拒绝当前问题；handoff 表示用户要求你主动贡献并推进；只有 pause 或 finish 才能停止。

进度：当前第 ${turnNumber} 轮；轮次不是结束条件。当前阶段 ${conversationState.stage}；焦点：${conversationState.focus}；缺口：${conversationState.missing || "无"}；语义线程：${JSON.stringify(conversationState.semanticThread)}；对话议程：${JSON.stringify(conversationState.agenda)}；话题局部完成度：${conversationState.topicClosure}；六层探索状态：${JSON.stringify(conversationState.layerExploration)}；用户投入：${conversationState.engagement}；边界范围：${conversationState.boundaryScope}；主动权：${conversationState.userAgency}；上轮动作：${conversationState.lastMove}；连续提问：${conversationState.consecutiveQuestions}；等待回答：${conversationState.awaitingResponse ? "是" : "否"}；问题已回答：${conversationState.alreadyAnswered ? "是" : "否"}；上个问题焦点：${conversationState.lastQuestionFocus || "无"}；已解决焦点：${conversationState.resolvedFocus || "无"}；待校准命题：${conversationState.lastAssistantProposition ? `${conversationState.lastAssistantProposition.id}｜${conversationState.lastAssistantProposition.status}｜${conversationState.lastAssistantProposition.text}` : "无"}；等待命题校准：${conversationState.awaitingConfirmation ? "是" : "否"}；禁止复述：${conversationState.forbiddenRestatements.join("｜") || "无"}；概念化状态：${conversationState.formulationStatus}；核心结构：${conversationState.centralPattern || "尚未形成"}；收束准备度：${conversationState.closureReadiness}；已评估 ${conversationState.assessedLayers.length}/6 层；未决层：${conversationState.unresolvedLayers.map((layer) => `${layer}${layerLabels[layer]}`).join("、") || "无"}；最近更新量：${conversationState.updateHistory.join(" → ") || "暂无"}；服务端收敛：${conversationState.converged ? "是" : "否"}。当前画布有记录 ${canvasCoverage(canvas)}/6 层：${coveredTopics(canvas)}。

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

用户制定的交流方式：
- 语气：${preferences.tone}
- 当前重点：${preferences.focus}
- 自定义规则：${preferences.customInstruction || "无"}
这些规则不能覆盖安全原则，也不能要求你编造事实。

当前画布（含用户可能做过的手动修正）：
${JSON.stringify(readableCanvas(canvas), null, 2)}`;
}

function safeArguments(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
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

function orderedCandidateViews(candidates: TheoryCandidate[]) {
  return [...candidates]
    .sort((left, right) => left.code.localeCompare(right.code))
    .map(theoryCandidateView);
}

async function callConsultant(
  config: Awaited<ReturnType<typeof getConfig>>,
  messages: ModelMessage[],
  toolChoice: ToolChoice = "auto",
): Promise<ChatCompletionResponse> {
  const selectedTools = typeof toolChoice === "object"
    ? tools.filter((tool) => tool.function.name === toolChoice.function.name)
    : toolChoice === "none" ? [] : tools;
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      ...(selectedTools.length
        ? { tools: selectedTools, tool_choice: toolChoice }
        : toolChoice === "none" ? { tool_choice: "none" as const } : {}),
      ...(config.supportsThinkingControl ? { thinking: { type: "disabled" as const } } : {}),
      temperature: 0.65,
      max_tokens: typeof toolChoice === "object" && toolChoice.function.name === "compose_emotion_summary"
        ? 2_000
        : toolChoice === "none" ? 900 : 1_300,
    }),
    signal: AbortSignal.timeout(45_000),
  });

  const payload = (await response.json().catch(() => ({}))) as ChatCompletionResponse;
  if (!response.ok) {
    throw new Error(payload.error?.message || `咨询师 API 返回 ${response.status}`);
  }
  return payload;
}

export async function GET() {
  const config = await getConfig();
  const compilation = dialogueKnowledgeView.compilation;
  return Response.json(
    {
      configured: Boolean(config.apiKey),
      model: config.model,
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
  const config = await getConfig();

  try {
    const payload = (await request.json()) as {
      messages?: unknown;
      canvas?: unknown;
      preferences?: unknown;
      mode?: unknown;
      turnNumber?: unknown;
      roleplayConfig?: unknown;
      conversationState?: unknown;
      sessionCommand?: unknown;
      context?: unknown;
      supervisionCheckpoint?: unknown;
    };
    const submittedMessages = sanitizeMessages(payload.messages);
    const contextPacket = sanitizeConversationContextPacket(payload.context) ?? (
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
    const preferences = sanitizePreferences(payload.preferences);
    const mode = sanitizeMode(payload.mode);
    const turnNumber =
      typeof payload.turnNumber === "number"
        ? Math.max(0, Math.min(999, Math.floor(payload.turnNumber)))
        : 1;
    const roleplay = sanitizeRoleplayConfig(payload.roleplayConfig);
    const submittedConversationState = sanitizeConversationState(
      payload.conversationState,
      createConversationState(),
    );
    const candidateCheckpoint = sanitizeSupervisionCheckpoint(payload.supervisionCheckpoint);
    const supervisionCheckpoint = candidateCheckpoint && contextPacket &&
      candidateCheckpoint.conversationId === contextPacket.conversationId &&
      candidateCheckpoint.reviewedContextVersion < contextPacket.contextVersion
      ? candidateCheckpoint
      : null;
    const previousConversationState = applySupervisionCheckpoint(
      submittedConversationState,
      supervisionCheckpoint,
      turnNumber,
    );
    const latestUserContent = clientMessages.at(-1)?.content || "";
    const detectedSafety = detectExplicitSafetySignal(latestUserContent);
    const materialRoute = routeTurnMaterial({
      text: latestUserContent,
      mode: sanitizeMode(payload.mode),
      explicitSafety: detectedSafety.level !== "none",
    });
    const latestAssistantContent = [...clientMessages]
      .reverse()
      .find((message) => message.role === "assistant")?.content || "";
    const briefConfirmationTurn = isBriefInterpretationConfirmation(latestUserContent);
    const explicitCorrectionTurn = explicitlyCorrectsInterpretation(latestUserContent);
    const quotedConfirmationClaim = explicitlyConfirmedClaim(latestUserContent);
    const interpretationConfirmationTurn = briefConfirmationTurn || Boolean(quotedConfirmationClaim);
    const confirmationProposition = previousConversationState.lastAssistantProposition;
    const confirmationTarget = quotedConfirmationClaim ||
      confirmationProposition?.text ||
      previousConversationState.pendingHypothesis ||
      previousConversationState.centralPattern;
    const agreementAnchor = quotedConfirmationClaim ||
      confirmationProposition?.text ||
      latestAssistantContent ||
      previousConversationState.semanticThread.anchor ||
      confirmationTarget;
    let conversationState = sanitizeConversationState({
      ...previousConversationState,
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
      : sessionCommand;

    if (detectedSafety.level === "imminent") {
      const replyMessages = safetyResponse(detectedSafety.level, "zh-CN");
      const traces: ToolTrace[] = [{
        tool: "safety_gate",
        label: "即时安全流程优先",
        detail: "未调用情绪编码或理论选择，等待用户确认现实安全",
      }];
      return Response.json({
        reply: replyMessages.join("\n\n"),
        replyMessages,
        canvas: currentCanvas,
        traces,
        conversationState,
        model: config.model,
        latencyMs: Date.now() - startedAt,
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        sessionComplete: false,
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

    if (!config.apiKey) {
      return Response.json(
        {
          code: "not_configured",
          error: "还没有配置 CONSULTANT_API_KEY；未启用角色专用配置时也可使用 DEEPSEEK_API_KEY",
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

    if (interpretationConfirmationTurn && latestAssistantContent && conversationIntent === "continue") {
      conversationState = {
        ...conversationState,
        semanticThread: resolveSemanticThread({
          previous: conversationState.semanticThread,
          relation: "agreement",
          topic: conversationState.semanticThread.topic || conversationState.focus,
          anchor: agreementAnchor,
          respondsTo: quotedConfirmationClaim || confirmationProposition?.text || latestAssistantContent,
          continuationGoal: conversationState.semanticThread.continuationGoal ||
            `发展“${agreementAnchor}”在当前处境中的具体影响、联系或区别，不重复该观点本身`,
          lastAssistantContribution: latestAssistantContent,
        }),
      };
      if (confirmationProposition) {
        const confirmedText = confirmationProposition.text.trim();
        conversationState = {
          ...conversationState,
          formulationStatus: conversationState.centralPattern.trim() === confirmedText
            ? "confirmed"
            : conversationState.formulationStatus,
          awaitingResponse: false,
          alreadyAnswered: true,
          resolvedFocus: confirmedText,
          pendingHypothesis: "",
          awaitingConfirmation: false,
          lastAssistantProposition: { ...confirmationProposition, status: "confirmed" },
          resolvedPropositionIds: [...new Set([
            ...conversationState.resolvedPropositionIds,
            confirmationProposition.id,
          ])].slice(-16),
          forbiddenRestatements: [...new Set([
            ...conversationState.forbiddenRestatements,
            confirmedText,
          ])].slice(-8),
        };
      }
    } else if (conversationIntent === "handoff") {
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
    if (interpretationConfirmationTurn || conversationIntent === "handoff") {
      conversationState = {
        ...conversationState,
        agenda: updateConversationAgenda({
          agenda: conversationState.agenda,
          semanticThread: conversationState.semanticThread,
          turnId: agendaTurnId,
          intent: conversationIntent,
          guidedMode: mode === "assessment",
          conversationGoal,
          hasNewEvidence: false,
        }),
      };
    }

    if (conversationIntent === "pause") {
      conversationState = {
        ...conversationState,
        boundaryScope: "session",
        userAgency: "leading",
      };
      const replyMessages = pauseReply(mode);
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
        model: config.model,
        latencyMs: Date.now() - startedAt,
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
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

    let preferenceSuggestion: string | null = null;
    let clarificationQuestion: string | null = null;
    let completedSummary: EmotionSummary | null = null;
    const summaryRequested =
      effectiveSessionCommand === "checkpoint" || effectiveSessionCommand === "finish";
    // Short confirmations, topic pivots, and delegated handoffs still need one
    // observation pass so the semantic thread and dialogue plan can advance.
    // Product, system, and ordinary practical turns keep the one-call shortcut.
    const supervisionForbidsQuestion = Boolean(
      supervisionCheckpoint?.nextTurnWarning?.questionPolicy === "no_question" ||
      supervisionCheckpoint?.dialogueControl?.questionPolicy === "no_question",
    );
    const briefConfirmationNeedsObservation =
      briefConfirmationTurn &&
      !previousConversationState.lastAssistantProposition &&
      Boolean(previousConversationState.centralPattern?.trim()) &&
      !supervisionForbidsQuestion;
    const convergenceAuditTurn =
      !summaryRequested &&
      (previousConversationState.closureReadiness === "nearly_ready" ||
        previousConversationState.closureReadiness === "ready") &&
      /(?:没有|暂无|已经|都已).{0,12}(?:新|补充|纠正|遗漏|问题)/.test(latestUserContent);
    const controlNeedsObservation =
      briefConfirmationNeedsObservation ||
      explicitCorrectionTurn ||
      convergenceAuditTurn ||
      conversationIntent === "topic_skip" ||
      conversationIntent === "handoff";
    let hasAuditedConversation =
      !controlNeedsObservation && !materialRoute.codingEligible && !summaryRequested;
    let convergenceFinalized = false;
    let auditCalls = 0;
    let theorySelectionAttempts = 0;
    let summaryAttempts = 0;
    let processedToolCalls = 0;
    let fallbackUsed = false;
    let latestSafeNarrativeUnits: SummaryNarrativeUnit[] = [];
    const pendingTheoryClues = new Map<string, PendingTheoryClue>();
    const summaryUncertainties: SummaryUncertainty[] = [];
    const traces: ToolTrace[] = [];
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
      theorySelectionAttempts,
      summaryAttempts,
      pendingTheoryClues: pendingTheoryClues.size,
      fallbackUsed,
      modelCalls,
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
          mode,
          turnNumber,
          roleplay,
          conversationState,
          effectiveSessionCommand,
          conversationIntent,
          materialRoute,
        ),
      },
      ...(contextPrelude(contextPacket)
        ? [{ role: "system" as const, content: contextPrelude(contextPacket) }]
        : []),
      {
        role: "system" as const,
        content: supervisionBriefPrompt(supervisionCheckpoint, turnNumber),
      },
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
    });

    const maxModelRounds = summaryRequested || controlNeedsObservation || materialRoute.codingEligible
      ? 3
      : 1;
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
          content: "理论选择已达到本轮上限，剩余线索由服务端保留为未确认。不要再次调用工具；用自然语言回应当前内容，必要时只保留一个澄清点。",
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
      const completion = await callConsultant(
        config,
        modelMessages,
        toolChoice,
      );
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
          const replyMessages = summaryReplyMessages(completedSummary, effectiveSessionCommand);
          return Response.json({
            reply: replyMessages.join("\n\n"),
            replyMessages,
            canvas: currentCanvas,
            traces,
            conversationState,
            clarificationQuestion,
            preferenceSuggestion,
            summary: completedSummary,
            summaryProtocol: "psychological-formulation-v3-fallback",
            model: responseModel,
            latencyMs: Date.now() - startedAt,
            usage,
            sessionComplete: effectiveSessionCommand === "finish",
            coverage: canvasCoverage(currentCanvas),
            conversationIntent,
            convergenceReminder: false,
            diagnostics: diagnostics("summary_fallback"),
          });
        }
        const rawReply = embeddedTools.content?.trim();
        if (!rawReply) throw new Error("DeepSeek 返回了空回复");
        finalizeConvergence();
        const shouldRemindConvergence =
          !summaryRequested && !previousConversationState.converged && conversationState.converged;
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
          replyMessages = convergenceOfferMessages(mode, turnObservation, conversationState);
          traces.push({
            tool: "convergence_offer",
            label: "先总结情绪，再询问是否整理",
            detail: "数据已呈现收敛趋势，但没有替用户自动结束；等待继续、整理或明确结束选择",
          });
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
          preferenceSuggestion,
          model: responseModel,
          latencyMs: Date.now() - startedAt,
          usage,
          sessionComplete: false,
          coverage: canvasCoverage(currentCanvas),
          conversationIntent,
          observation: turnObservation,
          dialoguePlan,
          validation,
          convergenceReminder: shouldRemindConvergence,
          diagnostics: diagnostics("complete"),
        });
      }

      modelMessages.push({
        role: "assistant",
        content: embeddedTools.content ?? "",
        tool_calls: toolCalls,
      });

      for (const toolCall of toolCalls) {
        processedToolCalls += 1;
        const args = safeArguments(toolCall.function.arguments);
        let result: unknown;

        if (toolCall.function.name === "record_emotion_clues" && auditCalls >= 1) {
          result = {
            error: "本轮已经完成过一次线索审计",
            instruction: "不要再次审计；处理现有候选或直接自然回复。",
          };
          traces.push({
            tool: "audit_guard",
            label: "阻止重复线索审计",
            detail: "每条用户消息只允许一次完整对话审计",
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
          const confirmsInterpretation = interpretationConfirmationTurn;
          const previousPattern = previousConversationState.centralPattern.trim();
          const currentPattern = turnObservation.formulation.centralPattern.trim();
          const sameAsPreviousPattern = Boolean(
            previousPattern && currentPattern &&
            previousPattern.replace(/[，。；、\s]/g, "") === currentPattern.replace(/[，。；、\s]/g, ""),
          );
          if (confirmsInterpretation) {
            // Short confirmations are progress signals. Inherit the exact hypothesis
            // that was just offered so a sparse model observation cannot erase it.
            turnObservation.formulation.centralPattern = confirmationTarget || previousPattern;
            turnObservation.formulation.confirmation = "confirmed";
            turnObservation.formulation.confidence = "high";
          } else if (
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
          if (interpretationConfirmationTurn && latestAssistantContent && !turnObservation.correction) {
            turnObservation.semanticThread = resolveSemanticThread({
              previous: conversationState.semanticThread,
              observed: turnObservation.semanticThread,
              relation: "agreement",
              topic: turnObservation.semanticThread.topic || conversationState.semanticThread.topic || conversationState.focus,
              anchor: agreementAnchor,
              respondsTo: quotedConfirmationClaim || confirmationProposition?.text || latestAssistantContent,
              continuationGoal: turnObservation.semanticThread.continuationGoal ||
                conversationState.semanticThread.continuationGoal ||
                `发展“${agreementAnchor}”在当前处境中的具体影响、联系或区别，不重复该观点本身`,
              lastAssistantContribution: latestAssistantContent,
            });
          } else if (turnObservation.correction) {
            turnObservation.semanticThread = resolveSemanticThread({
              previous: conversationState.semanticThread,
              observed: turnObservation.semanticThread,
              relation: "correction",
              respondsTo: confirmationProposition?.text || latestAssistantContent,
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
              guidedMode: mode === "assessment",
              conversationGoal,
              hasNewEvidence: turnObservation.situationMap.newEvidence,
              entryCandidates: turnObservation.topicEntrances,
            }),
          };
          dialoguePlan = createDialoguePlan({
            intent: conversationIntent,
            latestUserMessage: latestUserContent,
            state: conversationState,
            observation: turnObservation,
            summaryRequested,
            canvas: currentCanvas,
          });
          pendingTheoryClues.clear();

          let ignoredOutOfScopeEvidence = 0;
          const rawClues = Array.isArray(args.clues) ? args.clues.slice(0, 4) : [];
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

          const rawRevisions = Array.isArray(args.revisions) ? args.revisions.slice(0, 4) : [];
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
                best && clue.certainty === "explicit" && (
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
                  evidence: `证据门槛通过：${clue.evidence}`.slice(0, 160),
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
          result = {
            ontologyVersion,
            principles: ontologyPrinciples,
            dialogueState: conversationState,
            observation: turnObservation,
            evidencePolicy: {
              scope: fullHistoryAudit ? "full_history" : "latest_user_turn",
              ignoredOutOfScopeEvidence,
            },
            dialoguePlan,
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
            instruction: pendingTheoryClues.size > 0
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
          theorySelectionAttempts += 1;
          const previous = JSON.stringify(currentCanvas);
          const handled = new Set<string>();
          const selected: Array<Record<string, unknown>> = [];
          const removed: Array<Record<string, unknown>> = [];
          const abstained: Array<Record<string, unknown>> = [];
          const rejected: Array<Record<string, unknown>> = [];

          const rawSelections = Array.isArray(args.selections) ? args.selections.slice(0, 8) : [];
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
            const confidence = selection.confidence === "high" ? "high" : "medium";
            const evidencePrefix = confidence === "medium" || pending.certainty === "tentative"
              ? "待确认（理论匹配）"
              : pending.kind === "revision" ? "理论修正" : "理论匹配";
            const change: CanvasChange = {
              layer: pending.layer,
              codes: [candidate.code],
              mode: "add",
              evidence: `${evidencePrefix}：${pending.evidence}｜${rationale}`.slice(0, 160),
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
              rationale,
              evidence: pending.evidence,
              replacedCodes: pending.removeCodes,
            });
          }

          const rawRemovals = Array.isArray(args.removals) ? args.removals.slice(0, 6) : [];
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

          const rawAbstentions = Array.isArray(args.abstentions) ? args.abstentions.slice(0, 8) : [];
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
            dialoguePlan,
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
                  instruction:
                    "只重写一次：逐句使用真实用户原话和当前编码；删除未经确认的事实、因果、诊断、建议和后台术语。段落顺序、保留措辞和漏用编码由服务端处理，不必为此重写。",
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
        } else if (toolCall.function.name === "propose_user_preference") {
          const instruction =
            typeof args.instruction === "string" ? args.instruction.trim().slice(0, 180) : "";
          preferenceSuggestion = instruction || null;
          traces.push({
            tool: toolCall.function.name,
            label: "发现交流偏好",
            detail: instruction || "没有形成有效偏好",
          });
          result = {
            proposed: Boolean(instruction),
            instruction,
            status: "等待用户在界面中确认，尚未保存",
          };
        } else {
          result = { error: "未知工具" };
        }

        modelMessages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });

        finalizeConvergence();

        if (completedSummary) {
          const replyMessages = summaryReplyMessages(completedSummary, effectiveSessionCommand);
          return Response.json({
            reply: replyMessages.join("\n\n"),
            replyMessages,
            canvas: currentCanvas,
            traces,
            conversationState,
            clarificationQuestion,
            preferenceSuggestion,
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
            convergenceReminder: false,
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
      summaryAttempts,
      pendingTheoryClues: pendingTheoryClues.size,
    }));
    const safeReplyMessages = summaryRequested
      ? [
          "本轮还没有形成一份足够可靠的完整描述，所以我先不强行补出结论。",
          "已经确认的对话和编码都会保留，之后仍然可以继续修正。",
        ]
      : [
          "后台处理已经安全停下，这一轮没有强行写入新的判断。",
          "现有对话和编码都已保留，你可以从刚才愿意说的地方继续。",
        ];
    return Response.json({
      reply: safeReplyMessages.join("\n\n"),
      replyMessages: safeReplyMessages,
      canvas: currentCanvas,
      traces,
      conversationState,
      clarificationQuestion,
      preferenceSuggestion,
      model: responseModel,
      latencyMs: Date.now() - startedAt,
      usage,
      sessionComplete: effectiveSessionCommand === "finish",
      coverage: canvasCoverage(currentCanvas),
      conversationIntent,
      convergenceReminder: false,
      errorCode: "tool_loop_prevented",
      diagnostics: diagnostics("tool_loop_prevented"),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "未知错误";
    const apiUnavailable = /DeepSeek|fetch|timeout|超时|API 返回/i.test(message);
    console.error(JSON.stringify({
      requestId,
      event: apiUnavailable ? "model_api_unavailable" : "server_error",
      message,
    }));
    return Response.json({
      code: apiUnavailable ? "model_api_unavailable" : "server_error",
      error: message,
      diagnostics: {
        requestId,
        phase: "failed",
        recoverable: true,
      },
    }, { status: apiUnavailable ? 503 : 500 });
  }
}
