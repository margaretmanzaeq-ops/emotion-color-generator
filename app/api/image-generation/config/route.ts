import {
  createLocalImageGenerationFile,
  isLocalSettingsRequest,
  localImageDailyLimit,
  localImageGenerationFilePath,
  localImageUsagePublic,
  readLocalImageGenerationFile,
  writeLocalImageGenerationFile,
  type LocalImageGenerationHealth,
} from "@/lib/local-image-generation-store";

type RuntimeBindings = Record<string, string | undefined>;
const endpoint = "https://tokenhub.tencentmaas.com";
const model = "hy-image-v3";

async function getBindings(): Promise<RuntimeBindings> {
  const processBindings = typeof process === "undefined" ? {} : process.env as RuntimeBindings;
  try {
    const runtime = await import("cloudflare:workers");
    return { ...processBindings, ...(runtime.env as unknown as RuntimeBindings) };
  } catch {
    return processBindings;
  }
}

function localOnlyResponse() {
  return Response.json({ code: "local_image_generation_only", error: "混元生图配置只允许由本机项目页面访问" }, { status: 403 });
}

function keyPreview(apiKey: string) {
  return apiKey ? "已配置" : "";
}

function publicState(
  file: Awaited<ReturnType<typeof readLocalImageGenerationFile>>,
  source: "local_file" | "environment" | "none",
  apiKey: string,
  bindings: RuntimeBindings,
) {
  const dailyLimit = localImageDailyLimit(bindings);
  return {
    configured: Boolean(apiKey),
    enabled: source === "environment" ? Boolean(apiKey) : file.config.enabled && Boolean(apiKey),
    provider: "tokenhub",
    endpoint,
    model,
    source,
    hasApiKey: Boolean(apiKey),
    keyPreview: keyPreview(apiKey),
    health: source === "environment" && !file.config.health ? null : file.config.health,
    usage: localImageUsagePublic(file, dailyLimit),
  };
}

async function healthCheck(apiKey: string): Promise<LocalImageGenerationHealth> {
  const startedAt = Date.now();
  try {
    const response = await fetch(`${endpoint}/v1/models`, {
      headers: { authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
    const models = Array.isArray(payload.data)
      ? payload.data.flatMap((item) => item && typeof item === "object" && typeof (item as Record<string, unknown>).id === "string"
        ? [String((item as Record<string, unknown>).id)]
        : [])
      : [];
    const available = models.includes(model);
    const ok = response.ok && available;
    return {
      ok,
      checkedAt: new Date().toISOString(),
      code: !response.ok ? `tokenhub_http_${response.status}` : available ? "tokenhub_image_ready" : "tokenhub_image_model_unavailable",
      message: !response.ok
        ? response.status === 401 ? "TokenHub API Key 无效或已停用" : `TokenHub 返回 HTTP ${response.status}`
        : available ? "TokenHub Key 与 hy-image-v3 访问范围已通过验证；实际生成仍需可用额度或已开启后付费" : "Key 有效，但访问范围中没有 hy-image-v3",
      status: response.status,
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return {
      ok: false,
      checkedAt: new Date().toISOString(),
      code: timeout ? "tokenhub_health_timeout" : "tokenhub_health_network_error",
      message: timeout ? "TokenHub 检测超过 15 秒" : "无法连接 TokenHub，请检查网络",
      latencyMs: Date.now() - startedAt,
    };
  }
}

export async function GET(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const [file, bindings, localFile] = await Promise.all([
    readLocalImageGenerationFile(),
    getBindings(),
    localImageGenerationFilePath(),
  ]);
  const environmentKey = bindings.TOKENHUB_IMAGE_API_KEY?.trim() || "";
  const source = file.config.apiKey ? "local_file" as const : environmentKey ? "environment" as const : "none" as const;
  const apiKey = file.config.apiKey || environmentKey;
  return Response.json({ ...publicState(file, source, apiKey, bindings), localFile }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const maximumConfigBytes = 4_096;
  const contentLength = Number.parseInt(request.headers.get("content-length") || "0", 10);
  if (contentLength > maximumConfigBytes) {
    return Response.json({ code: "request_too_large", error: "TokenHub 配置请求超过本地安全限制" }, { status: 413 });
  }
  const [file, bindings] = await Promise.all([readLocalImageGenerationFile(), getBindings()]);
  const rawText = await request.text();
  if (new TextEncoder().encode(rawText).byteLength > maximumConfigBytes) {
    return Response.json({ code: "request_too_large", error: "TokenHub 配置请求超过本地安全限制" }, { status: 413 });
  }
  const body = (() => {
    try {
      return JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();
  const incomingKey = typeof body.apiKey === "string" ? body.apiKey.trim().slice(0, 512) : "";
  const apiKey = incomingKey || file.config.apiKey || bindings.TOKENHUB_IMAGE_API_KEY?.trim() || "";
  if (!apiKey) return Response.json({ code: "tokenhub_key_required", error: "请填写 TokenHub API Key" }, { status: 400 });
  const health = await healthCheck(apiKey);
  file.config = { apiKey, enabled: health.ok, health };
  try {
    const saved = await writeLocalImageGenerationFile(file);
    return Response.json({
      ...publicState(saved, "local_file", apiKey, bindings),
      ok: health.ok,
      code: health.code,
      message: health.message,
      localFile: await localImageGenerationFilePath(),
      ...(health.ok ? {} : { error: health.message }),
    }, { status: health.ok ? 200 : 502, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ code: "local_file_write_failed", error: "无法写入本机生图配置文件" }, { status: 501 });
  }
}

export async function DELETE(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const [existing, bindings] = await Promise.all([readLocalImageGenerationFile(), getBindings()]);
  const empty = createLocalImageGenerationFile();
  empty.usage = existing.usage;
  try {
    const saved = await writeLocalImageGenerationFile(empty);
    return Response.json({
      ...publicState(saved, "none", "", bindings),
      localFile: await localImageGenerationFilePath(),
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ code: "local_file_write_failed", error: "无法清除本机生图配置文件" }, { status: 501 });
  }
}
