import {
  atmosphereGatewayIsConfigured,
  readEnvironmentAtmosphereModelGateway,
} from "@/lib/atmosphere-model-gateway";
import {
  createLocalAtmosphereGatewayFile,
  isLocalSettingsRequest,
  localAtmosphereGatewayFilePath,
  readLocalAtmosphereGatewayFile,
  writeLocalAtmosphereGatewayFile,
  type LocalAtmosphereGatewayConfig,
  type LocalAtmosphereGatewayHealth,
} from "@/lib/local-atmosphere-gateway-store";
import {
  gatewayIsConfigured,
  resolveModelGateway,
} from "@/lib/model-gateway";

type RuntimeSource = "local_file" | "environment" | "none";

function publicAgent(entry: LocalAtmosphereGatewayConfig, source: RuntimeSource) {
  const { apiKey, ...gateway } = entry.gateway;
  return {
    role: "atmosphere",
    label: "氛围观察 Agent",
    source,
    enabled: entry.enabled,
    configured: gatewayIsConfigured({
      apiKey: entry.gateway.apiKey || "",
      baseUrl: entry.gateway.baseUrl || "",
      model: entry.gateway.model || "",
    }),
    gateway: { ...gateway, hasApiKey: Boolean(apiKey) },
    health: entry.health,
  };
}

async function publicFile() {
  const [file, path, environment] = await Promise.all([
    readLocalAtmosphereGatewayFile(),
    localAtmosphereGatewayFilePath(),
    readEnvironmentAtmosphereModelGateway(),
  ]);
  if (gatewayIsConfigured({
    apiKey: file.agent.gateway.apiKey || "",
    baseUrl: file.agent.gateway.baseUrl || "",
    model: file.agent.gateway.model || "",
  }) || file.agent.health) {
    return {
      localFile: path,
      updatedAt: file.updatedAt,
      isolation: "independent_read_only_sidecar",
      agent: publicAgent(file.agent, "local_file"),
    };
  }
  if (atmosphereGatewayIsConfigured(environment)) {
    return {
      localFile: path,
      updatedAt: file.updatedAt,
      isolation: "independent_read_only_sidecar",
      agent: publicAgent({
        gateway: {
          provider: environment.provider,
          baseUrl: environment.baseUrl,
          apiKey: environment.apiKey,
          model: environment.model,
        },
        enabled: environment.enabled,
        health: null,
      }, "environment"),
    };
  }
  return {
    localFile: path,
    updatedAt: file.updatedAt,
    isolation: "independent_read_only_sidecar",
    agent: publicAgent(file.agent, "none"),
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
  return `氛围模型服务返回 HTTP ${status}`;
}

function localOnlyResponse() {
  return Response.json({
    code: "local_settings_only",
    error: "氛围 Agent API 配置只允许由本机项目页面修改",
  }, { status: 403 });
}

export async function GET(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  return Response.json(await publicFile(), { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const file = await readLocalAtmosphereGatewayFile();
  const environment = await readEnvironmentAtmosphereModelGateway();
  const incoming = body.modelGateway && typeof body.modelGateway === "object"
    ? body.modelGateway as Record<string, unknown>
    : {};
  const candidate = {
    ...incoming,
    apiKey: typeof incoming.apiKey === "string" && incoming.apiKey.trim()
      ? incoming.apiKey
      : file.agent.gateway.apiKey || environment.apiKey,
  };
  const config = resolveModelGateway({ provider: "custom", apiKey: "", baseUrl: "", model: "" }, candidate);
  if (!gatewayIsConfigured(config)) {
    return Response.json({
      ok: false,
      code: "gateway_not_configured",
      error: "请填写 API Key、Base URL 和模型名称",
    }, { status: 400 });
  }

  let health: LocalAtmosphereGatewayHealth;
  try {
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
    const responseModel = payload && typeof payload === "object" && typeof (payload as Record<string, unknown>).model === "string"
      ? String((payload as Record<string, unknown>).model).slice(0, 256)
      : config.model;
    health = {
      ok: response.ok,
      checkedAt: new Date().toISOString(),
      code: response.ok ? "gateway_connected" : "gateway_request_failed",
      message: response.ok ? "氛围 Agent 模型 API 已通过最小请求验证" : safeProviderError(payload, response.status),
      status: response.status,
      model: responseModel,
      latencyMs: Date.now() - startedAt,
      requestId,
    };
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    health = {
      ok: false,
      checkedAt: new Date().toISOString(),
      code: timeout ? "gateway_timeout" : "gateway_network_error",
      message: timeout ? "请求超过 20 秒仍未返回" : "无法连接到氛围模型 API，请检查 Base URL、网络和本地服务",
      latencyMs: Date.now() - startedAt,
      requestId,
    };
  }

  const latestFile = await readLocalAtmosphereGatewayFile();
  latestFile.agent = {
    gateway: {
      provider: config.provider,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
    },
    enabled: health.ok,
    health,
  };
  try {
    const saved = await writeLocalAtmosphereGatewayFile(latestFile);
    return Response.json({
      ...publicAgent(saved.agent, "local_file"),
      ok: health.ok,
      message: health.message,
      localFile: await localAtmosphereGatewayFilePath(),
    }, {
      status: health.ok ? 200 : 502,
      headers: { "cache-control": "no-store" },
    });
  } catch {
    return Response.json({
      ok: false,
      code: "local_file_write_failed",
      error: "当前运行环境不能写入氛围 Agent 配置文件，请确认使用 npm run dev 在本机启动",
    }, { status: 501 });
  }
}

export async function DELETE(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const file = createLocalAtmosphereGatewayFile();
  try {
    const saved = await writeLocalAtmosphereGatewayFile(file);
    return Response.json(publicAgent(saved.agent, "none"), { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({
      code: "local_file_write_failed",
      error: "当前运行环境不能写入氛围 Agent 配置文件",
    }, { status: 501 });
  }
}
