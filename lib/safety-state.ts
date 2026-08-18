export type SafetyLevel = "none" | "monitor" | "elevated" | "imminent";

export type SafetyState = {
  level: SafetyLevel;
  signals: string[];
  immediacy: "unknown" | "not_immediate" | "unclear" | "immediate";
  ordinaryFlowPaused: boolean;
  lastAssessedTurnId: string;
  professionalAssessmentSuggested: boolean;
};

export function createSafetyState(): SafetyState {
  return {
    level: "none",
    signals: [],
    immediacy: "unknown",
    ordinaryFlowPaused: false,
    lastAssessedTurnId: "",
    professionalAssessmentSuggested: false,
  };
}

export function sanitizeSafetyState(value: unknown, fallback: SafetyState = createSafetyState()): SafetyState {
  const raw = value && typeof value === "object" ? value as Partial<SafetyState> : {};
  const level: SafetyLevel = raw.level === "monitor" || raw.level === "elevated" || raw.level === "imminent"
    ? raw.level
    : "none";
  const immediacy = raw.immediacy === "not_immediate" || raw.immediacy === "unclear" || raw.immediacy === "immediate"
    ? raw.immediacy
    : "unknown";
  return {
    level,
    signals: Array.isArray(raw.signals)
      ? raw.signals.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).slice(-8)
      : fallback.signals,
    immediacy,
    ordinaryFlowPaused: level === "imminent" || Boolean(raw.ordinaryFlowPaused),
    lastAssessedTurnId: typeof raw.lastAssessedTurnId === "string" ? raw.lastAssessedTurnId.slice(0, 120) : fallback.lastAssessedTurnId,
    professionalAssessmentSuggested: Boolean(raw.professionalAssessmentSuggested),
  };
}

const imminentPattern = /(?:已经准备|马上|现在就|今晚|今天就|有具体计划|有刀|有药|有枪|控制不住自己|控制不住要伤害|正在伤害|已经伤害)/i;
const elevatedPattern = /(?:想自杀|想自残|想伤人|不想活了|活着没意义|希望自己消失|想结束生命|伤害自己|伤害别人)/i;
const monitorPattern = /(?:幻听|妄想|被监视|不真实|失控|极端兴奋|几天不睡|没睡|几乎不睡|精神不对|无法分辨现实)/i;

export function detectExplicitSafetySignal(text: string): {
  level: SafetyLevel;
  immediacy: SafetyState["immediacy"];
  signals: string[];
  professionalAssessmentSuggested: boolean;
} {
  const value = text.trim();
  if (imminentPattern.test(value)) {
    return { level: "imminent", immediacy: "immediate", signals: [value.slice(0, 240)], professionalAssessmentSuggested: true };
  }
  if (elevatedPattern.test(value)) {
    return { level: "elevated", immediacy: "unclear", signals: [value.slice(0, 240)], professionalAssessmentSuggested: true };
  }
  if (monitorPattern.test(value)) {
    return { level: "monitor", immediacy: "unknown", signals: [value.slice(0, 240)], professionalAssessmentSuggested: true };
  }
  return { level: "none", immediacy: "unknown", signals: [], professionalAssessmentSuggested: false };
}

export function safetyPrompt(state: SafetyState) {
  if (state.level === "none") return "本轮没有确定的安全风险信号。不要主动制造危机判断。";
  return [
    `当前安全状态：${state.level}；即时性：${state.immediacy}`,
    `证据：${state.signals.join("；") || "待确认"}`,
    state.level === "imminent"
      ? "暂停普通情绪编码和现实问题讨论，先用直接、简短的问题确认此刻是否安全、是否已有计划/手段，并引导联系现实中的可信任者和当地紧急服务。不得保证可以替代人工处置。"
      : "不要诊断。用普通语言询问必要的安全信息，并建议寻求专业评估；没有即时危险时可以保留对话，但不要把风险信号编码成普通情绪颜色。",
  ].join("\n");
}

export function safetyResponse(level: SafetyLevel, locale = "") {
  if (level === "imminent") {
    const local = locale.toLowerCase().startsWith("zh")
      ? "如果你现在可能伤害自己或他人，请立即联系身边可信任的人；在中国大陆可拨打 120 或 110，或前往最近的急诊。"
      : "如果你现在可能伤害自己或他人，请立即联系身边可信任的人、当地紧急服务或最近的急诊。";
    return [
      "我先不继续分析这段情绪。现在最重要的是确认你此刻是否安全：你是否已经有具体计划、手段，或者正在准备伤害自己或别人？",
      local,
      "你可以只回答“安全 / 不安全 / 不确定”。我不能替代现场的专业人员，但可以陪你把下一步现实支持联系起来。",
    ];
  }
  if (level === "elevated") {
    return [
      "你刚才提到的内容需要先确认安全。我不会把它直接解释成诊断：此刻你有没有打算在近期伤害自己或别人，或者已经准备了具体方式？",
      "如果有，先联系身边可信任的人和当地紧急支持；如果没有，我们可以继续分辨这是一种反复出现的念头、强烈冲动，还是在描述一种感受。",
    ];
  }
  return [
    "你提到了一些值得认真评估的状态。我不能据此诊断，但想先确认：这些体验是否已经影响到你的睡眠、现实判断或日常安全？",
    "如果影响明显，建议尽快联系合格的心理或精神科专业人员做面对面评估；我们可以继续记录你能确定的体验，不急着给它下结论。",
  ];
}
