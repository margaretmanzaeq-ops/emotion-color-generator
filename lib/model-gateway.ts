export type ModelGatewayInput = {
  provider?: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
};

export type ModelAgentRole = "consultant" | "worksheet" | "supervision";

export type ModelGatewayProfiles = Record<ModelAgentRole, ModelGatewayInput & { apiKey: string }>;

export const MODEL_AGENT_ROLES: Array<{ id: ModelAgentRole; label: string; description: string }> = [
  { id: "consultant", label: "咨询师 Agent", description: "面向用户的主要对话、六层编码和总结" },
  { id: "worksheet", label: "调查工作表 Agent", description: "后台证据整理和候选编码，不直接回复用户" },
  { id: "supervision", label: "督察 Agent", description: "后台质量、边界和安全审阅" },
];

export type ModelGatewayConfig = {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  supportsThinkingControl: boolean;
};

export function isDotsModelGateway(config: Pick<ModelGatewayConfig, "provider" | "baseUrl" | "model">) {
  return /(?:^|[^a-z])dots(?:[^a-z]|$)/i.test(config.provider) ||
    /(?:dots\.ai|askdiandian\.com)/i.test(config.baseUrl) ||
    /^dots\d/i.test(config.model);
}

export function modelGatewayRequestControls(config: ModelGatewayConfig) {
  if (isDotsModelGateway(config)) {
    return {
      stream: false as const,
      chat_template_kwargs: { enable_thinking: false as const },
    };
  }
  return config.supportsThinkingControl
    ? { thinking: { type: "disabled" as const } }
    : {};
}

export function modelGatewayHeaders(config: Pick<ModelGatewayConfig, "apiKey" | "provider" | "baseUrl" | "model">) {
  return {
    "content-type": "application/json",
    ...(isDotsModelGateway(config)
      ? { "api-key": config.apiKey }
      : { authorization: `Bearer ${config.apiKey}` }),
  };
}

export const MODEL_GATEWAY_PRESETS = [
  { id: "deepseek", label: "DeepSeek", baseUrl: "https://api.deepseek.com", model: "deepseek-v4-flash" },
  { id: "tokenhub", label: "腾讯 TokenHub", baseUrl: "https://tokenhub.tencentmaas.com/v1", model: "hy3" },
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  { id: "qwen", label: "通义千问 / DashScope", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus" },
  { id: "zhipu", label: "智谱 GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash" },
  { id: "moonshot", label: "月之暗面 Kimi", baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k" },
  { id: "siliconflow", label: "硅基流动", baseUrl: "https://api.siliconflow.cn/v1", model: "deepseek-ai/DeepSeek-V3" },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  { id: "ollama", label: "Ollama（本机）", baseUrl: "http://localhost:11434/v1", model: "llama3.2" },
  { id: "custom", label: "自定义 OpenAI 兼容接口", baseUrl: "", model: "" },
] as const;

const MAX_PROVIDER_LENGTH = 64;
const MAX_BASE_URL_LENGTH = 512;
const MAX_API_KEY_LENGTH = 2_048;
const MAX_MODEL_LENGTH = 256;

function text(value: unknown, limit: number) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

export function normalizeGatewayBaseUrl(value: unknown) {
  const baseUrl = text(value, MAX_BASE_URL_LENGTH)
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
  if (!baseUrl) return "";
  try {
    const url = new URL(baseUrl);
    const localHttp = url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) return "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function sanitizeModelGateway(value: unknown): ModelGatewayInput | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const provider = text(raw.provider, MAX_PROVIDER_LENGTH).replace(/[^a-z0-9_-]/gi, "");
  const baseUrl = normalizeGatewayBaseUrl(raw.baseUrl);
  const apiKey = text(raw.apiKey, MAX_API_KEY_LENGTH);
  const model = text(raw.model, MAX_MODEL_LENGTH);
  if (!provider && !baseUrl && !apiKey && !model) return null;
  return { provider, baseUrl, apiKey, model };
}

export function resolveModelGateway(
  fallback: Omit<ModelGatewayConfig, "supportsThinkingControl">,
  override: unknown,
): ModelGatewayConfig {
  const candidate = sanitizeModelGateway(override);
  // Any explicit request configuration is isolated from server defaults. This
  // prevents a custom endpoint from accidentally receiving a server key.
  const explicit = Boolean(candidate);
  const baseUrl = explicit ? candidate?.baseUrl || "" : fallback.baseUrl;
  const model = explicit ? candidate?.model || "" : fallback.model;
  const apiKey = explicit ? candidate?.apiKey || "" : fallback.apiKey;
  return {
    provider: explicit ? candidate?.provider || "custom" : fallback.provider,
    baseUrl,
    model,
    apiKey,
    supportsThinkingControl: /deepseek/i.test(baseUrl),
  };
}

export function gatewayIsConfigured(config: Pick<ModelGatewayConfig, "apiKey" | "baseUrl" | "model">) {
  return Boolean(config.apiKey && config.baseUrl && config.model);
}
