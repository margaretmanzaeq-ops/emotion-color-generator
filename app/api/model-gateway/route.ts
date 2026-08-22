import {
  MODEL_AGENT_ROLES,
  gatewayIsConfigured,
  isDotsModelGateway,
  modelGatewayHeaders,
  modelGatewayRequestControls,
  resolveModelGateway,
  type ModelAgentRole,
} from "@/lib/model-gateway";
import {
  isLocalSettingsRequest,
  isModelAgentRole,
  localGatewayFilePath,
  readLocalGatewayFile,
  writeLocalGatewayFile,
  type LocalGatewayHealth,
  type LocalGatewayHealthCheck,
} from "@/lib/local-model-gateway-store";
import {
  normalizeSingleDecisionArray,
  parseProviderTaggedToolArguments,
} from "@/lib/model-tool-arguments";
import { dotsTheoryToolDefinition } from "@/lib/dots-tool-adapter";

type GatewayFile = Awaited<ReturnType<typeof readLocalGatewayFile>>;
type RuntimeBindings = Record<string, string | undefined>;

async function getBindings(): Promise<RuntimeBindings> {
  const processBindings = typeof process === "undefined" ? {} : process.env as RuntimeBindings;
  try {
    const runtime = await import("cloudflare:workers");
    return { ...processBindings, ...(runtime.env as unknown as RuntimeBindings) };
  } catch {
    return processBindings;
  }
}

function environmentGateway(role: ModelAgentRole, bindings: RuntimeBindings) {
  const generic = Boolean(bindings.MODEL_API_KEY?.trim() || bindings.MODEL_BASE_URL?.trim() || bindings.MODEL_NAME?.trim());
  const consultant = role === "consultant";
  const consultantBaseUrl = bindings.CONSULTANT_BASE_URL?.trim() || "";
  const hasRoleGateway = consultant && Boolean(
    bindings.CONSULTANT_API_KEY?.trim() || bindings.CONSULTANT_BASE_URL?.trim() || bindings.CONSULTANT_MODEL?.trim(),
  );
  const provider = consultant
    ? hasRoleGateway ? /tokenhub\.tencentmaas\.com/i.test(consultantBaseUrl) ? "tokenhub" : "custom" : generic ? bindings.MODEL_PROVIDER?.trim() || "custom" : "deepseek"
    : generic ? bindings.MODEL_PROVIDER?.trim() || "custom" : "supervisor";
  const apiKey = consultant
    ? hasRoleGateway ? bindings.CONSULTANT_API_KEY?.trim() || "" : (generic ? bindings.MODEL_API_KEY?.trim() : "") || bindings.DEEPSEEK_API_KEY?.trim() || ""
    : bindings.SUPERVISOR_API_KEY?.trim() || (generic ? bindings.MODEL_API_KEY?.trim() : "") || bindings.DEEPSEEK_API_KEY?.trim() || "";
  const baseUrl = (
    consultant && hasRoleGateway ? bindings.CONSULTANT_BASE_URL?.trim() :
      generic ? bindings.MODEL_BASE_URL?.trim() :
        consultant ? bindings.DEEPSEEK_BASE_URL?.trim() :
          bindings.SUPERVISOR_BASE_URL?.trim() || bindings.DEEPSEEK_BASE_URL?.trim()
  ) || "https://api.deepseek.com";
  const model = (
    consultant && hasRoleGateway ? bindings.CONSULTANT_MODEL?.trim() :
      generic ? bindings.MODEL_NAME?.trim() :
        consultant ? bindings.DEEPSEEK_MODEL?.trim() :
          bindings.SUPERVISOR_MODEL?.trim() || bindings.DEEPSEEK_MODEL?.trim()
  ) || "deepseek-v4-flash";
  const resolved = resolveModelGateway({ provider, apiKey, baseUrl: baseUrl.replace(/\/$/, ""), model }, null);
  return { provider: resolved.provider, baseUrl: resolved.baseUrl, apiKey: resolved.apiKey, model: resolved.model };
}

function publicAgent(role: ModelAgentRole, entry: GatewayFile["agents"][ModelAgentRole], source: "local_file" | "environment" | "none") {
  const { apiKey, ...gateway } = entry.gateway;
  return { role, label: MODEL_AGENT_ROLES.find((agent) => agent.id === role)?.label, source, enabled: entry.enabled, configured: gatewayIsConfigured(entry.gateway), gateway: { ...gateway, hasApiKey: Boolean(apiKey) }, health: entry.health };
}
function publicFile(file: GatewayFile, path: string, bindings: RuntimeBindings) {
  const agents = Object.fromEntries(MODEL_AGENT_ROLES.map((agent) => {
    const local = file.agents[agent.id];
    if (gatewayIsConfigured(local.gateway) || local.health) return [agent.id, publicAgent(agent.id, local, "local_file")];
    const environment = environmentGateway(agent.id, bindings);
    if (gatewayIsConfigured(environment)) return [agent.id, publicAgent(agent.id, { gateway: environment, enabled: false, health: null }, "environment")];
    return [agent.id, publicAgent(agent.id, local, "none")];
  })) as GatewayFile["agents"];
  return { localFile: path, updatedAt: file.updatedAt, agents };
}
function safeProviderError(payload: unknown, status: number) {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const error = record.error;
    if (typeof error === "string" && error.trim()) return error.trim().slice(0, 500);
    if (error && typeof error === "object" && typeof (error as Record<string, unknown>).message === "string") return String((error as Record<string, unknown>).message).trim().slice(0, 500);
    if (typeof record.message === "string" && record.message.trim()) return record.message.trim().slice(0, 500);
    const errorType = typeof record.error_type === "string" ? record.error_type.trim() : "";
    const detail = typeof record.detail === "string" ? record.detail.trim() : "";
    const traceId = typeof record.traceId === "string" ? record.traceId.trim() : "";
    if (errorType || detail) {
      return `${errorType ? `[${errorType}] ` : ""}${detail || `模型服务返回 HTTP ${status}`}${traceId ? `（traceId: ${traceId}）` : ""}`.slice(0, 500);
    }
  }
  return `模型服务返回 HTTP ${status}`;
}
function localOnlyResponse() { return Response.json({ code: "local_settings_only", error: "API 配置文件只允许由本机项目页面修改" }, { status: 403 }); }

type HealthGateway = ReturnType<typeof resolveModelGateway>;
type HealthPayload = Record<string, unknown> & {
  model?: unknown;
  choices?: Array<{
    message?: {
      content?: unknown;
      tool_calls?: Array<{ function?: { name?: unknown; arguments?: unknown } }>;
      function_call?: { name?: unknown; arguments?: unknown };
    };
  }>;
};

function parseObject(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value !== "string" || !value.trim()) return null;
  const text = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const candidates = [text];
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // Try the next provider-compatible JSON representation.
    }
  }
  return null;
}

function dsmlArguments(content: string, expectedName: string) {
  const invoke = [...content.matchAll(/invoke\s+name\s*=\s*"([^\"]+)"[^>]*>([\s\S]*?)(?=<[^>]*\/?invoke\s*>|$)/g)]
    .find((match) => match[1]?.trim() === expectedName);
  if (!invoke) return null;
  const parameters: Record<string, unknown> = {};
  for (const parameter of invoke[2].matchAll(/parameter\s+name\s*=\s*"([^\"]+)"[^>]*>([\s\S]*?)(?=<[^>]*parameter\s+name\s*=|<[^>]*\/?invoke\s*>|$)/g)) {
    const name = parameter[1]?.trim();
    if (!name) continue;
    parameters[name] = parseObject(parameter[2]) ?? (() => {
      try { return JSON.parse(parameter[2].trim()) as unknown; } catch { return parameter[2].trim(); }
    })();
  }
  return parameters;
}

function compatibleToolArguments(payload: HealthPayload, expectedName: string) {
  const message = payload.choices?.[0]?.message;
  const standard = message?.tool_calls?.find((call) => call.function?.name === expectedName)?.function?.arguments;
  const standardArgs = parseObject(standard) ?? parseProviderTaggedToolArguments(standard);
  if (standardArgs) return standardArgs;
  if (message?.function_call?.name === expectedName) {
    const legacyArgs = parseObject(message.function_call.arguments) ??
      parseProviderTaggedToolArguments(message.function_call.arguments);
    if (legacyArgs) return legacyArgs;
  }
  if (typeof message?.content !== "string") return null;
  const embedded = dsmlArguments(message.content, expectedName);
  if (embedded) return embedded;
  const contentArgs = parseObject(message.content) ?? parseProviderTaggedToolArguments(message.content);
  if (!contentArgs) return null;
  const namedArguments = contentArgs.name === expectedName
    ? parseObject(contentArgs.arguments) ?? parseObject((contentArgs.function as Record<string, unknown> | undefined)?.arguments)
    : null;
  return namedArguments ?? contentArgs;
}

function normalizeHealthToolArguments(
  expectedName: string,
  args: Record<string, unknown> | null,
) {
  return expectedName === "select_theory_codes"
    ? normalizeSingleDecisionArray(args)
    : args;
}

function healthRequestBody(config: HealthGateway, body: Record<string, unknown>) {
  return JSON.stringify({
    model: config.model,
    temperature: 0,
    ...body,
    ...modelGatewayRequestControls(config),
  });
}

async function runHealthRequest(config: HealthGateway, body: Record<string, unknown>) {
  const startedAt = Date.now();
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: modelGatewayHeaders(config),
    body: healthRequestBody(config, body),
    signal: AbortSignal.timeout(25_000),
  });
  const payload = await response.json().catch(() => ({})) as HealthPayload;
  return { response, payload, latencyMs: Date.now() - startedAt };
}

async function runTextHealthRequest(config: HealthGateway, body: Record<string, unknown>) {
  let result = await runHealthRequest(config, body);
  let latencyMs = result.latencyMs;
  const content = result.payload.choices?.[0]?.message?.content;
  if (result.response.ok && !(typeof content === "string" && content.trim())) {
    result = await runHealthRequest(config, body);
    latencyMs += result.latencyMs;
    return { ...result, latencyMs, retried: true };
  }
  return { ...result, latencyMs, retried: false };
}

async function runToolHealthRequest(
  config: HealthGateway,
  body: Record<string, unknown>,
  expectedName: string,
  validate: (args: Record<string, unknown> | null) => boolean,
) {
  const requestBody = isDotsModelGateway(config) && Array.isArray(body.tools)
    ? { ...body, tools: body.tools.map(dotsTheoryToolDefinition) }
    : body;
  let result = await runHealthRequest(config, requestBody);
  let latencyMs = result.latencyMs;
  let args = normalizeHealthToolArguments(
    expectedName,
    compatibleToolArguments(result.payload, expectedName),
  );
  if (result.response.ok && !validate(args)) {
    result = await runHealthRequest(config, requestBody);
    latencyMs += result.latencyMs;
    args = normalizeHealthToolArguments(
      expectedName,
      compatibleToolArguments(result.payload, expectedName),
    );
    return { ...result, args, latencyMs, retried: true };
  }
  return { ...result, args, latencyMs, retried: false };
}

function skippedCheck(
  id: LocalGatewayHealthCheck["id"],
  label: string,
  code: string,
  message: string,
): LocalGatewayHealthCheck {
  return { id, label, ok: false, code, message };
}

async function checkConsultantGateway(
  config: HealthGateway,
  requestId: string,
  startedAt: number,
): Promise<LocalGatewayHealth> {
  const checks: LocalGatewayHealthCheck[] = [];
  let responseModel = config.model;
  try {
    const chat = await runTextHealthRequest(config, {
      messages: [{ role: "user", content: "请只回复 MOODLENS_OK。" }],
      max_tokens: 128,
    });
    responseModel = typeof chat.payload.model === "string" ? chat.payload.model.slice(0, 256) : responseModel;
    checks.push({
      id: "connection",
      label: "API 连接",
      ok: true,
      code: "consultant_connection_reached",
      message: `已连接模型服务（HTTP ${chat.response.status}）`,
      status: chat.response.status,
      latencyMs: chat.latencyMs,
    });
    const content = chat.payload.choices?.[0]?.message?.content;
    const chatOk = chat.response.ok && typeof content === "string" && Boolean(content.trim());
    checks.push({
      id: "chat",
      label: "普通对话",
      ok: chatOk,
      code: chatOk ? "consultant_chat_passed" : chat.response.ok ? "consultant_chat_output_invalid" : "consultant_chat_request_failed",
      message: chatOk
        ? `模型能够返回普通咨询文本${chat.retried ? "（首次为空，重试后通过）" : ""}`
        : chat.response.ok ? `模型请求成功，但${chat.retried ? "连续两次" : ""}没有返回可用文本` : safeProviderError(chat.payload, chat.response.status),
      status: chat.response.status,
      latencyMs: chat.latencyMs,
    });
    if (!chat.response.ok) {
      checks.push(skippedCheck("tool_protocol", "工具协议", "consultant_tool_check_skipped", "普通对话请求未通过，未继续检测工具调用"));
      checks.push(skippedCheck("canvas_protocol", "画布协议", "consultant_canvas_check_skipped", "普通对话请求未通过，未继续检测画布结构"));
    } else {
      const protocolTool = {
        type: "function",
        function: {
          name: "moodlens_protocol_probe",
          description: "提交咨询师工具协议检测结果",
          parameters: {
            type: "object",
            properties: { ack: { type: "string", enum: ["moodlens"] } },
            required: ["ack"],
          },
        },
      };
      try {
        const tool = await runToolHealthRequest(config, {
          messages: [
            { role: "system", content: "必须调用 moodlens_protocol_probe，不要输出自然语言。" },
            { role: "user", content: "提交 ack=moodlens。" },
          ],
          tools: [protocolTool],
          tool_choice: { type: "function", function: { name: "moodlens_protocol_probe" } },
          max_tokens: 160,
        }, "moodlens_protocol_probe", (args) => args?.ack === "moodlens");
        const args = tool.args;
        const ok = tool.response.ok && args?.ack === "moodlens";
        checks.push({
          id: "tool_protocol",
          label: "工具协议",
          ok,
          code: ok ? "consultant_tool_protocol_passed" : tool.response.ok ? "consultant_tool_protocol_invalid" : "consultant_tool_request_failed",
          message: ok
            ? `模型能够执行强制工具调用并返回合法参数${tool.retried ? "（首次无效，重试后通过）" : ""}`
            : tool.response.ok ? `模型${tool.retried ? "连续两次" : ""}没有形成合法工具参数` : safeProviderError(tool.payload, tool.response.status),
          status: tool.response.status,
          latencyMs: tool.latencyMs,
        });
      } catch (error) {
        const timeout = error instanceof Error && error.name === "TimeoutError";
        checks.push(skippedCheck(
          "tool_protocol",
          "工具协议",
          timeout ? "consultant_tool_timeout" : "consultant_tool_network_error",
          timeout ? "工具协议检测超过 25 秒" : "工具协议检测无法连接模型服务",
        ));
      }

      const canvasTool = {
        type: "function",
        function: {
          name: "select_theory_codes",
          description: "对每个 remainingClueId 提交且只提交一个正式决定；可选择、放弃或移除，不能返回空 decisions。",
          parameters: {
            type: "object",
            properties: {
              decisions: {
                type: "array",
                minItems: 1,
                maxItems: 24,
                items: {
                  type: "object",
                  properties: {
                    clueId: { type: "string" },
                    decision: { type: "string", enum: ["select", "abstain", "remove"] },
                    code: { type: "string" },
                    confidence: { type: "string", enum: ["high", "medium"] },
                    relation: { type: "string", enum: ["enacted", "opposed", "considered", "inhibited"] },
                    relationEvidence: { type: "string" },
                    rationale: { type: "string" },
                  },
                  required: ["clueId", "decision", "code", "confidence", "rationale"],
                },
              },
              note: { type: "string" },
            },
            required: ["decisions"],
          },
        },
      };
      const closureTool = {
        type: "function",
        function: {
          name: "request_emotion_canvas",
          description: "当当前事件已经适合交给用户决定是否整理时主动调用；只提交就绪状态，不直接结束对话。",
          parameters: {
            type: "object",
            properties: {
              readinessCode: { type: "string", enum: ["core_clear", "natural_pause", "user_requested"] },
              confirmedUnderstanding: { type: "array", maxItems: 4, items: { type: "string" } },
              remainingUnknowns: { type: "array", maxItems: 4, items: { type: "string" } },
            },
            required: ["readinessCode", "confirmedUnderstanding", "remainingUnknowns"],
          },
        },
      };
      let checkingClosure = false;
      try {
        const canvas = await runToolHealthRequest(config, {
          messages: [
            { role: "system", content: "这是画布协议检测。必须调用 select_theory_codes，并为唯一 clueId 选择唯一候选。" },
            { role: "user", content: JSON.stringify({ remainingClueIds: ["health-clue-1"], clues: [{ clueId: "health-clue-1", evidence: "我有点焦虑", candidates: [{ code: "3.05.00", label: "恐惧/焦虑家族" }] }] }) },
          ],
          tools: [canvasTool],
          tool_choice: { type: "function", function: { name: "select_theory_codes" } },
          // Keep the capability probe aligned with the production consultant.
          // HY3 flattens a one-item decisions array at temperature 0 even though
          // it returns the correct nested tool arguments at the runtime value.
          temperature: 0.65,
          max_tokens: 320,
        }, "select_theory_codes", (args) => {
          const decisions = Array.isArray(args?.decisions) ? args.decisions : [];
          const decision = decisions.find((item) => Boolean(item && typeof item === "object")) as Record<string, unknown> | undefined;
          return decision?.clueId === "health-clue-1" && decision.decision === "select" &&
            decision.code === "3.05.00" && typeof decision.rationale === "string" && Boolean(decision.rationale.trim());
        });
        const args = canvas.args;
        const decisions = Array.isArray(args?.decisions) ? args.decisions : [];
        const decision = decisions.find((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
        const canvasOk = canvas.response.ok && decision?.clueId === "health-clue-1" &&
          decision.decision === "select" && decision.code === "3.05.00" &&
          typeof decision.rationale === "string" && Boolean(decision.rationale.trim());
        checkingClosure = canvasOk;
        const closure = canvasOk ? await runToolHealthRequest(config, {
          messages: [
            { role: "system", content: "你是自主咨询师。判断当前对话是否已经适合交给用户选择整理；如果适合，请主动调用 request_emotion_canvas，不要直接结束对话。" },
            { role: "user", content: "用户：我已经把焦虑的来源和感受说清楚了，现在想先停在这里。咨询师应当决定是否提供整理、继续或结束的选择。" },
          ],
          tools: [closureTool],
          tool_choice: "auto",
          temperature: 0.65,
          max_tokens: 320,
        }, "request_emotion_canvas", (closureArgs) => (
          (closureArgs?.readinessCode === "core_clear" || closureArgs?.readinessCode === "natural_pause" || closureArgs?.readinessCode === "user_requested") &&
          Array.isArray(closureArgs.confirmedUnderstanding) && Array.isArray(closureArgs.remainingUnknowns)
        )) : null;
        const closureArgs = closure?.args;
        const closureOk = Boolean(closure?.response.ok &&
          (closureArgs?.readinessCode === "core_clear" || closureArgs?.readinessCode === "natural_pause" || closureArgs?.readinessCode === "user_requested") &&
          Array.isArray(closureArgs.confirmedUnderstanding) && Array.isArray(closureArgs.remainingUnknowns));
        const ok = canvasOk && closureOk;
        checks.push({
          id: "canvas_protocol",
          label: "画布与收束协议",
          ok,
          code: ok
            ? "consultant_canvas_protocol_passed"
            : !canvasOk
              ? canvas.response.ok ? "consultant_canvas_protocol_invalid" : "consultant_canvas_request_failed"
              : closure?.response.ok ? "consultant_closure_protocol_invalid" : "consultant_closure_request_failed",
          message: ok
            ? `模型能够提交正式画布决定，并主动请求页面提供整理、继续和结束选项${canvas.retried || closure?.retried ? "（有限重试后通过）" : ""}`
            : !canvasOk
              ? canvas.response.ok ? `模型可以调用接口，但${canvas.retried ? "连续两次" : ""}没有提交完整有效的画布决定` : safeProviderError(canvas.payload, canvas.response.status)
              : closure?.response.ok ? `模型${closure.retried ? "连续两次" : ""}没有主动提交收束选项请求` : safeProviderError(closure?.payload, closure?.response.status || 0),
          status: closure?.response.status ?? canvas.response.status,
          latencyMs: canvas.latencyMs + (closure?.latencyMs ?? 0),
        });
      } catch (error) {
        const timeout = error instanceof Error && error.name === "TimeoutError";
        checks.push(skippedCheck(
          "canvas_protocol",
          "画布与收束协议",
          checkingClosure
            ? timeout ? "consultant_closure_timeout" : "consultant_closure_network_error"
            : timeout ? "consultant_canvas_timeout" : "consultant_canvas_network_error",
          checkingClosure
            ? timeout ? "主动收束检测超过 25 秒" : "主动收束检测无法连接模型服务"
            : timeout ? "画布协议检测超过 25 秒" : "画布协议检测无法连接模型服务",
        ));
      }
    }
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    checks.push({
      id: "connection",
      label: "API 连接",
      ok: false,
      code: timeout ? "consultant_connection_timeout" : "consultant_connection_network_error",
      message: timeout ? "连接检测超过 25 秒" : "无法连接到咨询师模型 API",
      latencyMs: Date.now() - startedAt,
    });
    checks.push(skippedCheck("chat", "普通对话", "consultant_chat_check_skipped", "API 连接未通过"));
    checks.push(skippedCheck("tool_protocol", "工具协议", "consultant_tool_check_skipped", "API 连接未通过"));
    checks.push(skippedCheck("canvas_protocol", "画布协议", "consultant_canvas_check_skipped", "API 连接未通过"));
  }
  const failure = checks.find((check) => !check.ok);
  return {
    ok: !failure && checks.length === 4,
    checkedAt: new Date().toISOString(),
    code: failure?.code || "consultant_four_level_check_passed",
    message: failure
      ? `${failure.label}未通过：${failure.message}`
      : "咨询师 API 已通过连接、普通对话、工具协议、正式画布与主动收束四级检测",
    status: failure?.status,
    model: responseModel,
    latencyMs: Date.now() - startedAt,
    requestId,
    checks,
  };
}

export async function GET(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const [file, path, bindings] = await Promise.all([readLocalGatewayFile(), localGatewayFilePath(), getBindings()]);
  return Response.json(publicFile(file, path, bindings), { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  if (!isModelAgentRole(body.role)) return Response.json({ code: "invalid_agent_role", error: "必须指定 consultant、worksheet 或 supervision" }, { status: 400 });
  const role = body.role;
  const file = await readLocalGatewayFile();
  const bindings = await getBindings();
  const environment = environmentGateway(role, bindings);
  const incoming = body.modelGateway && typeof body.modelGateway === "object" ? body.modelGateway as Record<string, unknown> : {};
  const candidate = { ...incoming, apiKey: typeof incoming.apiKey === "string" && incoming.apiKey.trim() ? incoming.apiKey : file.agents[role].gateway.apiKey || environment.apiKey };
  const config = resolveModelGateway({ provider: "custom", apiKey: "", baseUrl: "", model: "" }, candidate);
  if (!gatewayIsConfigured(config)) return Response.json({ ok: false, code: "gateway_not_configured", error: "请填写 API Key、Base URL 和模型名称" }, { status: 400 });

  let health: LocalGatewayHealth;
  if (role === "consultant") {
    health = await checkConsultantGateway(config, requestId, startedAt);
  } else {
    try {
      const response = await fetch(`${config.baseUrl}/chat/completions`, { method: "POST", headers: modelGatewayHeaders(config), body: JSON.stringify({ model: config.model, messages: [{ role: "user", content: "Reply with OK only." }], temperature: 0, max_tokens: 1, ...(config.supportsThinkingControl ? { thinking: { type: "disabled" } } : {}) }), signal: AbortSignal.timeout(20_000) });
      const payload = await response.json().catch(() => ({}));
      const responseModel = payload && typeof payload === "object" && typeof (payload as Record<string, unknown>).model === "string" ? String((payload as Record<string, unknown>).model).slice(0, 256) : config.model;
      health = { ok: response.ok, checkedAt: new Date().toISOString(), code: response.ok ? "gateway_connected" : "gateway_request_failed", message: response.ok ? "模型 API 已通过最小请求验证" : safeProviderError(payload, response.status), status: response.status, model: responseModel, latencyMs: Date.now() - startedAt, requestId };
    } catch (error) {
      const timeout = error instanceof Error && error.name === "TimeoutError";
      health = { ok: false, checkedAt: new Date().toISOString(), code: timeout ? "gateway_timeout" : "gateway_network_error", message: timeout ? "请求超过 20 秒仍未返回" : "无法连接到模型 API，请检查 Base URL、网络和本地服务", latencyMs: Date.now() - startedAt, requestId };
    }
  }
  const latestFile = await readLocalGatewayFile();
  latestFile.agents[role] = { gateway: { provider: config.provider, baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model }, enabled: health.ok, health };
  try {
    const saved = await writeLocalGatewayFile(latestFile);
    return Response.json({
      ...publicAgent(role, saved.agents[role], "local_file"),
      ok: health.ok,
      code: health.code,
      message: health.message,
      ...(health.ok ? {} : { error: health.message }),
      localFile: await localGatewayFilePath(),
    }, { status: health.ok ? 200 : 502, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, code: "local_file_write_failed", error: "当前运行环境不能写入项目配置文件，请确认使用 npm run dev 在本机启动" }, { status: 501 });
  }
}

export async function DELETE(request: Request) {
  if (!isLocalSettingsRequest(request)) return localOnlyResponse();
  const role = new URL(request.url).searchParams.get("role");
  if (!isModelAgentRole(role)) return Response.json({ code: "invalid_agent_role", error: "缺少有效 Agent" }, { status: 400 });
  const file = await readLocalGatewayFile();
  file.agents[role] = { gateway: { provider: "custom", baseUrl: "", apiKey: "", model: "" }, enabled: false, health: null };
  try {
    const saved = await writeLocalGatewayFile(file);
    return Response.json(publicAgent(role, saved.agents[role], "none"));
  } catch {
    return Response.json({ code: "local_file_write_failed", error: "当前运行环境不能写入项目配置文件" }, { status: 501 });
  }
}
