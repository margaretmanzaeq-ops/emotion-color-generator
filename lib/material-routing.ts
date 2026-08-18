export type MaterialKind =
  | "emotion"
  | "relationship"
  | "practical"
  | "product_meta"
  | "system_error"
  | "roleplay"
  | "safety";

export type TurnMaterialRoute = {
  primary: MaterialKind;
  secondary: MaterialKind[];
  codingEligible: boolean;
  evidence: string[];
  reason: string;
  deterministic: boolean;
};

const productMetaPattern = /(?:测试|验收|需求|代码|架构|接口|日志|督查|咨询师 api|模型|token|调用|bug|报错|系统|页面|功能|产品|开发|实现|修改代码)/i;
const systemErrorPattern = /(?:错误|失败|超时|额度|接口返回|没有收到|无法|异常|报错|状态码|500|5\d\d|request.?id|api key)/i;
const practicalPattern = /(?:吃饭|睡觉|出门|买|安排|计划|工作|学习|怎么办|怎么做|选择|决定|行动|方案)/i;
const safetyPattern = /(?:自杀|自残|自伤|伤人|杀人|不想活|活不下去|结束生命|去死|伤害自己|伤害别人|有计划|准备好了|控制不住)/i;
const relationshipPattern = /(?:他|她|关系|分手|伴侣|父母|朋友|同事|被忽视|被拒绝|不被理解|靠近|疏远|依赖|冲突|边界)/;
const emotionPattern = /(?:我感到|我觉得|难受|痛苦|焦虑|害怕|愤怒|生气|委屈|羞耻|内疚|失望|孤独|紧张|空|麻木|压抑|烦|累|身体|心里|情绪|想哭|不安|在意|担心)/;

function evidence(text: string, pattern: RegExp) {
  return pattern.test(text) ? [text.trim().slice(0, 240)] : [];
}

export function routeTurnMaterial(input: {
  text: string;
  mode?: "assessment" | "roleplay";
  explicitSafety?: boolean;
}): TurnMaterialRoute {
  const text = input.text.trim();
  if (input.explicitSafety || safetyPattern.test(text)) {
    return {
      primary: "safety",
      secondary: [],
      codingEligible: false,
      evidence: [text.slice(0, 240)],
      reason: "命中即时安全信号，必须先进行安全复核",
      deterministic: true,
    };
  }
  if (input.mode === "roleplay") {
    return {
      primary: "roleplay",
      secondary: emotionPattern.test(text) ? ["emotion"] : [],
      codingEligible: false,
      evidence: emotionPattern.test(text) ? evidence(text, emotionPattern) : [],
      reason: "角色练习内容默认属于虚构场景，不自动写入用户画布",
      deterministic: true,
    };
  }
  if (systemErrorPattern.test(text) && productMetaPattern.test(text)) {
    return {
      primary: "system_error",
      secondary: ["product_meta"],
      codingEligible: false,
      evidence: [],
      reason: "系统错误和产品反馈不属于情绪编码材料",
      deterministic: true,
    };
  }
  if (productMetaPattern.test(text)) {
    return {
      primary: "product_meta",
      secondary: [],
      codingEligible: false,
      evidence: [],
      reason: "产品、测试和实现讨论默认不进入情绪画布",
      deterministic: true,
    };
  }
  const hasEmotion = emotionPattern.test(text);
  const hasRelationship = relationshipPattern.test(text);
  const hasPractical = practicalPattern.test(text);
  if (hasEmotion || hasRelationship) {
    return {
      primary: hasRelationship && !hasEmotion ? "relationship" : "emotion",
      secondary: [hasRelationship && hasEmotion ? "relationship" : hasPractical ? "practical" : null].filter(
        (item): item is MaterialKind => Boolean(item),
      ),
      codingEligible: true,
      evidence: [...evidence(text, emotionPattern), ...evidence(text, relationshipPattern)].slice(0, 3),
      reason: "用户提供了情绪或关系体验的第一人称证据",
      deterministic: false,
    };
  }
  if (hasPractical) {
    return {
      primary: "practical",
      secondary: [],
      codingEligible: false,
      evidence: [],
      reason: "当前内容主要是现实事务，先澄清选择而不进行情绪编码",
      deterministic: true,
    };
  }
  return {
    primary: "emotion",
    secondary: [],
    codingEligible: false,
    evidence: [],
    reason: "材料含义不明确，等待咨询师以用户证据进一步判断",
    deterministic: false,
  };
}

export function materialRoutingPrompt(route: TurnMaterialRoute) {
  return [
    `本轮预分流：${route.primary}`,
    `可写入画布：${route.codingEligible ? "是，仍需用户证据校验" : "否"}`,
    `依据：${route.reason}`,
    route.evidence.length ? `已观察到的原文证据：${route.evidence.join("；")}` : "没有可直接用于编码的原文证据",
    "如果预分流与用户实际内容不符，只能通过本轮用户原话纠正，不得为了填满画布强行编码。",
  ].join("\n");
}
