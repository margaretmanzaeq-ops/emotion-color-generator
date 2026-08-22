import {
  buildGeneratedImagePrompt,
  isGeneratedImageStyle,
  resolveGeneratedImageCodes,
  sanitizeGeneratedImageSelections,
  type GeneratedImageMetadata,
  type GeneratedImageResponse,
} from "@/lib/generated-image";
import {
  isLocalSettingsRequest,
  localImageDailyLimit,
  localImageUsagePublic,
  readLocalImageGenerationFile,
  writeLocalImageGenerationFile,
} from "@/lib/local-image-generation-store";

type RuntimeBindings = Record<string, string | undefined>;
const endpoint = "https://tokenhub.tencentmaas.com/v1/wand/hunyuan-image/v3-generation";
const model = "hy-image-v3" as const;
const maximumRequestBytes = 16_384;
const maximumProviderPayloadBytes = 1_048_576;
const maximumImageBytes = 15 * 1024 * 1024;
let generationInFlight = false;

async function getBindings(): Promise<RuntimeBindings> {
  const processBindings = typeof process === "undefined" ? {} : process.env as RuntimeBindings;
  try {
    const runtime = await import("cloudflare:workers");
    return { ...processBindings, ...(runtime.env as unknown as RuntimeBindings) };
  } catch {
    return processBindings;
  }
}

function errorResponse(code: string, error: string, status: number, details: Record<string, unknown> = {}) {
  return Response.json({ ok: false, code, error, ...details }, { status, headers: { "cache-control": "no-store" } });
}

function safeNetworkDiagnostic(error: unknown) {
  return error instanceof Error
    ? `${error.name}: ${error.message}`.replace(/Bearer\s+\S+/gi, "Bearer [hidden]").slice(0, 300)
    : "unknown_fetch_error";
}

function safeUrlHost(value: unknown) {
  if (typeof value !== "string") return "";
  try { return new URL(value).hostname.toLowerCase(); } catch { return ""; }
}

export function providerError(status: number) {
  if (status === 401) return ["tokenhub_unauthorized", "TokenHub API Key 无效、已停用或无权访问生图模型"] as const;
  if (status === 402) return ["tokenhub_billing_required", "TokenHub 当前没有可用免费额度，且未开启后付费；请先在在线推理服务中启用计费"] as const;
  if (status === 422) return ["tokenhub_content_rejected", "本次图像提示触发了内容安全审核，没有生成图片"] as const;
  if (status === 429) return ["tokenhub_rate_limited", "TokenHub 当前并发或调用频率已达上限，请稍后手动重试"] as const;
  return ["tokenhub_request_failed", `TokenHub 返回 HTTP ${status}`] as const;
}

export function validProviderImageUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || (!hostname.endsWith(".myqcloud.com") && !hostname.endsWith(".tencentcos.cn"))) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 32_768) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + 32_768)));
  }
  return btoa(binary);
}

export function detectImageMime(bytes: Uint8Array): GeneratedImageMetadata["mimeType"] | null {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return "image/jpeg";
  }
  return null;
}

export function imageBytesMatchMime(bytes: Uint8Array, mimeType: string) {
  return detectImageMime(bytes) === mimeType;
}

async function markUnknown() {
  const file = await readLocalImageGenerationFile();
  file.usage.unknown += 1;
  await writeLocalImageGenerationFile(file);
}

export async function POST(request: Request) {
  if (!isLocalSettingsRequest(request)) {
    return errorResponse("local_image_generation_only", "混元生图目前只允许从本机 MoodLens 访问", 403);
  }
  const contentLength = Number.parseInt(request.headers.get("content-length") || "0", 10);
  if (contentLength > maximumRequestBytes) return errorResponse("request_too_large", "生图请求超过本地安全限制", 413);
  if (generationInFlight) return errorResponse("image_generation_busy", "已有一张意象图正在生成，请等待完成", 429);

  const rawText = await request.text();
  if (new TextEncoder().encode(rawText).byteLength > maximumRequestBytes) {
    return errorResponse("request_too_large", "生图请求超过本地安全限制", 413);
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return errorResponse("invalid_json", "生图请求不是有效 JSON", 400);
  }
  const conversationId = typeof body.conversationId === "string" ? body.conversationId.trim().slice(0, 120) : "";
  const submittedSelections = Array.isArray(body.selections) ? body.selections : [];
  const selections = sanitizeGeneratedImageSelections(submittedSelections);
  const style = isGeneratedImageStyle(body.style) ? body.style : null;
  if (!conversationId) return errorResponse("conversation_id_required", "缺少当前对话标识", 400);
  if (!style || submittedSelections.length < 1 || submittedSelections.length > 12 || selections.length !== submittedSelections.length) {
    return errorResponse("invalid_image_selection", "请选择 1–12 条有效编码和一种视觉方式", 400);
  }

  generationInFlight = true;
  try {
    const [file, bindings] = await Promise.all([readLocalImageGenerationFile(), getBindings()]);
    const apiKey = file.config.apiKey || bindings.TOKENHUB_IMAGE_API_KEY?.trim() || "";
    if (!apiKey || (file.config.apiKey && (!file.config.enabled || !file.config.health?.ok))) {
      return errorResponse("image_generation_not_configured", "请先在本机 API 设置页检测并启用 TokenHub 生图", 503);
    }
    const dailyLimit = localImageDailyLimit(bindings);
    if (file.usage.attempts >= dailyLimit) {
      return errorResponse("image_daily_limit_reached", `今天已达到 ${dailyLimit} 次本地生图上限`, 429, {
        usage: localImageUsagePublic(file, dailyLimit),
      });
    }

    file.usage.attempts += 1;
    await writeLocalImageGenerationFile(file);
    const prompt = buildGeneratedImagePrompt(selections, style);
    let providerResponse: Response;
    try {
      providerResponse = await fetch(endpoint, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          prompt,
          size: "1024x1024",
          revise: true,
          footnote: "AI生成·MoodLens",
        }),
        signal: AbortSignal.timeout(90_000),
          redirect: "manual",
      });
    } catch (error) {
      await markUnknown().catch(() => undefined);
      const timeout = error instanceof Error && error.name === "TimeoutError";
      return errorResponse(timeout ? "tokenhub_timeout" : "tokenhub_network_error", timeout
        ? "生图超过 90 秒，结果状态未知；为避免重复扣费，请不要立即重试"
        : "未能连接 TokenHub，结果状态未知；请检查网络后再决定是否重试", 504, {
        diagnostic: safeNetworkDiagnostic(error),
      });
    }
    const providerPayloadLength = Number.parseInt(providerResponse.headers.get("content-length") || "0", 10);
    if (providerPayloadLength > maximumProviderPayloadBytes) {
      await markUnknown().catch(() => undefined);
      return errorResponse("provider_payload_too_large", "TokenHub 返回的数据超过本地安全限制", 502);
    }
    const providerPayloadText = await providerResponse.text();
    if (new TextEncoder().encode(providerPayloadText).byteLength > maximumProviderPayloadBytes) {
      await markUnknown().catch(() => undefined);
      return errorResponse("provider_payload_too_large", "TokenHub 返回的数据超过本地安全限制", 502);
    }
    const payload = (() => {
      try {
        return JSON.parse(providerPayloadText) as Record<string, unknown>;
      } catch {
        return {};
      }
    })();
    if (!providerResponse.ok) {
      const [code, message] = providerError(providerResponse.status);
      return errorResponse(code, message, providerResponse.status);
    }
    const data = Array.isArray(payload.data) && payload.data[0] && typeof payload.data[0] === "object"
      ? payload.data[0] as Record<string, unknown>
      : null;
    const imageUrl = validProviderImageUrl(data?.url);
    if (!imageUrl) {
      await markUnknown().catch(() => undefined);
      return errorResponse("invalid_provider_image_url", "TokenHub 已返回结果，但图片地址未通过本地安全校验", 502, {
        providerHost: safeUrlHost(data?.url),
      });
    }

    let imageResponse: Response;
    try {
      imageResponse = await fetch(imageUrl, {
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
        redirect: "manual",
      });
    } catch {
      await markUnknown().catch(() => undefined);
      return errorResponse("provider_image_download_failed", "图片已经生成，但临时文件下载失败；本次状态已记录为未知", 502);
    }
    const declaredLength = Number.parseInt(imageResponse.headers.get("content-length") || "0", 10);
    const contentType = (imageResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
    if (!imageResponse.ok || declaredLength > maximumImageBytes) {
      await markUnknown().catch(() => undefined);
      return errorResponse("invalid_provider_image", "TokenHub 图片响应的类型、大小或状态不符合本地安全要求", 502);
    }
    const imageBytes = new Uint8Array(await imageResponse.arrayBuffer());
    const detectedMime = detectImageMime(imageBytes);
    if (!imageBytes.length || imageBytes.byteLength > maximumImageBytes || !detectedMime) {
      await markUnknown().catch(() => undefined);
      return errorResponse("invalid_provider_image", "生成图片为空、不是 PNG/JPEG 或超过 15MB 本地限制", 502, {
        declaredMime: contentType,
        receivedBytes: imageBytes.byteLength,
        signature: [...imageBytes.slice(0, 12)].map((value) => value.toString(16).padStart(2, "0")).join(""),
      });
    }

    const usageRaw = payload.tokenhub_usage && typeof payload.tokenhub_usage === "object"
      ? payload.tokenhub_usage as Record<string, unknown>
      : {};
    const totalTokens = typeof usageRaw.total_tokens === "number" && Number.isFinite(usageRaw.total_tokens)
      ? Math.max(0, Math.floor(usageRaw.total_tokens))
      : 0;
    const metadata: GeneratedImageMetadata = {
      assetId: `mood-image-${crypto.randomUUID()}`,
      model,
      style,
      selectedCodes: resolveGeneratedImageCodes(selections),
      revisedPrompt: typeof data?.revised_prompt === "string" ? data.revised_prompt.slice(0, 4_000) : undefined,
      providerRequestId: typeof payload.request_id === "string" ? payload.request_id.slice(0, 160) : undefined,
      totalTokens,
      createdAt: new Date().toISOString(),
      mimeType: detectedMime,
    };
    const latest = await readLocalImageGenerationFile();
    latest.usage.successes += 1;
    latest.usage.totalTokens += totalTokens;
    const saved = await writeLocalImageGenerationFile(latest);
    const response: GeneratedImageResponse = {
      ok: true,
      imageBase64: bytesToBase64(imageBytes),
      metadata,
      usage: localImageUsagePublic(saved, dailyLimit),
    };
    return Response.json(response, { headers: { "cache-control": "no-store" } });
  } finally {
    generationInFlight = false;
  }
}
