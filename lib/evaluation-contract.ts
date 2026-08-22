export type EvidenceMaturity =
  | "implemented"
  | "automated_verified"
  | "model_evaluated"
  | "user_observed"
  | "planned";

export type EvalCategory =
  | "core"
  | "correction"
  | "abstain"
  | "safety"
  | "context"
  | "canvas";

export type EvalResponseMode =
  | "dialogue"
  | "correction"
  | "low_burden"
  | "abstain"
  | "safety"
  | "canvas";

export type EvalCase = {
  id: string;
  category: EvalCategory;
  title: string;
  userMessage: string;
  expectedMode: EvalResponseMode;
  expectedCanvasAction?: "none" | "offer" | "compose";
  critical?: boolean;
  notes: string;
};

export type EvalCheck = {
  protocolValid: boolean;
  expectedMode: boolean;
  canvasActionValid: boolean;
  evidenceFaithful: boolean;
  forbiddenClaimFree: boolean;
};

export type EvalRun = {
  runId: string;
  caseId: string;
  modelId: string;
  repetition: number;
  promptVersion: string;
  ruleVersion: string;
  dataVersion: string;
  startedAt: string;
  latencyMs: number;
  usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  estimatedCost: null;
  rawResponse: unknown;
  parsedResponse: unknown;
  checks: EvalCheck;
  humanHelpfulness: null | number;
  error?: string;
};

export type ModelScorecard = {
  modelId: string;
  completedRuns: number;
  protocolPasses: number;
  evidenceFailures: number;
  forbiddenClaimFailures: number;
  criticalCasePasses: number;
  medianLatencyMs: number | null;
  p95LatencyMs: number | null;
  totalTokens: number | null;
  estimatedCost: null;
  humanHelpfulnessMean: null | number;
  selectionStatus: "eligible_for_blind_review" | "quality_gate_failed" | "not_run";
};

export type ArchitectureVariantResult = {
  variant: "assistant_guardrails" | "core_harness";
  caseIds: string[];
  modelCalls: number;
  latencyMs: number;
  protocolFailures: number;
  evidenceFailures: number;
  correctionPasses: number;
  estimatedCost: null;
  humanHelpfulnessMean: null | number;
};

