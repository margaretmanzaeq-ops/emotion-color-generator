import {
  gatewayIsConfigured,
  resolveModelGateway,
  type ModelGatewayConfig,
} from "@/lib/model-gateway";

type RuntimeBindings = Record<string, string | undefined>;

async function getBindings(): Promise<RuntimeBindings> {
  const processBindings = typeof process === "undefined"
    ? {}
    : process.env as RuntimeBindings;
  try {
    const runtime = await import("cloudflare:workers");
    return { ...processBindings, ...(runtime.env as unknown as RuntimeBindings) };
  } catch {
    return processBindings;
  }
}

async function getDefaultGateway() {
  const bindings = await getBindings();
  const genericGateway = Boolean(
    bindings.MODEL_API_KEY?.trim() || bindings.MODEL_BASE_URL?.trim() || bindings.MODEL_NAME?.trim(),
  );
  return {
    ...resolveModelGateway({
      provider: genericGateway ? bindings.MODEL_PROVIDER?.trim() || "custom" : "deepseek",
      apiKey: genericGateway
        ? bindings.MODEL_API_KEY?.trim() || ""
        : bindings.CONSULTANT_API_KEY?.trim() || bindings.DEEPSEEK_API_KEY?.trim() || "",
      baseUrl: genericGateway
        ? bindings.MODEL_BASE_URL?.trim() || ""
        : bindings.CONSULTANT_BASE_URL?.trim() || bindings.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com",
      model: genericGateway
        ? bindings.MODEL_NAME?.trim() || ""
        : bindings.CONSULTANT_MODEL?.trim() || bindings.DEEPSEEK_MODEL?.trim() || "deepseek-v4-flash",
    }, null),
    source: genericGateway ? "server_default" : bindings.CONSULTANT_API_KEY?.trim() || bindings.DEEPSEEK_API_KEY?.trim()
      ? "server_role_default"
      : "not_configured",
  };
}

function publicConfig(config: ModelGatewayConfig, source: string) {
  return {
    configured: gatewayIsConfigured(config),
    provider: config.provider,
    baseUrl: config.baseUrl,
    model: config.model,
    source,
  };
}

function safeProviderError(payload: unknown, status: number) {
  if (payload && typeof payload === "object") {
    const error = (payload as Record<string, unknown>).error;
    if (typeof error === "string" && error.trim()) return error.trim().slice(0, 500);
    if (error && typeof error === "object" && typeof (error as Record<string, unknown>).message === "string") {
      return String((error as Record<string, unknown>).message).trim().slice(0, 500);
    }
    if (typeof (payload as Record<string, unknown>).message === "string") {
      return String((payload as Record<string, unknown>).message).trim().slice(0, 500);
    }
  }
  return `模型服务返回 HTTP ${status}`;
}

export async function GET() {
  const fallback = await getDefaultGateway();
  return Response.json(publicConfig(fallback, fallback.source), {
    headers: { "cache-control": "no-store" },
  });
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  try {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const fallback = await getDefaultGateway();
    const config = resolveModelGateway(fallback, body.modelGateway ?? body);
    if (!gatewayIsConfigured(config)) {
      return Response.json({
        ok: false,
        code: "gateway_not_configured",
        error: "请填写 API Key、Base URL 和模型名称",
        diagnostics: { requestId, phase: "validation", latencyMs: Date.now() - startedAt },
      }, { status: 400 });
    }

    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: "user", content: "Reply with OK only." }],
        temperature: 0,
        max_tokens: 1,
        ...(config.supportsThinkingControl ? { thinking: { type: "disabled" } } : {}),
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const payload = await response.json().catch(() => ({}));
    const latencyMs = Date.now() - startedAt;
    if (!response.ok) {
      return Response.json({
        ok: false,
        code: "gateway_request_failed",
        error: safeProviderError(payload, response.status),
        status: response.status,
        provider: config.provider,
        model: config.model,
        diagnostics: { requestId, phase: "provider_response", latencyMs },
      }, { status: 502 });
    }
    const responseModel = payload && typeof payload === "object" && typeof (payload as Record<string, unknown>).model === "string"
      ? String((payload as Record<string, unknown>).model).slice(0, 256)
      : config.model;
    return Response.json({
      ok: true,
      code: "gateway_connected",
      message: "模型 API 已通过最小请求验证",
      provider: config.provider,
      model: responseModel,
      status: response.status,
      diagnostics: { requestId, phase: "connected", latencyMs },
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return Response.json({
      ok: false,
      code: timeout ? "gateway_timeout" : "gateway_network_error",
      error: timeout ? "请求超过 20 秒仍未返回" : "无法连接到模型 API，请检查 Base URL、网络和本地服务",
      diagnostics: {
        requestId,
        phase: timeout ? "timeout" : "network",
        latencyMs: Date.now() - startedAt,
      },
    }, { status: 502 });
  }
}
