import {
  entryByCode,
  layerIds,
  layerLabels,
  type CanvasItem,
  type CanvasItemRelation,
  type EmotionCanvas,
  type LayerId,
} from "@/lib/emotion-canvas";

export const canvasInquiryStatuses = ["open", "ready_to_update", "updating"] as const;
export type CanvasInquiryStatus = (typeof canvasInquiryStatuses)[number];

export type CanvasInquiry = {
  version: 1;
  id: string;
  recordId: string;
  layer: LayerId;
  code: string;
  label: string;
  relation: CanvasItemRelation;
  evidenceQuotes: string[];
  rationale: string;
  status: CanvasInquiryStatus;
  startedAt: string;
  startedTurnNumber: number;
  updatedAt: string;
  readinessReason?: string;
};

function compactText(value: unknown, limit: number) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function currentCanvasItem(canvas: EmotionCanvas, layer: LayerId, code: string) {
  return canvas[layer].find((item) => item.code === code) ?? null;
}

export function createCanvasInquiry(
  layer: LayerId,
  item: CanvasItem,
  turnNumber: number,
  now = new Date().toISOString(),
): CanvasInquiry {
  const entry = entryByCode.get(item.code);
  return {
    version: 1,
    id: `canvas-inquiry-${crypto.randomUUID()}`,
    recordId: item.id,
    layer,
    code: item.code,
    label: entry?.label || item.code,
    relation: item.relation,
    evidenceQuotes: item.evidenceQuotes.slice(0, 8),
    rationale: item.rationale,
    status: "open",
    startedAt: now,
    startedTurnNumber: Math.max(0, Math.floor(turnNumber)),
    updatedAt: now,
  };
}

export function sanitizeCanvasInquiry(
  value: unknown,
  canvas: EmotionCanvas,
): CanvasInquiry | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<CanvasInquiry>;
  if (!layerIds.includes(raw.layer as LayerId) || typeof raw.code !== "string") return null;
  const layer = raw.layer as LayerId;
  const item = currentCanvasItem(canvas, layer, raw.code);
  const entry = entryByCode.get(raw.code);
  if (!item || !entry) return null;
  const now = new Date().toISOString();
  return {
    version: 1,
    id: compactText(raw.id, 160) || `canvas-inquiry-${item.id}`,
    recordId: item.id,
    layer,
    code: item.code,
    label: entry.label,
    relation: item.relation,
    evidenceQuotes: item.evidenceQuotes.slice(0, 8),
    rationale: item.rationale,
    status: raw.status === "updating"
      ? "open"
      : canvasInquiryStatuses.includes(raw.status as CanvasInquiryStatus)
        ? raw.status as CanvasInquiryStatus
        : "open",
    startedAt: compactText(raw.startedAt, 40) || now,
    startedTurnNumber: typeof raw.startedTurnNumber === "number"
      ? Math.max(0, Math.min(1_000_000, Math.floor(raw.startedTurnNumber)))
      : 0,
    updatedAt: compactText(raw.updatedAt, 40) || now,
    readinessReason: compactText(raw.readinessReason, 300) || undefined,
  };
}

export function markCanvasInquiryReady(
  inquiry: CanvasInquiry,
  reason: unknown,
  now = new Date().toISOString(),
): CanvasInquiry {
  return {
    ...inquiry,
    status: "ready_to_update",
    readinessReason: compactText(reason, 300) || undefined,
    updatedAt: now,
  };
}

export function markCanvasInquiryUpdating(
  inquiry: CanvasInquiry,
  reason: unknown,
  now = new Date().toISOString(),
): CanvasInquiry {
  return {
    ...inquiry,
    status: "updating",
    readinessReason: compactText(reason, 300) || inquiry.readinessReason,
    updatedAt: now,
  };
}

export function canvasInquiryModelContract(inquiry: CanvasInquiry | null) {
  if (!inquiry) return null;
  return {
    schema: "canvas_inquiry_focus_v1",
    continuity: "same_conversation",
    target: {
      recordId: inquiry.recordId,
      layer: inquiry.layer,
      layerLabel: layerLabels[inquiry.layer],
      code: inquiry.code,
      label: inquiry.label,
      relation: inquiry.relation,
      evidenceQuotes: inquiry.evidenceQuotes,
      rationale: inquiry.rationale,
    },
    status: inquiry.status,
    scope: {
      primary: "understand_user_challenge_to_target_record",
      keepPriorConversationContext: true,
      worksheetGapsCreateAgenda: false,
      unrelatedCodingProbes: false,
      userCanRedirect: true,
      safetyCanPreempt: true,
    },
    completion: {
      question: "whether_target_should_be_retained_removed_replaced_or_supplemented",
      signalTool: "mark_canvas_inquiry_ready",
      whenAgreementIsClear: "must_signal_in_same_turn_before_opening_another_topic",
      afterAgreement: "do_not_ask_an_unrelated_followup_question",
      canvasUpdateAfterValidatedConsensus: "automatic",
      userEndingDiscussionTriggersUpdate: true,
      canvasUpdateRequiresUserAction: false,
    },
  };
}

export function canvasInquiryPrompt(inquiry: CanvasInquiry | null) {
  const contract = canvasInquiryModelContract(inquiry);
  return contract ? JSON.stringify(contract) : "";
}
