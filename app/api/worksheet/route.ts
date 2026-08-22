import {
  createInvestigationWorksheet,
  deterministicWorksheetAppend,
  isWorksheetControlMessage,
  sanitizeInvestigationWorksheet,
  strengthenWorksheetCandidateCoverage,
  syncWorksheetFormalCodes,
} from "@/lib/investigation-worksheet";
import {
  layerIds,
  sanitizeCanvas,
  searchTheoryCodebook,
  type LayerId,
} from "@/lib/emotion-canvas";
import {
  emotionTheoryFoundationPrompt,
  emotionTheoryManual,
} from "@/lib/emotion-theory";
import {
  gatewayIsConfigured,
  modelGatewayHeaders,
  modelGatewayRequestControls,
  resolveModelGateway,
} from "@/lib/model-gateway";
import { readLocalModelGateway } from "@/lib/local-model-gateway-store";

type ModelToolCall = {
  function?: { arguments?: string };
};

type ModelResponse = {
  choices?: Array<{ message?: { content?: string | null; tool_calls?: ModelToolCall[] } }>;
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  error?: { message?: string };
};

async function getBindings() {
  const processBindings = typeof process === "undefined"
    ? {}
    : process.env as Record<string, string | undefined>;
  try {
    const runtime = await import("cloudflare:workers");
    return {
      ...processBindings,
      ...(runtime.env as unknown as Record<string, string | undefined>),
    };
  } catch {
    return processBindings;
  }
}

async function getConfig(override?: unknown) {
  const bindings = await getBindings();
  const genericGateway = Boolean(bindings.MODEL_API_KEY?.trim() || bindings.MODEL_BASE_URL?.trim() || bindings.MODEL_NAME?.trim());
  const local = override ? null : await readLocalModelGateway("worksheet");
  return resolveModelGateway({
    provider: genericGateway ? bindings.MODEL_PROVIDER?.trim() || "custom" : "supervisor",
    apiKey: bindings.SUPERVISOR_API_KEY?.trim() || (genericGateway ? bindings.MODEL_API_KEY?.trim() : "") || bindings.DEEPSEEK_API_KEY?.trim() || "",
    baseUrl: (
      bindings.SUPERVISOR_BASE_URL?.trim() ||
      (genericGateway ? bindings.MODEL_BASE_URL?.trim() : "") ||
      bindings.DEEPSEEK_BASE_URL?.trim() ||
      "https://api.deepseek.com"
    ).replace(/\/$/, ""),
    model: bindings.SUPERVISOR_MODEL?.trim() || (genericGateway ? bindings.MODEL_NAME?.trim() : "") || bindings.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
  }, override || local);
}

function compact(value: unknown, limit: number) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

function stringList(value: unknown, allowed?: Set<string>) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string =>
    typeof item === "string" && (!allowed || allowed.has(item)),
  ))];
}

function toolArguments(response: ModelResponse) {
  const message = response.choices?.[0]?.message;
  const content = message?.tool_calls?.[0]?.function?.arguments || message?.content || "";
  const json = content.match(/\{[\s\S]*\}/)?.[0] || content;
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

const updateWorksheetTool = {
  type: "function",
  function: {
    name: "submit_worksheet_update",
    description: "提交纯结构化调查工作表增量。不得包含建议、问题、回复或督导判断。",
    parameters: {
      type: "object",
      properties: {
        evidenceKind: {
          type: "string",
          enum: ["new", "confirmation", "correction", "rejection", "boundary"],
        },
        anchorLayers: {
          type: "array",
          maxItems: 6,
          items: { type: "string", enum: [...layerIds] },
        },
        evidencedLayers: {
          type: "array",
          maxItems: 6,
          items: { type: "string", enum: [...layerIds] },
        },
        declinedLayers: {
          type: "array",
          maxItems: 6,
          items: { type: "string", enum: [...layerIds] },
        },
        contradictedLayers: {
          type: "array",
          maxItems: 6,
          items: { type: "string", enum: [...layerIds] },
        },
        candidateCodes: {
          type: "array",
          maxItems: 18,
          items: { type: "string" },
        },
        supersedeEvidenceIds: {
          type: "array",
          maxItems: 12,
          items: { type: "string" },
        },
        rejectEvidenceIds: {
          type: "array",
          maxItems: 12,
          items: { type: "string" },
        },
      },
      required: [
        "evidenceKind",
        "anchorLayers",
        "evidencedLayers",
        "declinedLayers",
        "contradictedLayers",
        "candidateCodes",
        "supersedeEvidenceIds",
        "rejectEvidenceIds",
      ],
    },
  },
} as const;

function applyModelUpdate(
  fallbackValue: unknown,
  args: Record<string, unknown>,
  turnId: string,
) {
  const fallback = sanitizeInvestigationWorksheet(fallbackValue);
  const currentEvidence = fallback.evidence.find((entry) => entry.turnId === turnId);
  if (!currentEvidence) return fallback;
  const allowedLayers = new Set<string>(layerIds);
  const anchorLayers = stringList(args.anchorLayers, allowedLayers) as LayerId[];
  const evidencedLayers = stringList(args.evidencedLayers, allowedLayers) as LayerId[];
  const declinedLayers = new Set(stringList(args.declinedLayers, allowedLayers));
  const contradictedLayers = new Set(stringList(args.contradictedLayers, allowedLayers));
  const knownEvidenceIds = new Set(fallback.evidence.map((entry) => entry.id));
  const supersededIds = new Set(stringList(args.supersedeEvidenceIds, knownEvidenceIds));
  const rejectedIds = new Set(stringList(args.rejectEvidenceIds, knownEvidenceIds));
  supersededIds.delete(currentEvidence.id);
  rejectedIds.delete(currentEvidence.id);
  const evidenceKind = args.evidenceKind === "confirmation" || args.evidenceKind === "correction" ||
    args.evidenceKind === "rejection" || args.evidenceKind === "boundary"
    ? args.evidenceKind
    : "new";
  const evidence = fallback.evidence.map((entry) => {
    if (entry.id === currentEvidence.id) {
      return { ...entry, kind: evidenceKind, layers: evidencedLayers };
    }
    if (rejectedIds.has(entry.id)) return { ...entry, status: "rejected" as const };
    if (supersededIds.has(entry.id)) return { ...entry, status: "superseded" as const };
    return entry;
  });
  const evidenceIds = new Set(evidence.map((entry) => entry.id));
  const anchors = [
    ...fallback.anchors.filter((entry) => entry.evidenceId !== currentEvidence.id),
    ...anchorLayers.map((anchorLayer) => ({
      id: `anchor-${currentEvidence.id}-${anchorLayer}`,
      evidenceId: currentEvidence.id,
      anchorLayer,
      connections: layerIds.filter((layer) => layer !== anchorLayer).map((layer) => ({
        layer,
        status: contradictedLayers.has(layer)
          ? "contradicted" as const
          : declinedLayers.has(layer)
            ? "declined" as const
            : evidencedLayers.includes(layer)
              ? "evidence_present" as const
              : "open" as const,
        evidenceIds: evidencedLayers.includes(layer) ? [currentEvidence.id] : [],
      })),
    })),
  ];
  const allowedCandidates = new Set(layerIds.flatMap((layer) =>
    searchTheoryCodebook(layer, [currentEvidence.quote], 6).map((entry) => entry.code),
  ));
  const selectedCodes = stringList(args.candidateCodes, allowedCandidates);
  const candidates = [
    ...fallback.candidates.filter((entry) => entry.evidenceId !== currentEvidence.id),
    ...selectedCodes.flatMap((code) => {
      const candidate = layerIds.flatMap((layer) => searchTheoryCodebook(layer, [currentEvidence.quote], 6))
        .find((entry) => entry.code === code);
      if (!candidate || !evidenceIds.has(currentEvidence.id)) return [];
      return [{
        evidenceId: currentEvidence.id,
        layer: candidate.layer as LayerId,
        code: candidate.code,
        label: candidate.label,
        coreMeaning: candidate.coreMeaning,
        definition: candidate.definition,
        boundary: candidate.boundary,
        source: candidate.source,
        references: candidate.references,
        status: "candidate" as const,
      }];
    }),
  ];
  return sanitizeInvestigationWorksheet({
    ...fallback,
    evidence,
    anchors,
    candidates,
    lastUpdate: { turnId, status: "model" },
  }, fallback);
}

export async function GET() {
  const config = await getConfig();
  return Response.json({
    configured: gatewayIsConfigured(config),
    model: config.model,
    ...(gatewayIsConfigured(config) ? { provider: config.provider, baseUrl: config.baseUrl } : {}),
    theory: {
      version: emotionTheoryManual.version,
      contentHash: emotionTheoryManual.contentHash,
      analysisModel: emotionTheoryManual.analysisModel.kind,
      entries: emotionTheoryManual.entries.length,
    },
  });
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  let fallback = createInvestigationWorksheet();
  try {
    const payload = await request.json() as Record<string, unknown>;
    const config = await getConfig();
    const conversationId = compact(payload.conversationId, 120);
    const turnId = compact(payload.turnId, 120);
    const turnNumber = typeof payload.turnNumber === "number"
      ? Math.max(0, Math.min(999, Math.floor(payload.turnNumber)))
      : 0;
    const userText = compact(payload.userMessage, 4_000);
    const canvas = sanitizeCanvas(payload.canvas);
    if (!conversationId || !turnId || !userText) {
      return Response.json({ code: "invalid_worksheet_request", error: "调查工作表请求缺少当前轮证据" }, { status: 400 });
    }
    const previous = sanitizeInvestigationWorksheet(
      payload.worksheet,
      createInvestigationWorksheet(conversationId),
    );
    const isolatedPrevious = previous.conversationId && previous.conversationId !== conversationId
      ? createInvestigationWorksheet(conversationId)
      : previous;
    fallback = deterministicWorksheetAppend(isolatedPrevious, {
      conversationId,
      turnId,
      turnNumber,
      userText,
      canvas,
    });
    if (isWorksheetControlMessage(userText)) {
      return Response.json({
        worksheet: fallback,
        degraded: false,
        model: (await getConfig()).model,
        latencyMs: Date.now() - startedAt,
        diagnostics: { requestId, phase: "control_turn_sync" },
      });
    }
    if (!gatewayIsConfigured(config)) {
      return Response.json({
        worksheet: fallback,
        degraded: true,
        code: "worksheet_model_not_configured",
        model: config.model,
        latencyMs: Date.now() - startedAt,
        diagnostics: { requestId, phase: "deterministic_fallback" },
      });
    }
    const retrievalCatalog = Object.fromEntries(layerIds.map((layer) => [
      layer,
      searchTheoryCodebook(layer, [userText], 6),
    ]));
    const candidateCatalog = Object.fromEntries(layerIds.map((layer) => [
      layer,
      retrievalCatalog[layer].map((entry) => ({
        code: entry.code,
        label: entry.label,
        coreMeaning: entry.coreMeaning,
        definition: entry.definition,
        boundary: entry.boundary,
        source: entry.source,
        references: entry.references,
      })),
    ]));
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: modelGatewayHeaders(config),
    body: JSON.stringify({
        model: config.model,
        temperature: 0,
        messages: [
          {
            role: "system",
            content: [
              "你是独立的调查工作表电脑 Agent。你只更新结构化数据，不与用户对话。",
              "你的输出没有建议、提问、回应、安慰、人格表达或督导判断。",
              "保留当前用户消息作为完整原话证据。识别它明确提供了哪些层；没有明确证据的联系保持 open。",
              "从每个已有证据层建立锚点，并逐一登记它与另外五层的联系状态。不能把联系可能性写成用户事实。",
              "candidateCodes 只能从本轮候选目录选择，仍然只是候选，不是正式编码。",
              emotionTheoryFoundationPrompt(),
            ].join("\n"),
          },
          {
            role: "user",
            content: JSON.stringify({
              operation: "update_investigation_worksheet",
              currentTurn: { turnId, turnNumber, quote: userText },
              previousWorksheet: syncWorksheetFormalCodes(isolatedPrevious, canvas),
              candidateCatalog,
            }),
          },
        ],
        tools: [updateWorksheetTool],
        tool_choice: { type: "function", function: { name: "submit_worksheet_update" } },
        ...modelGatewayRequestControls(config),
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const modelPayload = await response.json().catch(() => ({})) as ModelResponse;
    if (!response.ok) throw new Error(modelPayload.error?.message || `电脑模型请求失败（HTTP ${response.status}）`);
    const args = toolArguments(modelPayload);
    const modelWorksheet = applyModelUpdate(fallback, args, turnId);
    const coverage = strengthenWorksheetCandidateCoverage(modelWorksheet, {
      turnId,
      candidateCatalog: retrievalCatalog,
    });
    return Response.json({
      worksheet: coverage.worksheet,
      degraded: false,
      model: modelPayload.model || config.model,
      latencyMs: Date.now() - startedAt,
      usage: {
        promptTokens: modelPayload.usage?.prompt_tokens ?? 0,
        completionTokens: modelPayload.usage?.completion_tokens ?? 0,
        totalTokens: modelPayload.usage?.total_tokens ?? 0,
      },
      diagnostics: { requestId, phase: "worksheet_model", candidateCoverage: coverage.audit },
    });
  } catch (error) {
    console.error(JSON.stringify({
      requestId,
      event: "worksheet_update_failed",
      message: error instanceof Error ? error.message : String(error),
    }));
    return Response.json({
      worksheet: fallback,
      degraded: true,
      code: "worksheet_update_failed",
      model: (await getConfig()).model,
      latencyMs: Date.now() - startedAt,
      diagnostics: { requestId, phase: "deterministic_fallback" },
    });
  }
}
