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
  modelGatewayRequestControls,
  resolveModelGateway,
} from "@/lib/model-gateway";
import { atmosphereTools } from "@/lib/atmosphere-observer";
import { parseAtmosphereToolArguments } from "@/lib/atmosphere-observer-core";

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

type AtmosphereHealthPayload = {
  model?: unknown;
  choices?: Array<{
    message?: {
      content?: unknown;
      tool_calls?: Array<{
        id?: unknown;
        type?: unknown;
        function?: { name?: unknown; arguments?: unknown };
      }>;
    };
  }>;
};

function healthToolCall(payload: AtmosphereHealthPayload, name: string) {
  return payload.choices?.[0]?.message?.tool_calls?.find((call) => call.function?.name === name) ?? null;
}

function healthToolArguments(payload: AtmosphereHealthPayload, name: string) {
  const value = healthToolCall(payload, name)?.function?.arguments;
  return parseAtmosphereToolArguments(value, name);
}

async function atmosphereHealthRequest(
  config: ReturnType<typeof resolveModelGateway>,
  body: Record<string, unknown>,
) {
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.1,
      ...body,
      ...modelGatewayRequestControls(config),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json().catch(() => ({})) as AtmosphereHealthPayload;
  return { response, payload };
}

async function checkAtmosphereToolchain(config: ReturnType<typeof resolveModelGateway>) {
  const system = "这是氛围观察 Agent 的正式工具链检测。必须按要求调用工具，不输出自然语言。";
  const user = "当前用户原话：我想到明天的谈话就有点担心。先查询第 3 层中与‘有点担心’对应的编码。";
  const lookup = await atmosphereHealthRequest(config, {
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    tools: atmosphereTools,
    tool_choice: { type: "function", function: { name: "lookup_atmosphere_codebook" } },
    max_tokens: 600,
  });
  if (!lookup.response.ok) return { ok: false, response: lookup.response, payload: lookup.payload, code: "atmosphere_lookup_request_failed" };
  const lookupCall = healthToolCall(lookup.payload, "lookup_atmosphere_codebook");
  const lookupArgs = healthToolArguments(lookup.payload, "lookup_atmosphere_codebook");
  const lookupOk = Array.isArray(lookupArgs?.evidenceQuotes) && lookupArgs.evidenceQuotes.length > 0 &&
    Array.isArray(lookupArgs.layers) && lookupArgs.layers.includes("3") && typeof lookupArgs.limit === "number";
  if (!lookupCall || !lookupOk) {
    return { ok: false, response: lookup.response, payload: lookup.payload, code: "atmosphere_lookup_protocol_invalid" };
  }
  const lookupCallId = typeof lookupCall.id === "string" && lookupCall.id ? lookupCall.id : "atmosphere-health-lookup";
  const emit = await atmosphereHealthRequest(config, {
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
      { role: "assistant", content: null, tool_calls: [{ ...lookupCall, id: lookupCallId, type: "function" }] },
      {
        role: "tool",
        tool_call_id: lookupCallId,
        content: JSON.stringify({
          ok: true,
          code: "atmosphere_candidates_found",
          candidates: [{
            code: "3.05.02",
            label: "担心",
            layer: "3",
            evidenceQuote: "有点担心",
            coreMeaning: "对可能发生的不利结果保持担心",
            definition: "面向未来结果的担心",
            boundary: "不等同于已经发生的危险",
            metaphor: "前方尚未落定的阴影",
          }],
        }),
      },
      { role: "user", content: "现在必须调用 emit_atmosphere_event，提交一条有证据的 change 事件。" },
    ],
    tools: atmosphereTools,
    tool_choice: { type: "function", function: { name: "emit_atmosphere_event" } },
    max_tokens: 1_000,
  });
  if (!emit.response.ok) return { ok: false, response: emit.response, payload: emit.payload, code: "atmosphere_emit_request_failed" };
  const emitArgs = healthToolArguments(emit.payload, "emit_atmosphere_event");
  const signals = Array.isArray(emitArgs?.signals) ? emitArgs.signals : [];
  const signal = signals.find((item) => item && typeof item === "object") as Record<string, unknown> | undefined;
  const emitOk = emitArgs?.decision === "change" && signal?.code === "3.05.02" &&
    Array.isArray(signal.evidence) && signal.evidence.length > 0 &&
    emitArgs.semanticField !== null && typeof emitArgs.semanticField === "object" &&
    Array.isArray(emitArgs.withdrawSignalIds) && Array.isArray(emitArgs.closureNodes);
  return {
    ok: emitOk,
    response: emit.response,
    payload: emit.payload,
    code: emitOk ? "atmosphere_toolchain_passed" : "atmosphere_emit_protocol_invalid",
  };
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
    const result = await checkAtmosphereToolchain(config);
    const responseModel = typeof result.payload.model === "string"
      ? result.payload.model.slice(0, 256)
      : config.model;
    health = {
      ok: result.ok,
      checkedAt: new Date().toISOString(),
      code: result.code,
      message: result.ok
        ? "氛围 Agent 已通过编码查询与正式环境事件两级工具链检测"
        : result.response.ok
          ? result.code === "atmosphere_lookup_protocol_invalid"
            ? "模型没有提交合法的氛围编码查询参数"
            : "模型没有提交完整有效的氛围事件"
          : safeProviderError(result.payload, result.response.status),
      status: result.response.status,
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
      code: health.code,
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
