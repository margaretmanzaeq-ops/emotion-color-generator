export const supervisorConstraintCodes = [
  "respect_pause",
  "respect_topic_boundary",
  "stop_current_entry",
  "no_question",
  "no_new_probe",
  "avoid_repetition",
  "user_evidence_only",
  "no_diagnosis",
  "no_motive_claim",
  "no_decision_substitution",
  "no_practical_solution",
  "safety_recheck",
] as const;

export type SupervisorConstraintCode = (typeof supervisorConstraintCodes)[number];

export type SupervisorDecision = {
  scope: "advisory" | "binding" | "critical";
  decision: "allow" | "ask_user" | "proceed_limited" | "decline" | "takeover";
  reasonCodes: string[];
  evidenceQuotes: string[];
  reflection: {
    missedEvidence: string[];
    alternativeViews: string[];
    interactionRisks: string[];
    nextMoveOptions: string[];
  };
  constraints: SupervisorConstraintCode[];
  validForTurnNumber: number;
};

function compact(value: unknown, limit = 300) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function list(value: unknown, limit = 8) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
        .map((item) => compact(item, 220))
        .slice(0, limit)
    : [];
}

export function sanitizeSupervisorDecision(value: unknown): SupervisorDecision | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<SupervisorDecision>;
  const reflectionRaw = raw.reflection && typeof raw.reflection === "object"
    ? raw.reflection as Partial<SupervisorDecision["reflection"]>
    : {};
  const scope = raw.scope === "binding" || raw.scope === "critical" ? raw.scope : "advisory";
  const decision = raw.decision === "ask_user" || raw.decision === "proceed_limited" ||
    raw.decision === "decline" || raw.decision === "takeover" ? raw.decision : "allow";
  const constraints = Array.isArray(raw.constraints)
    ? [...new Set(raw.constraints.filter((code): code is SupervisorConstraintCode =>
        typeof code === "string" && supervisorConstraintCodes.includes(code as SupervisorConstraintCode),
      ))]
    : [];
  const boundedDecision = decision === "takeover" && scope !== "critical" ? "decline" : decision;
  const boundedScope = scope === "critical" && boundedDecision !== "takeover"
    ? "binding"
    : scope === "advisory" && constraints.length ? "binding" : scope;
  return {
    scope: boundedScope,
    decision: boundedDecision,
    reasonCodes: list(raw.reasonCodes, 8),
    evidenceQuotes: list(raw.evidenceQuotes, 6),
    reflection: {
      missedEvidence: list(reflectionRaw.missedEvidence, 5),
      alternativeViews: list(reflectionRaw.alternativeViews, 5),
      interactionRisks: list(reflectionRaw.interactionRisks, 5),
      nextMoveOptions: list(reflectionRaw.nextMoveOptions, 5),
    },
    constraints,
    validForTurnNumber: typeof raw.validForTurnNumber === "number"
      ? Math.max(0, Math.min(999_999, Math.floor(raw.validForTurnNumber)))
      : 0,
  };
}

export function supervisionDirectivePrompt(value: unknown, currentTurnNumber: number) {
  const directive = sanitizeSupervisorDecision(value);
  if (!directive || directive.validForTurnNumber !== currentTurnNumber || directive.scope === "critical") return "";
  return [
    "上一轮后的督察反思（不改变你的身份、六层判断或用户当前主动权）：",
    `性质：${directive.scope === "binding" ? "以下白名单边界必须遵守" : "软反思，可按用户最新信息自主取舍"}`,
    `问题：${directive.reasonCodes.join("、") || "无"}`,
    `边界：${directive.constraints.join("、") || "无"}`,
    `可能遗漏：${directive.reflection.missedEvidence.join("；") || "无"}`,
    `互动风险：${directive.reflection.interactionRisks.join("；") || "无"}`,
    `可选下一步：${directive.reflection.nextMoveOptions.join("；") || "由你判断"}`,
    "不要向用户提及督察、检查点或约束代码。用户本轮的新信息与软建议冲突时，以用户本轮为准。",
  ].join("\n");
}
