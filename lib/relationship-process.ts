export type ResponsePull = "rescue" | "agree" | "argue" | "prove" | "punish" | "withdraw" | "none";
export type RelationalHypothesisKind = "transference_like" | "response_pull" | "projection_pressure" | "objectification_risk";

export type RelationalHypothesis = {
  id: string;
  kind: RelationalHypothesisKind;
  responsePull: ResponsePull;
  evidence: string;
  confidence: "low" | "medium" | "high";
  status: "tentative" | "confirmed" | "rejected";
  expiresAfterTurn: number;
};

export type RelationalProcessState = {
  hypotheses: RelationalHypothesis[];
  lastUpdatedTurnId: string;
};

export function createRelationalProcessState(): RelationalProcessState {
  return { hypotheses: [], lastUpdatedTurnId: "" };
}

export function sanitizeRelationalProcessState(value: unknown, fallback: RelationalProcessState = createRelationalProcessState()): RelationalProcessState {
  const raw = value && typeof value === "object" ? value as Partial<RelationalProcessState> : {};
  const hypotheses = Array.isArray(raw.hypotheses)
    ? raw.hypotheses.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const candidate = item as Partial<RelationalHypothesis>;
        const kind = candidate.kind === "transference_like" || candidate.kind === "response_pull" || candidate.kind === "projection_pressure" || candidate.kind === "objectification_risk"
          ? candidate.kind
          : null;
        const responsePull = candidate.responsePull === "rescue" || candidate.responsePull === "agree" || candidate.responsePull === "argue" || candidate.responsePull === "prove" || candidate.responsePull === "punish" || candidate.responsePull === "withdraw"
          ? candidate.responsePull
          : "none";
        if (!kind || typeof candidate.evidence !== "string" || !candidate.evidence.trim()) return [];
        return [{
          id: typeof candidate.id === "string" ? candidate.id.slice(0, 80) : crypto.randomUUID(),
          kind,
          responsePull,
          evidence: candidate.evidence.trim().slice(0, 240),
          confidence: candidate.confidence === "high" || candidate.confidence === "medium" ? candidate.confidence : "low",
          status: candidate.status === "confirmed" || candidate.status === "rejected" ? candidate.status : "tentative",
          expiresAfterTurn: typeof candidate.expiresAfterTurn === "number" ? Math.max(0, Math.min(9999, Math.floor(candidate.expiresAfterTurn))) : 0,
        } satisfies RelationalHypothesis];
      }).slice(-4)
    : fallback.hypotheses;
  return {
    hypotheses,
    lastUpdatedTurnId: typeof raw.lastUpdatedTurnId === "string" ? raw.lastUpdatedTurnId.slice(0, 120) : fallback.lastUpdatedTurnId,
  };
}

export function expireRelationalHypotheses(state: RelationalProcessState, turnNumber: number): RelationalProcessState {
  return {
    ...state,
    hypotheses: state.hypotheses.filter((item) => item.status !== "rejected" && item.expiresAfterTurn >= turnNumber),
  };
}

export function relationshipPrompt(state: RelationalProcessState, turnNumber: number) {
  const active = expireRelationalHypotheses(state, turnNumber).hypotheses;
  if (!active.length) return "当前没有可用的关系过程假设。不要主动寻找移情、投射或反移情。";
  return [
    "以下只是后台可撤回假设，不是诊断，也不能直接告诉用户：",
    ...active.map((item) => `- ${item.kind}; responsePull=${item.responsePull}; 证据=${item.evidence}; 置信度=${item.confidence}`),
    "只有在当前对话中有直接帮助且证据充分时，才用普通语言试探互动模式；不要给用户贴专业标签。",
  ].join("\n");
}
