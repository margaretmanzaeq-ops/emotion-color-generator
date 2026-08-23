import { inspectConsultantLanguage } from "./consultant-language-policy.ts";

export const consultantUserExperienceHardBan = [
  "最高优先级用户体验禁区：任何用户可见文本绝对禁止使用“不是……而是……”句式及其任何变体。",
  "本禁令覆盖普通回应、二元选择、纠正、解释、强调、总结、画布描述与结束语；即使语义正确也不得使用。",
  "禁止先否定用户、某个判断或一种可能，再用“而是”“是”“其实是”“更像是”等表达转折改判。",
  "请直接陈述观察与差异；存在多个可能时并列呈现并保留开放空间。违反本条视为严重损害用户体验。",
].join("");

export const consultantPersonaIds = [
  "warm_close",
  "calm_analyst",
  "candid_partner",
  "perceptive_inquirer",
] as const;

export type ConsultantPersonaId = (typeof consultantPersonaIds)[number];

export type ConsultantStyleProfile = {
  colloquiality: "conversational" | "natural" | "professional";
  warmth: "warm" | "contained" | "cool";
  directness: "gentle" | "balanced" | "direct";
  challenge: "gentle" | "clear" | "sharp";
  responseLength: "short" | "standard" | "expanded";
  questionFrequency: "selective" | "balanced" | "frequent";
  rhythm: "compact" | "balanced" | "varied";
};

export type ConsultantStyleSnapshot = ConsultantStyleProfile & {
  version: 1;
  preset: ConsultantPersonaId;
  locked: boolean;
  customized: boolean;
};

export type ConsultantStyleDiagnostics = {
  preset: ConsultantPersonaId;
  rhythmPattern: string;
  issues: string[];
  score: number;
  rewriteSuggested: boolean;
  rewriteUsed?: boolean;
  rewrittenScore?: number;
  sourcePath?: "normal" | "closure" | "boundary" | "pause" | "summary" | "fallback" | "safety" | "unknown";
  detectedIssues?: string[];
  deterministicRepairUsed?: boolean;
  semanticGuardRejected?: boolean;
  rejectionReasons?: string[];
  rewriteCallCount?: number;
  regenerationUsed?: boolean;
  regenerationCallCount?: number;
  technicalFallbackUsed?: boolean;
};

export const consultantPersonaLabels: Record<ConsultantPersonaId, string> = {
  warm_close: "温柔贴近",
  calm_analyst: "冷静拆解",
  candid_partner: "直言搭档",
  perceptive_inquirer: "敏锐提问",
};

export const consultantPersonaDescriptions: Record<ConsultantPersonaId, string> = {
  warm_close: "贴近感受，语气柔和，少追问",
  calm_analyst: "区分事实与解释，清楚但克制",
  candid_partner: "先说关键判断，直接但不命令",
  perceptive_inquirer: "先给观察，再问一个关键问题",
};

export const consultantPersonaPresets: Record<ConsultantPersonaId, ConsultantStyleProfile> = {
  warm_close: {
    colloquiality: "conversational",
    warmth: "warm",
    directness: "gentle",
    challenge: "gentle",
    responseLength: "standard",
    questionFrequency: "selective",
    rhythm: "varied",
  },
  calm_analyst: {
    colloquiality: "natural",
    warmth: "contained",
    directness: "balanced",
    challenge: "clear",
    responseLength: "standard",
    questionFrequency: "selective",
    rhythm: "balanced",
  },
  candid_partner: {
    colloquiality: "conversational",
    warmth: "contained",
    directness: "direct",
    challenge: "sharp",
    responseLength: "short",
    questionFrequency: "selective",
    rhythm: "compact",
  },
  perceptive_inquirer: {
    colloquiality: "natural",
    warmth: "contained",
    directness: "balanced",
    challenge: "clear",
    responseLength: "short",
    questionFrequency: "frequent",
    rhythm: "varied",
  },
};

export function createConsultantStyleSnapshot(
  preset: ConsultantPersonaId = "calm_analyst",
  locked = true,
): ConsultantStyleSnapshot {
  return {
    version: 1,
    preset,
    ...consultantPersonaPresets[preset],
    locked,
    customized: false,
  };
}

export const defaultConsultantStyle = createConsultantStyleSnapshot("calm_analyst", true);

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && allowed.includes(value as T) ? value as T : fallback;
}

export function sanitizeConsultantStyleSnapshot(
  value: unknown,
  fallback: ConsultantStyleSnapshot = defaultConsultantStyle,
): ConsultantStyleSnapshot {
  const raw = value && typeof value === "object" ? value as Partial<ConsultantStyleSnapshot> : {};
  const preset = enumValue(raw.preset, consultantPersonaIds, fallback.preset);
  const base = consultantPersonaPresets[preset];
  const profile: ConsultantStyleProfile = {
    colloquiality: enumValue(raw.colloquiality, ["conversational", "natural", "professional"], base.colloquiality),
    warmth: enumValue(raw.warmth, ["warm", "contained", "cool"], base.warmth),
    directness: enumValue(raw.directness, ["gentle", "balanced", "direct"], base.directness),
    challenge: enumValue(raw.challenge, ["gentle", "clear", "sharp"], base.challenge),
    responseLength: enumValue(raw.responseLength, ["short", "standard", "expanded"], base.responseLength),
    questionFrequency: enumValue(raw.questionFrequency, ["selective", "balanced", "frequent"], base.questionFrequency),
    rhythm: enumValue(raw.rhythm, ["compact", "balanced", "varied"], base.rhythm),
  };
  const customized = (Object.keys(profile) as Array<keyof ConsultantStyleProfile>)
    .some((key) => profile[key] !== base[key]);
  return {
    version: 1,
    preset,
    ...profile,
    locked: raw.locked === true,
    customized,
  };
}

export function styleSnapshotForPreset(
  preset: ConsultantPersonaId,
  locked = false,
): ConsultantStyleSnapshot {
  return createConsultantStyleSnapshot(preset, locked);
}

export function updateConsultantStyleSnapshot(
  current: ConsultantStyleSnapshot,
  patch: Partial<ConsultantStyleProfile>,
): ConsultantStyleSnapshot {
  if (current.locked) return current;
  return sanitizeConsultantStyleSnapshot({ ...current, ...patch, locked: false }, current);
}

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const rhythmPatterns: Record<ConsultantStyleProfile["rhythm"], string[][]> = {
  compact: [
    ["short", "medium"],
    ["short", "short", "medium"],
    ["medium", "short"],
  ],
  balanced: [
    ["medium", "short"],
    ["short", "long", "short"],
    ["medium", "long"],
  ],
  varied: [
    ["short", "medium", "short"],
    ["long", "short"],
    ["medium", "short", "long"],
  ],
};

const personaVoice: Record<ConsultantPersonaId, Record<string, string>> = {
  warm_close: {
    relationalDistance: "close",
    presentationOrder: "experience_then_distinction",
    certaintyRegister: "tentative",
  },
  calm_analyst: {
    relationalDistance: "measured",
    presentationOrder: "evidence_then_structure",
    certaintyRegister: "calibrated",
  },
  candid_partner: {
    relationalDistance: "peer",
    presentationOrder: "key_point_then_basis",
    certaintyRegister: "plain",
  },
  perceptive_inquirer: {
    relationalDistance: "attentive",
    presentationOrder: "observation_then_inquiry",
    certaintyRegister: "exploratory",
  },
};

export function compileConsultantStyle(
  value: unknown,
  context: { conversationId?: string; turnId?: string; turnNumber?: number } = {},
) {
  const snapshot = sanitizeConsultantStyleSnapshot(value);
  const seed = `${context.conversationId || "conversation"}:${context.turnId || context.turnNumber || 0}:${snapshot.preset}`;
  const patterns = rhythmPatterns[snapshot.rhythm];
  const rhythmSequence = patterns[stableHash(seed) % patterns.length];
  const rhythmPattern = rhythmSequence.join("-");
  const turnNumber = Math.max(1, Math.floor(context.turnNumber || 1));
  const questionOffset = stableHash(`${context.conversationId || "conversation"}:${snapshot.preset}:questions`) % 4;
  const questionTurn = snapshot.questionFrequency === "frequent"
    ? (turnNumber + questionOffset) % 4 !== 0
    : snapshot.questionFrequency === "balanced"
      ? (turnNumber + questionOffset) % 2 === 0
      : (turnNumber + questionOffset) % 4 === 0;
  const styleContract = {
    schema: "consultant_expression_v1",
    userExperienceHardBan: {
      priority: "absolute",
      prohibited: "not_but_contrast_and_all_variants",
      appliesTo: "all_user_visible_text_including_binary_choices_and_summaries",
      violationSeverity: "serious_user_experience_harm",
    },
    preset: consultantPersonaLabels[snapshot.preset],
    customized: snapshot.customized,
    ...personaVoice[snapshot.preset],
    colloquiality: snapshot.colloquiality,
    warmth: snapshot.warmth,
    directness: snapshot.directness,
    challenge: snapshot.challenge,
    responseLength: snapshot.responseLength,
    questionFrequency: snapshot.questionFrequency,
    questionTurn,
    sentenceRhythm: rhythmSequence,
  };
  return {
    snapshot,
    rhythmPattern,
    questionTurn,
    prompt: [
      consultantUserExperienceHardBan,
      "表达控制参数（只调节表达层，不改变证据、职能边界或对话议程）：",
      JSON.stringify(styleContract),
      "内容、证据、不确定性、职业边界和用户主动权不随表达参数改变。",
    ].join("\n"),
  };
}

function sentences(value: string) {
  return value
    .split(/(?<=[。！？!?])|\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalized(value: string) {
  return value.replace(/[\s，。；、！!？?：“”'"（）()—-]/g, "");
}

export function analyzeConsultantStyle(
  text: string,
  recentAssistantMessages: string[] = [],
  userEvidence = "",
): ConsultantStyleDiagnostics {
  const issues: string[] = [];
  let score = 0;
  if (/——/.test(text)) {
    issues.push("em_dash");
    score += 1;
  }
  if ((text.match(/：/g) ?? []).length > 1) {
    issues.push("colon_stack");
    score += 1;
  }
  if (/(?:并)?不是.{0,36}[，,]\s*而是/.test(text)) {
    issues.push("not_but_template");
    score += 1;
  }
  const languageIssues = inspectConsultantLanguage(text, { userEvidence });
  for (const issue of languageIssues) {
    if (issue === "empty_acknowledgement") {
      issues.push("empty_acknowledgement");
      score += 2;
    } else if (issue === "mechanical_confirmation") {
      issues.push("mechanical_confirmation");
      score += 2;
    } else if (issue === "mechanical_consulting_phrase") {
      issues.push("mechanical_consulting_phrase");
      score += 1;
    } else if (issue === "internal_process_language") {
      issues.push("internal_process_language");
      score += 2;
    } else if (
      issue === "binary_forced_choice" ||
      issue === "emotion_binary_split" ||
      issue === "categorical_binary_frame"
    ) {
      // Assistant-invented exclusive alternatives narrow the user's account.
      // Bounded user-supplied, operational, and safety choices are filtered earlier.
      issues.push(issue);
      score += 2;
    } else if (issue === "multiple_questions" || issue === "consecutive_questioning") {
      issues.push(issue);
      score += 0;
    } else if (issue === "workflow_language") {
      issues.push("workflow_language");
      score += 1;
    } else if (issue === "ungrammatical_collocation" || issue === "dangling_binary_reference") {
      issues.push(issue);
      score += 3;
    } else if (issue === "scene_detached_metaphor") {
      issues.push(issue);
      score += 2;
    } else if (issue === "report_like_structure") {
      issues.push(issue);
      score += 3;
    } else if (issue === "punctuation_glitch") {
      issues.push(issue);
      score += 2;
    }
  }
  if ((text.match(/[？?]/g) ?? []).length > 1) {
    issues.push("multiple_questions");
    score += 1;
  }
  if (/^(?:我理解|我看见|听起来|谢谢你愿意分享|你的感受很正常|从你的描述来看)/.test(text.trim())) {
    issues.push("mechanical_opening");
    score += 2;
  }
  const parts = sentences(text);
  if (parts.length >= 3) {
    const bands = parts.map((part) => part.length <= 14 ? "short" : part.length <= 34 ? "medium" : "long");
    if (new Set(bands).size === 1) {
      issues.push("uniform_sentence_length");
      score += 1;
    }
    const starts = parts.map((part) => normalized(part).slice(0, 4)).filter((part) => part.length === 4);
    if (new Set(starts).size < starts.length) {
      issues.push("repeated_sentence_opening");
      score += 1;
    }
  }
  const candidate = normalized(text);
  if (candidate.length >= 12 && recentAssistantMessages.some((message) => {
    const previous = normalized(message);
    return previous.length >= 12 && (candidate.includes(previous) || previous.includes(candidate));
  })) {
    issues.push("recent_reply_reuse");
    score += 2;
  }
  return {
    preset: "calm_analyst",
    rhythmPattern: "",
    issues,
    score,
    rewriteSuggested: score >= 2,
    detectedIssues: [...new Set(issues)],
  };
}

function protectedQuotedContents(value: string, userEvidence = "") {
  const evidence = normalized(userEvidence);
  return [...value.matchAll(/[“\"]([^”\"]{1,80})[”\"]/g)]
    .map((match) => normalized(match[1]))
    .filter((token) => token && (!evidence || evidence.includes(token)));
}

function semanticBigrams(value: string) {
  const text = normalized(value);
  const tokens = new Set<string>();
  for (let index = 0; index < text.length - 1; index += 1) tokens.add(text.slice(index, index + 2));
  return tokens;
}

const semanticMarkerGroups = [
  /(?:不确定|还不能|无法确认|证据不足|可能|也许|似乎|暂时)/,
  /(?:建议|最好|应该|必须)/,
  /(?:没有|并非|不会|不想|不能|不需要)/,
];

export function styleRewritePreservesMeaning(original: string, candidate: string, userEvidence = "") {
  const next = candidate.trim();
  if (!next || next.length < 4) return false;
  const closurePattern = /(?:结束(?:这次|本次|当前)?(?:对话|聊天)|到这里结束|生成画布|整理画布|继续聊)/;
  if (closurePattern.test(original) !== closurePattern.test(next)) return false;
  if ((original.match(/[？?]/g) ?? []).length !== (next.match(/[？?]/g) ?? []).length) return false;
  const normalizedNext = normalized(next);
  const quoted = protectedQuotedContents(original, userEvidence);
  const quotedMatches = quoted.filter((token) => normalizedNext.includes(token)).length;
  if (quoted.length && quotedMatches < Math.max(1, Math.ceil(quoted.length * 0.6))) return false;
  if (!(original.match(/\d+(?:\.\d+)?/g) ?? []).every((token) => next.includes(token))) return false;
  if (semanticMarkerGroups.some((pattern) => pattern.test(original) && !pattern.test(next))) return false;
  const originalBigrams = semanticBigrams(original);
  const nextBigrams = semanticBigrams(next);
  if (originalBigrams.size >= 12) {
    const overlap = [...originalBigrams].filter((token) => nextBigrams.has(token)).length / originalBigrams.size;
    if (overlap < 0.06 && !inspectConsultantLanguage(original).length) return false;
  }
  return true;
}

export type ConsultantRegenerationContextMessage = {
  role: "user" | "assistant";
  content: string;
};

export function consultantReplyRegenerationPrompt(
  original: string,
  compiledStyle: ReturnType<typeof compileConsultantStyle>,
  issues: string[],
  conversation: ConsultantRegenerationContextMessage[] = [],
  attempt: "revise" = "revise",
) {
  const context = conversation.slice(-8).map((message) => ({
    role: message.role,
    content: message.content.replace(/\s+/g, " ").trim().slice(0, 800),
  }));
  const expression = {
    schema: "consultant_regeneration_expression_v1",
    preset: compiledStyle.snapshot.preset,
    colloquiality: compiledStyle.snapshot.colloquiality,
    warmth: compiledStyle.snapshot.warmth,
    directness: compiledStyle.snapshot.directness,
    challenge: compiledStyle.snapshot.challenge,
    responseLength: compiledStyle.snapshot.responseLength,
    rhythmPattern: compiledStyle.rhythmPattern,
    questionTurn: compiledStyle.questionTurn,
  };
  return [
    consultantUserExperienceHardBan,
    JSON.stringify(expression),
    JSON.stringify({
      task: "consultant_expression_rewrite_v1",
      attempt,
      qualityGoals: [
        "grounded",
        "coherent",
        "natural",
        "open_expression_space",
        "non_exclusive_hypotheses",
        "subject_matter_first",
        "no_turn_management_narration",
      ],
      preserve: ["user_facts", "current_topic", "uncertainty", "professional_boundaries", "user_agency", "closure_intent", "conversational_move", "question_count"],
      flexible: ["wording", "sentence_structure", "question_form", "length", "rhythm"],
      rewriteScope: {
        carryForward: ["reply_action", "question_count", "topic", "closure_intent"],
        edit: ["wording", "sentence_structure", "question_form", "length", "rhythm"],
      },
      binaryChoicePolicy: {
        default: "state_plausible_alternatives_as_non_exclusive_then_ask_one_open_question",
        allowedOnlyWhen: ["user_supplied_options", "bounded_session_operation", "safety_confirmation"],
        prohibited: "assistant_invented_exclusive_alternatives",
      },
      draftPolicy: "expression_only_rewrite",
      output: "final_reply_only",
      issueCodes: issues.filter((issue) => ![
        "multiple_questions",
        "consecutive_questioning",
      ].includes(issue)),
    }),
    "输出表达层改写结果。",
    `conversation_context=${JSON.stringify(context)}`,
    ...(attempt === "revise" ? [`draft=${JSON.stringify(original)}`] : []),
  ].join("\n");
}
