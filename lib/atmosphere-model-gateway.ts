import { readLocalAtmosphereModelGateway } from "@/lib/local-atmosphere-gateway-store";

export type AtmosphereModelGateway = {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
  supportsThinkingControl: boolean;
  source: "local_file" | "environment";
};

type RuntimeBindings = Record<string, string | undefined>;

async function getBindings(): Promise<RuntimeBindings> {
  const processBindings = typeof process === "undefined"
    ? {}
    : process.env as RuntimeBindings;
  try {
    const runtime = await import("cloudflare:workers");
    return {
      ...processBindings,
      ...(runtime.env as unknown as RuntimeBindings),
    };
  } catch {
    return processBindings;
  }
}

function text(value: unknown, limit: number) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function normalizeBaseUrl(value: unknown) {
  const candidate = text(value, 512)
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
  if (!candidate) return "";
  try {
    const url = new URL(candidate);
    const localHttp = url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) return "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export async function readEnvironmentAtmosphereModelGateway(): Promise<AtmosphereModelGateway> {
  const bindings = await getBindings();
  const baseUrl = normalizeBaseUrl(bindings.ATMOSPHERE_BASE_URL);
  const apiKey = text(bindings.ATMOSPHERE_API_KEY, 2_048);
  const model = text(bindings.ATMOSPHERE_MODEL, 256);
  const provider = text(bindings.ATMOSPHERE_PROVIDER, 64).replace(/[^a-z0-9_-]/gi, "") || "custom";
  const explicitlyDisabled = /^(?:0|false|off|disabled)$/i.test(text(bindings.ATMOSPHERE_ENABLED, 32));
  return {
    provider,
    baseUrl,
    apiKey,
    model,
    enabled: !explicitlyDisabled,
    supportsThinkingControl: /deepseek/i.test(baseUrl),
    source: "environment",
  };
}

export async function readAtmosphereModelGateway(): Promise<AtmosphereModelGateway> {
  const local = await readLocalAtmosphereModelGateway();
  if (local) return local;
  return readEnvironmentAtmosphereModelGateway();
}

export function atmosphereGatewayIsConfigured(config: AtmosphereModelGateway) {
  return config.enabled && Boolean(config.apiKey && config.baseUrl && config.model);
}

export function publicAtmosphereGateway(config: AtmosphereModelGateway) {
  return {
    configured: atmosphereGatewayIsConfigured(config),
    enabled: config.enabled,
    provider: config.provider,
    baseUrl: config.baseUrl,
    model: config.model,
    hasApiKey: Boolean(config.apiKey),
    source: config.source === "local_file" ? "local_file" : "ATMOSPHERE_* environment variables",
  };
}
