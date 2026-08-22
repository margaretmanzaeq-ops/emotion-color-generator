import {
  entryByCode,
  layerIds,
  layerLabels,
  type CanvasItemStatus,
  type LayerId,
} from "@/lib/emotion-canvas";

export const generatedImageStyles = ["abstract", "still_life", "landscape"] as const;
export type GeneratedImageStyle = (typeof generatedImageStyles)[number];

export const generatedImageStyleLabels: Record<GeneratedImageStyle, string> = {
  abstract: "抽象色域",
  still_life: "象征静物",
  landscape: "氛围风景",
};

export type GeneratedImageSelection = {
  layer: LayerId;
  code: string;
  status: Exclude<CanvasItemStatus, "user_rejected">;
};

export type GeneratedImageCode = GeneratedImageSelection & {
  label: string;
  hex: string;
};

export type GeneratedImageMetadata = {
  assetId: string;
  model: "hy-image-v3";
  style: GeneratedImageStyle;
  selectedCodes: GeneratedImageCode[];
  revisedPrompt?: string;
  providerRequestId?: string;
  totalTokens: number;
  createdAt: string;
  mimeType: "image/png" | "image/jpeg";
};

export type GeneratedImageRequest = {
  conversationId: string;
  selections: GeneratedImageSelection[];
  style: GeneratedImageStyle;
};

export type GeneratedImageResponse = {
  ok: true;
  imageBase64: string;
  metadata: GeneratedImageMetadata;
  usage: {
    attempts: number;
    successes: number;
    unknown: number;
    totalTokens: number;
    dailyLimit: number;
    warningAt: number;
  };
};

const validStatuses = new Set<GeneratedImageSelection["status"]>([
  "proposed",
  "user_confirmed",
  "user_corrected",
]);

export function isGeneratedImageStyle(value: unknown): value is GeneratedImageStyle {
  return typeof value === "string" && generatedImageStyles.includes(value as GeneratedImageStyle);
}

export function sanitizeGeneratedImageSelections(value: unknown): GeneratedImageSelection[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    if (!layerIds.includes(raw.layer as LayerId) || typeof raw.code !== "string") return [];
    const layer = raw.layer as LayerId;
    const code = raw.code.trim().slice(0, 40);
    const entry = entryByCode.get(code);
    if (!entry || !code.startsWith(`${layer}.`) || seen.has(code)) return [];
    if (!validStatuses.has(raw.status as GeneratedImageSelection["status"])) return [];
    seen.add(code);
    return [{ layer, code, status: raw.status as GeneratedImageSelection["status"] }];
  }).slice(0, 12);
}

export function resolveGeneratedImageCodes(selections: GeneratedImageSelection[]): GeneratedImageCode[] {
  return selections.flatMap((selection) => {
    const entry = entryByCode.get(selection.code);
    if (!entry || !selection.code.startsWith(`${selection.layer}.`)) return [];
    return [{ ...selection, label: entry.label, hex: entry.hex }];
  });
}

const statusPromptLabels: Record<GeneratedImageSelection["status"], string> = {
  proposed: "由用户主动纳入的暂定理解",
  user_confirmed: "用户已经确认",
  user_corrected: "用户已经修正并确认",
};

const stylePrompts: Record<GeneratedImageStyle, string> = {
  abstract: "抽象色域艺术，以层叠色块、柔和纹理、空间张力和留白表达变化，不出现人物、文字或符号标签",
  still_life: "象征性静物构图，以克制的日常物件、光线和空间关系表达张力，不出现人物、文字或可识别品牌",
  landscape: "非写实氛围风景，以天气、地形、光线和空间距离表达变化，不出现人物、文字或具体地点",
};

export function buildGeneratedImagePrompt(
  selections: GeneratedImageSelection[],
  style: GeneratedImageStyle,
) {
  const codes = resolveGeneratedImageCodes(selections);
  if (!codes.length) throw new Error("image_codes_required");
  const layers = codes.map((item) =>
    `${layerLabels[item.layer]}：${item.label}（${item.hex}，${statusPromptLabels[item.status]}）`,
  ).join("；");
  const palette = [...new Set(codes.map((item) => item.hex))].join("、");
  return [
    "创作一张用于个人自我理解回顾的情绪意象图，而不是心理诊断、人格画像或治疗建议。",
    stylePrompts[style],
    `画布色板：${palette}。将这些颜色作为画面的主要配色，并允许自然的明暗过渡。`,
    `经过用户选择的画布编码：${layers}。只把它们转译成颜色、构图和氛围，不在图中书写编码、标签或解释。`,
    "保持含蓄、开放和可自行解释的视觉，不制造灾难、伤害、医学意象、恐怖元素，不推断性别、年龄、外貌或现实身份。",
    "画面完整、细节清晰、无边框、无额外文字、无 logo；右下角仅保留接口指定的 AI 生成脚注。",
  ].join("\n").slice(0, 4_000);
}

export function sanitizeGeneratedImageMetadata(value: unknown): GeneratedImageMetadata | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<GeneratedImageMetadata>;
  const assetId = typeof raw.assetId === "string" ? raw.assetId.trim().slice(0, 120) : "";
  const style = isGeneratedImageStyle(raw.style) ? raw.style : null;
  const selectedCodes = sanitizeGeneratedImageSelections(raw.selectedCodes);
  const codes = resolveGeneratedImageCodes(selectedCodes);
  const mimeType = raw.mimeType === "image/jpeg" ? "image/jpeg" as const : "image/png" as const;
  if (!assetId || !style || !codes.length) return null;
  return {
    assetId,
    model: "hy-image-v3",
    style,
    selectedCodes: codes,
    revisedPrompt: typeof raw.revisedPrompt === "string" ? raw.revisedPrompt.slice(0, 4_000) : undefined,
    providerRequestId: typeof raw.providerRequestId === "string" ? raw.providerRequestId.slice(0, 160) : undefined,
    totalTokens: typeof raw.totalTokens === "number" && Number.isFinite(raw.totalTokens)
      ? Math.max(0, Math.floor(raw.totalTokens))
      : 0,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt.slice(0, 40) : new Date().toISOString(),
    mimeType,
  };
}
