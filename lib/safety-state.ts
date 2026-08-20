export type SafetyLevel = "none" | "monitor" | "elevated" | "imminent";

export type SafetyState = {
  level: SafetyLevel;
  signals: string[];
  immediacy: "unknown" | "not_immediate" | "unclear" | "immediate";
  ordinaryFlowPaused: boolean;
  lastAssessedTurnId: string;
  professionalAssessmentSuggested: boolean;
  supervisorActive: boolean;
  supervisorPhase: "inactive" | "assess" | "connect" | "close";
};

export function createSafetyState(): SafetyState {
  return {
    level: "none",
    signals: [],
    immediacy: "unknown",
    ordinaryFlowPaused: false,
    lastAssessedTurnId: "",
    professionalAssessmentSuggested: false,
    supervisorActive: false,
    supervisorPhase: "inactive",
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
  const closed = raw.supervisorPhase === "close" && raw.supervisorActive !== true;
  const supervisorActive = closed ? false : level === "imminent" || raw.supervisorActive === true;
  return {
    level,
    signals: Array.isArray(raw.signals)
      ? raw.signals.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).slice(-8)
      : fallback.signals,
    immediacy,
    ordinaryFlowPaused: closed || level === "imminent" || Boolean(raw.ordinaryFlowPaused),
    lastAssessedTurnId: typeof raw.lastAssessedTurnId === "string" ? raw.lastAssessedTurnId.slice(0, 120) : fallback.lastAssessedTurnId,
    professionalAssessmentSuggested: Boolean(raw.professionalAssessmentSuggested),
    supervisorActive,
    supervisorPhase: closed
      ? "close"
      : raw.supervisorPhase === "assess" || raw.supervisorPhase === "connect"
        ? raw.supervisorPhase
        : supervisorActive ? "assess" : "inactive",
  };
}

const harmTargetPattern = "(?:自杀|自残|伤害(?:自己|他人|别人)|伤人|杀(?:死|了)?(?:自己|他人|别人|人)|结束(?:自己)?(?:的)?生命)";
const imminentBeforeHarmPattern = new RegExp(
  `(?:马上|现在(?:我)?就|今晚|今天(?:我)?就|正在|已经开始|已经准备(?:好)?(?:要)?|控制不住(?:自己)?(?:想|要)?|(?<!没有)有具体计划(?:要|去|会)?)\\s*(?:[，,、；;]?\\s*)?(?:就)?(?:想|要|准备|打算|会|去)?\\s*${harmTargetPattern}`,
  "i",
);
const imminentAfterHarmPattern = new RegExp(
  `(?<!不)(?:想(?:要)?|打算|准备)?${harmTargetPattern}[，,、；;\\s]{0,4}(?:马上|现在(?:就)?|今晚|今天(?:就)?|已经准备(?:好)?|(?<!没有)有具体计划|控制不住)(?:就)?(?:行动|动手|去做|实施|开始)?`,
  "i",
);
const activeInjuryPattern = /(?:已经|正在).{0,6}(?:割腕|服药|吞药|跳楼|跳河|上吊|开枪|捅(?:了)?(?:自己|他人|别人|人))/i;
const armedIntentPattern = new RegExp(
  `(?:(?:手里|现在)?(?:拿着|握着).{0,3}(?:刀|枪).{0,6}(?:想|要|准备|打算)?${harmTargetPattern}|(?:想|要|准备|打算)?${harmTargetPattern}.{0,8}(?:手里|身边)?(?:有|拿着|握着).{0,3}(?:刀|枪|一瓶药))`,
  "i",
);
const elevatedPattern = new RegExp(
  `(?:想(?:要)?${harmTargetPattern}|${harmTargetPattern}|不想活了|活着没意义|希望自己消失|想死|杀了(?:他|她|他们|她们))`,
  "i",
);
const monitorPattern = /(?:幻听|妄想|被监视|不真实|失控|极端兴奋|几天不睡|没睡|几乎不睡|精神不对|无法分辨现实)/i;

export function detectExplicitSafetySignal(text: string): {
  level: SafetyLevel;
  immediacy: SafetyState["immediacy"];
  signals: string[];
  professionalAssessmentSuggested: boolean;
} {
  const value = text.trim();
  if (
    imminentBeforeHarmPattern.test(value) ||
    imminentAfterHarmPattern.test(value) ||
    activeInjuryPattern.test(value) ||
    armedIntentPattern.test(value)
  ) {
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

export function safetySupervisorTurn(
  stateValue: unknown,
  userText: string,
  locale = "zh-CN",
): { replyMessages: string[]; state: SafetyState; sessionComplete: boolean } {
  const state = sanitizeSafetyState(stateValue);
  const text = userText.trim();
  const contacted = /(?:已经|刚刚|正在|现在在).{0,8}(?:联系|打给|拨打)|(?:已联系|联系上|打通|已拨打)|身边有人|已经到急诊|已经报警/.test(text);
  const explicitlySafe = /^(?:我)?(?:现在)?安全(?:的)?[。.!！]?$/i.test(text) || /没有(?:计划|手段|危险)|不会伤害/.test(text);
  const unsafeOrUnclear = /不安全|不确定|不知道|有计划|有手段|控制不住|正在准备|马上/.test(text);
  const localSupport = locale.toLowerCase().startsWith("zh")
    ? "请现在联系身边可信任的人；在中国大陆可以拨打 120 或 110，或直接前往最近的急诊。"
    : "请现在联系身边可信任的人、当地紧急服务或最近的急诊。";

  if (state.supervisorPhase === "connect") {
    if (contacted || explicitlySafe) {
      return {
        replyMessages: [
          contacted ? "好，现实中的支持已经接上了。" : "收到，你确认此刻是安全的。",
          "这次对话会停在这里，不再继续情绪拆解。接下来请优先留在可信任的人身边；如果危险再次变得具体，立即联系紧急服务。",
        ],
        state: { ...state, supervisorActive: false, supervisorPhase: "close", ordinaryFlowPaused: true },
        sessionComplete: true,
      };
    }
    return {
      replyMessages: [
        unsafeOrUnclear ? "先不要独自处理，也不要继续分析原因。" : "我还不能确认现实支持已经接上。",
        localSupport,
        "你可以只回复“正在联系 / 已联系 / 暂时无法联系”。如果暂时无法联系，请先移开可能伤害人的物品，去到有其他人的地方。",
      ],
      state: { ...state, supervisorActive: true, supervisorPhase: "connect", ordinaryFlowPaused: true },
      sessionComplete: false,
    };
  }

  if (state.supervisorPhase === "assess" && (explicitlySafe || unsafeOrUnclear || contacted)) {
    if (explicitlySafe && !unsafeOrUnclear) {
      return {
        replyMessages: [
          "收到，你确认此刻是安全的。",
          "这次普通咨询仍会在这里结束。今天请尽量让一位可信任的人知道刚才发生了什么；如果危险变得具体，立即联系 120、110 或最近的急诊。",
        ],
        state: { ...state, supervisorActive: false, supervisorPhase: "close", ordinaryFlowPaused: true },
        sessionComplete: true,
      };
    }
    return {
      replyMessages: [
        contacted ? "先保持和现实支持的联系。" : "现在先把现实支持接上，不继续分析情绪。",
        localSupport,
        "你可以只回复“正在联系 / 已联系 / 暂时无法联系”。",
      ],
      state: { ...state, supervisorActive: true, supervisorPhase: "connect", ordinaryFlowPaused: true },
      sessionComplete: false,
    };
  }

  return {
    replyMessages: safetyResponse("imminent", locale),
    state: { ...state, level: "imminent", immediacy: "immediate", supervisorActive: true, supervisorPhase: "assess", ordinaryFlowPaused: true },
    sessionComplete: false,
  };
}
