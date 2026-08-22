import {
  emotionTheoryEntryByCode,
  emotionTheoryManual,
  otherTheoryLayers,
  theoryLayerIds,
  type TheoryLayerId,
} from "@/lib/emotion-theory";
import type { EmotionCanvas } from "@/lib/emotion-canvas";
import { canvasCommandIntent } from "@/lib/canvas-command";

export type WorksheetEvidenceKind = "new" | "confirmation" | "correction" | "rejection" | "boundary";
export type WorksheetEvidenceStatus = "active" | "superseded" | "rejected";
export type WorksheetConnectionStatus = "evidence_present" | "open" | "declined" | "contradicted";

export type WorksheetEvidence = {
  id: string;
  turnId: string;
  turnNumber: number;
  quote: string;
  kind: WorksheetEvidenceKind;
  status: WorksheetEvidenceStatus;
  layers: TheoryLayerId[];
};

export type WorksheetAnchor = {
  id: string;
  evidenceId: string;
  anchorLayer: TheoryLayerId;
  connections: Array<{
    layer: TheoryLayerId;
    status: WorksheetConnectionStatus;
    evidenceIds: string[];
  }>;
};

export type WorksheetCandidate = {
  evidenceId: string;
  layer: TheoryLayerId;
  code: string;
  label: string;
  coreMeaning: string;
  definition: string;
  boundary: string;
  source: string;
  references: string[];
  status: "candidate";
};

export type WorksheetFormalCode = {
  layer: TheoryLayerId;
  code: string;
  evidence: string;
  source: "consultant" | "user";
};

export type InvestigationWorksheet = {
  schemaVersion: 1;
  conversationId: string;
  revision: number;
  sourceThroughTurnNumber: number;
  theory: {
    version: string;
    contentHash: string;
    analysisModel: "radial_evidence_graph";
  };
  evidence: WorksheetEvidence[];
  anchors: WorksheetAnchor[];
  candidates: WorksheetCandidate[];
  formalCodes: WorksheetFormalCode[];
  lastUpdate: {
    turnId: string;
    status: "model" | "deterministic_fallback" | "unchanged";
  };
};

export type WorksheetCandidateCoverageAudit = {
  policy: "candidate_coverage_quality_gate_v1";
  evaluated: boolean;
  addedCandidateCodes: string[];
  ambiguousLayers: TheoryLayerId[];
};

export type WorksheetCandidateRetrieval = {
  code: string;
  retrievalScore: number;
};

function compact(value: unknown, limit = 1_000) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function stableId(prefix: string, value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

export function isWorksheetControlMessage(value: unknown) {
  const text = compact(value, 4_000);
  return canvasCommandIntent(text) !== null ||
    /^(?:请先)?核对整段对话|^请核对整段对话|^生成(?:当前|最终)?完整描述/.test(text);
}

function validLayers(value: unknown): TheoryLayerId[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is TheoryLayerId =>
        typeof item === "string" && theoryLayerIds.includes(item as TheoryLayerId),
      ))]
    : [];
}

export function createInvestigationWorksheet(conversationId = "") : InvestigationWorksheet {
  return {
    schemaVersion: 1,
    conversationId: compact(conversationId, 120),
    revision: 0,
    sourceThroughTurnNumber: 0,
    theory: {
      version: emotionTheoryManual.version,
      contentHash: emotionTheoryManual.contentHash,
      analysisModel: emotionTheoryManual.analysisModel.kind,
    },
    evidence: [],
    anchors: [],
    candidates: [],
    formalCodes: [],
    lastUpdate: { turnId: "", status: "unchanged" },
  };
}

export function sanitizeInvestigationWorksheet(
  value: unknown,
  fallback: InvestigationWorksheet = createInvestigationWorksheet(),
): InvestigationWorksheet {
  const raw = value && typeof value === "object" ? value as Partial<InvestigationWorksheet> : {};
  const conversationId = compact(raw.conversationId, 120) || fallback.conversationId;
  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence.flatMap((item, index) => {
        if (!item || typeof item !== "object") return [];
        const entry = item as Partial<WorksheetEvidence>;
        const quote = compact(entry.quote);
        if (!quote) return [];
        const turnId = compact(entry.turnId, 120) || `restored-${index + 1}`;
        const kind: WorksheetEvidenceKind = entry.kind === "confirmation" || entry.kind === "correction" ||
          entry.kind === "rejection" || entry.kind === "boundary" ? entry.kind : "new";
        const status: WorksheetEvidenceStatus = entry.status === "superseded" || entry.status === "rejected"
          ? entry.status
          : "active";
        return [{
          id: compact(entry.id, 120) || stableId("evidence", `${turnId}:${quote}`),
          turnId,
          turnNumber: typeof entry.turnNumber === "number"
            ? Math.max(0, Math.min(999, Math.floor(entry.turnNumber)))
            : 0,
          quote,
          kind,
          status,
          layers: validLayers(entry.layers),
        } satisfies WorksheetEvidence];
      }).slice(-160)
    : fallback.evidence;
  const evidenceIds = new Set(evidence.map((entry) => entry.id));
  const anchors = Array.isArray(raw.anchors)
    ? raw.anchors.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const entry = item as Partial<WorksheetAnchor>;
        const evidenceId = compact(entry.evidenceId, 120);
        const anchorLayer = validLayers([entry.anchorLayer])[0];
        if (!evidenceIds.has(evidenceId) || !anchorLayer) return [];
        const rawConnections = Array.isArray(entry.connections) ? entry.connections : [];
        const byLayer = new Map(rawConnections.flatMap((connection) => {
          if (!connection || typeof connection !== "object") return [];
          const candidate = connection as WorksheetAnchor["connections"][number];
          const layer = validLayers([candidate.layer])[0];
          if (!layer || layer === anchorLayer) return [];
          const status: WorksheetConnectionStatus = candidate.status === "evidence_present" ||
            candidate.status === "declined" || candidate.status === "contradicted"
            ? candidate.status
            : "open";
          return [[layer, {
            layer,
            status,
            evidenceIds: Array.isArray(candidate.evidenceIds)
              ? [...new Set(candidate.evidenceIds.filter((id) => typeof id === "string" && evidenceIds.has(id)))].slice(0, 12)
              : [],
          }] as const];
        }));
        const connections = otherTheoryLayers(anchorLayer).map((layer) => byLayer.get(layer) ?? ({
          layer,
          status: "open" as const,
          evidenceIds: [],
        }));
        return [{
          id: compact(entry.id, 120) || stableId("anchor", `${evidenceId}:${anchorLayer}`),
          evidenceId,
          anchorLayer,
          connections,
        } satisfies WorksheetAnchor];
      }).slice(-160)
    : fallback.anchors;
  const candidates = Array.isArray(raw.candidates)
    ? raw.candidates.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const entry = item as Partial<WorksheetCandidate>;
        const evidenceId = compact(entry.evidenceId, 120);
        const code = compact(entry.code, 40);
        const manual = emotionTheoryEntryByCode.get(code);
        if (!evidenceIds.has(evidenceId) || !manual || !theoryLayerIds.includes(manual.layer as TheoryLayerId)) return [];
        return [{
          evidenceId,
          layer: manual.layer as TheoryLayerId,
          code: manual.code,
          label: manual.label,
          coreMeaning: manual.coreMeaning,
          definition: manual.definition,
          boundary: manual.boundary,
          source: manual.source,
          references: manual.references,
          status: "candidate" as const,
        }];
      }).slice(-240)
    : fallback.candidates;
  const formalCodes = Array.isArray(raw.formalCodes)
    ? raw.formalCodes.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const entry = item as Partial<WorksheetFormalCode>;
        const code = compact(entry.code, 40);
        const manual = emotionTheoryEntryByCode.get(code);
        if (!manual || !theoryLayerIds.includes(manual.layer as TheoryLayerId)) return [];
        return [{
          layer: manual.layer as TheoryLayerId,
          code,
          evidence: compact(entry.evidence, 240),
          source: entry.source === "user" ? "user" as const : "consultant" as const,
        }];
      }).slice(-120)
    : fallback.formalCodes;
  const lastUpdate = raw.lastUpdate && typeof raw.lastUpdate === "object" ? raw.lastUpdate : fallback.lastUpdate;
  return {
    schemaVersion: 1,
    conversationId,
    revision: typeof raw.revision === "number" ? Math.max(0, Math.min(999_999, Math.floor(raw.revision))) : fallback.revision,
    sourceThroughTurnNumber: typeof raw.sourceThroughTurnNumber === "number"
      ? Math.max(0, Math.min(999, Math.floor(raw.sourceThroughTurnNumber)))
      : fallback.sourceThroughTurnNumber,
    theory: {
      version: emotionTheoryManual.version,
      contentHash: emotionTheoryManual.contentHash,
      analysisModel: emotionTheoryManual.analysisModel.kind,
    },
    evidence,
    anchors,
    candidates,
    formalCodes,
    lastUpdate: {
      turnId: compact(lastUpdate.turnId, 120),
      status: lastUpdate.status === "model" || lastUpdate.status === "deterministic_fallback"
        ? lastUpdate.status
        : "unchanged",
    },
  };
}

export function syncWorksheetFormalCodes(sheetValue: unknown, canvas: EmotionCanvas) {
  const sheet = sanitizeInvestigationWorksheet(sheetValue);
  return sanitizeInvestigationWorksheet({
    ...sheet,
    formalCodes: theoryLayerIds.flatMap((layer) => canvas[layer].map((item) => ({
      layer,
      code: item.code,
      evidence: item.evidence || "",
      source: item.source === "user" ? "user" : "consultant",
    }))),
  }, sheet);
}

/**
 * Broadens only the worksheet's review candidates when deterministic retrieval
 * has one clearly dominant match. It never creates formal codes, removes model
 * output, changes evidence status, or invents a layer anchor.
 */
export function strengthenWorksheetCandidateCoverage(
  sheetValue: unknown,
  input: {
    turnId: string;
    candidateCatalog: Partial<Record<TheoryLayerId, WorksheetCandidateRetrieval[]>>;
  },
): { worksheet: InvestigationWorksheet; audit: WorksheetCandidateCoverageAudit } {
  const sheet = sanitizeInvestigationWorksheet(sheetValue);
  const currentEvidence = sheet.evidence.find((entry) =>
    entry.turnId === compact(input.turnId, 120) && entry.status === "active",
  );
  const audit: WorksheetCandidateCoverageAudit = {
    policy: "candidate_coverage_quality_gate_v1",
    evaluated: Boolean(currentEvidence),
    addedCandidateCodes: [],
    ambiguousLayers: [],
  };
  if (!currentEvidence) return { worksheet: sheet, audit };

  const existingCodes = new Set(sheet.candidates
    .filter((entry) => entry.evidenceId === currentEvidence.id)
    .map((entry) => entry.code));
  const additions: WorksheetCandidate[] = [];

  for (const layer of theoryLayerIds) {
    const ranked = (input.candidateCatalog[layer] ?? [])
      .flatMap((entry) => {
        const manual = emotionTheoryEntryByCode.get(compact(entry.code, 40));
        const score = Number(entry.retrievalScore);
        return manual?.layer === layer && Number.isFinite(score)
          ? [{ manual, score }]
          : [];
      })
      .sort((left, right) => right.score - left.score || left.manual.code.localeCompare(right.manual.code));
    const top = ranked[0];
    if (!top || top.score < 20 || existingCodes.has(top.manual.code)) continue;
    const secondScore = ranked[1]?.score ?? 0;
    const dominant = top.score - secondScore >= 8 && (secondScore === 0 || top.score / secondScore >= 1.45);
    if (!dominant) {
      audit.ambiguousLayers.push(layer);
      continue;
    }
    additions.push({
      evidenceId: currentEvidence.id,
      layer,
      code: top.manual.code,
      label: top.manual.label,
      coreMeaning: top.manual.coreMeaning,
      definition: top.manual.definition,
      boundary: top.manual.boundary,
      source: top.manual.source,
      references: top.manual.references,
      status: "candidate",
    });
    existingCodes.add(top.manual.code);
    audit.addedCandidateCodes.push(top.manual.code);
  }

  if (!additions.length) return { worksheet: sheet, audit };
  return {
    worksheet: sanitizeInvestigationWorksheet({
      ...sheet,
      candidates: [...sheet.candidates, ...additions],
    }, sheet),
    audit,
  };
}

export function deterministicWorksheetAppend(
  sheetValue: unknown,
  input: { conversationId: string; turnId: string; turnNumber: number; userText: string; canvas: EmotionCanvas },
) {
  const previous = syncWorksheetFormalCodes(
    sanitizeInvestigationWorksheet(sheetValue, createInvestigationWorksheet(input.conversationId)),
    input.canvas,
  );
  const quote = compact(input.userText);
  if (!quote) return previous;
  if (isWorksheetControlMessage(quote)) {
    return sanitizeInvestigationWorksheet({
      ...previous,
      revision: previous.revision + 1,
      sourceThroughTurnNumber: Math.max(previous.sourceThroughTurnNumber, input.turnNumber),
      lastUpdate: { turnId: input.turnId, status: "unchanged" },
    }, previous);
  }
  const evidenceId = stableId("evidence", `${input.turnId}:${quote}`);
  if (previous.evidence.some((entry) => entry.id === evidenceId)) return previous;
  return sanitizeInvestigationWorksheet({
    ...previous,
    revision: previous.revision + 1,
    sourceThroughTurnNumber: Math.max(previous.sourceThroughTurnNumber, input.turnNumber),
    evidence: [...previous.evidence, {
      id: evidenceId,
      turnId: input.turnId,
      turnNumber: input.turnNumber,
      quote,
      kind: "new",
      status: "active",
      layers: [],
    }],
    lastUpdate: { turnId: input.turnId, status: "deterministic_fallback" },
  }, previous);
}

export function migrateLegacyUnderstanding(
  legacy: unknown,
  conversationId: string,
  canvas: EmotionCanvas,
) {
  const raw = legacy && typeof legacy === "object" ? legacy as { evidence?: unknown } : {};
  const evidence = Array.isArray(raw.evidence) ? raw.evidence : [];
  return syncWorksheetFormalCodes(sanitizeInvestigationWorksheet({
    ...createInvestigationWorksheet(conversationId),
    revision: evidence.length ? 1 : 0,
    sourceThroughTurnNumber: evidence.reduce((max, item) => {
      const turn = item && typeof item === "object" && typeof (item as { turnNumber?: unknown }).turnNumber === "number"
        ? (item as { turnNumber: number }).turnNumber
        : 0;
      return Math.max(max, turn);
    }, 0),
    evidence: evidence.map((item) => {
      const entry = item && typeof item === "object" ? item as Record<string, unknown> : {};
      return {
        ...entry,
        kind: entry.kind === "new_evidence" ? "new" : entry.kind,
        layers: validLayers(entry.layers),
      };
    }),
    lastUpdate: { turnId: "migration", status: "unchanged" },
  }), canvas);
}

export function investigationWorksheetPrompt(value: unknown, limit = 80) {
  const sheet = sanitizeInvestigationWorksheet(value);
  const activeIds = new Set(sheet.evidence.filter((entry) => entry.status === "active").map((entry) => entry.id));
  const view = {
    schema: "investigation_worksheet",
    usageContract: {
      role: "evidence_record",
      createsAgenda: false,
      openStatus: "evidence_not_established",
      instruction: "工作表只校正记忆、证据状态和正式编码。open 不是待办任务，不产生提问或对话议程。",
    },
    theory: sheet.theory,
    revision: sheet.revision,
    sourceThroughTurnNumber: sheet.sourceThroughTurnNumber,
    evidence: sheet.evidence.filter((entry) => entry.status === "active").slice(-limit),
    anchors: sheet.anchors.filter((entry) => activeIds.has(entry.evidenceId)).slice(-limit),
    candidates: sheet.candidates.filter((entry) => activeIds.has(entry.evidenceId)).slice(-limit * 2),
    formalCodes: sheet.formalCodes,
  };
  return JSON.stringify(view);
}
