import {
  atmosphereObserverInput,
  atmosphereObserverSystemPrompt,
  atmosphereTools,
  deterministicAtmosphereAbstain,
  lookupMoodLensAtmosphereCodes,
  normalizeMoodLensAtmosphereEvent,
  sanitizeMoodLensAtmospherePacket,
} from "@/lib/atmosphere-observer";
import {
  atmosphereGatewayIsConfigured,
  publicAtmosphereGateway,
  readAtmosphereModelGateway,
} from "@/lib/atmosphere-model-gateway";
import {
  isAtmosphereControlTurn,
  type AtmosphereLookupArguments,
  type RawAtmosphereEvent,
} from "@/lib/atmosphere-observer-core";

type ModelToolCall = {
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
};

type ModelMessage = {
  role?: string;
  content?: string | null;
  tool_calls?: ModelToolCall[];
};

type ModelResponse = {
  choices?: Array<{ message?: ModelMessage }>;
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: { message?: string } | string;
};

type ChatMessage = Record<string, unknown> & {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
};

function toolArguments(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object"
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function providerError(payload: ModelResponse, status: number) {
  if (typeof payload.error === "string" && payload.error.trim()) return payload.error.trim().slice(0, 500);
  if (payload.error && typeof payload.error === "object" && typeof payload.error.message === "string") {
    return payload.error.message.trim().slice(0, 500);
  }
  return `氛围模型返回 HTTP ${status}`;
}

export async function GET() {
  const config = await readAtmosphereModelGateway();
  return Response.json({
    agent: "atmosphere_observer",
    isolation: "independent_read_only_sidecar",
    gateway: publicAtmosphereGateway(config),
    tools: atmosphereTools.map((tool) => tool.function.name),
  }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  let packet = null;
  try {
    const body = await request.json().catch(() => null);
    packet = sanitizeMoodLensAtmospherePacket(
      body && typeof body === "object" && "packet" in body
        ? (body as { packet?: unknown }).packet
        : body,
    );
    if (!packet) {
      return Response.json({
        event: null,
        degraded: true,
        code: "invalid_atmosphere_packet",
        error: "氛围观察请求缺少独立事件边界或当前用户证据",
        diagnostics: { requestId, latencyMs: Date.now() - startedAt },
      }, { status: 400, headers: { "cache-control": "no-store" } });
    }

    if (isAtmosphereControlTurn(packet.currentUserTurn?.content)) {
      return Response.json({
        event: deterministicAtmosphereAbstain(packet, {
          requestId,
          latencyMs: Date.now() - startedAt,
          toolCalls: 0,
          degraded: false,
        }),
        degraded: false,
        code: "control_turn_abstained",
      }, { headers: { "cache-control": "no-store" } });
    }

    const config = await readAtmosphereModelGateway();
    if (!atmosphereGatewayIsConfigured(config)) {
      return Response.json({
        event: null,
        degraded: true,
        code: config.enabled ? "atmosphere_model_not_configured" : "atmosphere_agent_disabled",
        diagnostics: { requestId, latencyMs: Date.now() - startedAt },
      }, { headers: { "cache-control": "no-store" } });
    }

    const timeoutMs = packet.mode === "closure" ? 10_000 : 6_000;
    const deadline = startedAt + timeoutMs;
    const messages: ChatMessage[] = [
      { role: "system", content: atmosphereObserverSystemPrompt() },
      { role: "user", content: atmosphereObserverInput(packet) },
    ];
    const lookupAllowedCodes = new Set<string>();
    let lookupCalls = 0;
    let totalToolCalls = 0;
    let repairAttempts = 0;
    let actualModel = config.model;

    for (let round = 0; round < 3; round += 1) {
      const remainingMs = deadline - Date.now();
      if (remainingMs < 250) break;
      const response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.1,
          max_tokens: packet.mode === "closure" ? 1_200 : 900,
          messages,
          tools: atmosphereTools,
          tool_choice: "auto",
          ...(config.supportsThinkingControl ? { thinking: { type: "disabled" } } : {}),
        }),
        signal: AbortSignal.timeout(remainingMs),
      });
      const payload = await response.json().catch(() => ({})) as ModelResponse;
      if (!response.ok) throw new Error(providerError(payload, response.status));
      actualModel = payload.model || actualModel;
      const modelMessage = payload.choices?.[0]?.message;
      const toolCalls = Array.isArray(modelMessage?.tool_calls) ? modelMessage.tool_calls : [];
      if (!toolCalls.length) {
        messages.push({
          role: "assistant",
          content: typeof modelMessage?.content === "string" ? modelMessage.content.slice(0, 1_000) : "",
        });
        messages.push({
          role: "user",
          content: "不要输出自然语言。现在必须调用 emit_atmosphere_event；证据不足时提交 decision=abstain。",
        });
        continue;
      }

      messages.push({
        role: "assistant",
        content: typeof modelMessage?.content === "string" ? modelMessage.content : null,
        tool_calls: toolCalls,
      });
      totalToolCalls += toolCalls.length;
      const parsedCalls = toolCalls.map((call, index) => ({
        call,
        id: typeof call.id === "string" && call.id ? call.id : `atmosphere-tool-${round + 1}-${index + 1}`,
        name: call.function?.name || "",
        args: toolArguments(call.function?.arguments),
      }));

      for (const item of parsedCalls.filter((entry) => entry.name === "lookup_atmosphere_codebook")) {
        if (!item.args) {
          messages.push({ role: "tool", tool_call_id: item.id, content: JSON.stringify({ ok: false, code: "invalid_json_arguments" }) });
          continue;
        }
        if (lookupCalls >= 2) {
          messages.push({ role: "tool", tool_call_id: item.id, content: JSON.stringify({ ok: false, code: "lookup_budget_exhausted" }) });
          continue;
        }
        lookupCalls += 1;
        const result = lookupMoodLensAtmosphereCodes(packet, item.args as AtmosphereLookupArguments);
        result.candidates.forEach((candidate) => lookupAllowedCodes.add(candidate.code));
        messages.push({ role: "tool", tool_call_id: item.id, content: JSON.stringify(result) });
      }

      const emitCall = parsedCalls.find((entry) => entry.name === "emit_atmosphere_event");
      if (emitCall) {
        if (!emitCall.args) {
          messages.push({ role: "tool", tool_call_id: emitCall.id, content: JSON.stringify({ ok: false, code: "invalid_json_arguments" }) });
          repairAttempts += 1;
          continue;
        }
        const event = normalizeMoodLensAtmosphereEvent(
          packet,
          emitCall.args as RawAtmosphereEvent,
          lookupAllowedCodes,
          {
            requestId,
            model: actualModel,
            latencyMs: Date.now() - startedAt,
            toolCalls: totalToolCalls,
            degraded: false,
          },
        );
        const requestedDecision = emitCall.args.decision;
        const invalidated = requestedDecision !== "abstain" &&
          event.decision === "abstain" &&
          event.diagnostics.validationWarnings.length > 0;
        if (invalidated && repairAttempts < 1 && round < 2) {
          repairAttempts += 1;
          messages.push({
            role: "tool",
            tool_call_id: emitCall.id,
            content: JSON.stringify({
              ok: false,
              code: "atmosphere_event_rejected",
              validationWarnings: event.diagnostics.validationWarnings,
              instruction: "修正一次；无法满足证据和编码边界时提交 decision=abstain。",
            }),
          });
          continue;
        }
        return Response.json({
          event,
          degraded: false,
          code: event.decision === "abstain" ? "atmosphere_abstained" : "atmosphere_observed",
        }, { headers: { "cache-control": "no-store" } });
      }

      for (const item of parsedCalls.filter((entry) =>
        entry.name !== "lookup_atmosphere_codebook" && entry.name !== "emit_atmosphere_event")) {
        messages.push({ role: "tool", tool_call_id: item.id, content: JSON.stringify({ ok: false, code: "tool_not_allowed" }) });
      }
    }

    return Response.json({
      event: deterministicAtmosphereAbstain(packet, {
        requestId,
        model: actualModel,
        latencyMs: Date.now() - startedAt,
        toolCalls: totalToolCalls,
        degraded: true,
        validationWarnings: ["terminal_tool_missing_or_timeout"],
      }),
      degraded: true,
      code: "atmosphere_model_degraded",
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.warn(JSON.stringify({
      event: "atmosphere_observation_failed",
      requestId,
      conversationId: packet?.conversationId,
      turnId: packet?.turnId,
      message: error instanceof Error ? error.message : String(error),
    }));
    return Response.json({
      event: null,
      degraded: true,
      code: error instanceof DOMException && error.name === "TimeoutError"
        ? "atmosphere_model_timeout"
        : "atmosphere_observation_unavailable",
      diagnostics: { requestId, latencyMs: Date.now() - startedAt },
    }, { headers: { "cache-control": "no-store" } });
  }
}
