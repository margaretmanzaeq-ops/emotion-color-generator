import {
  gatewayIsConfigured,
  sanitizeModelGateway,
  type ModelGatewayInput,
} from "@/lib/model-gateway";
import { isLocalSettingsRequest } from "@/lib/local-model-gateway-store";

export type LocalAtmosphereGatewayHealth = {
  ok: boolean;
  checkedAt: string;
  code: string;
  message: string;
  status?: number;
  model?: string;
  latencyMs?: number;
  requestId?: string;
};

export type LocalAtmosphereGatewayConfig = {
  gateway: ModelGatewayInput & { apiKey: string };
  enabled: boolean;
  health: LocalAtmosphereGatewayHealth | null;
};

export type LocalAtmosphereGatewayFile = {
  version: 1;
  updatedAt: string;
  agent: LocalAtmosphereGatewayConfig;
};

export const LOCAL_ATMOSPHERE_GATEWAY_DIRECTORY = ".moodlens";
export const LOCAL_ATMOSPHERE_GATEWAY_FILENAME = "atmosphere-gateway.local.json";
const LOCAL_ATMOSPHERE_GATEWAY_SIDECAR_URL = "http://127.0.0.1:3219/atmosphere-gateway";
const LOCAL_ATMOSPHERE_GATEWAY_SIDECAR_HEADER = "x-moodlens-local-storage";

function emptyGateway(): ModelGatewayInput & { apiKey: string } {
  return { provider: "custom", baseUrl: "", apiKey: "", model: "" };
}

function emptyAgent(): LocalAtmosphereGatewayConfig {
  return { gateway: emptyGateway(), enabled: false, health: null };
}

export function createLocalAtmosphereGatewayFile(): LocalAtmosphereGatewayFile {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    agent: emptyAgent(),
  };
}

function sanitizeHealth(value: unknown): LocalAtmosphereGatewayHealth | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.ok !== "boolean" || typeof raw.checkedAt !== "string") return null;
  return {
    ok: raw.ok,
    checkedAt: raw.checkedAt.slice(0, 80),
    code: typeof raw.code === "string" ? raw.code.slice(0, 120) : "unknown",
    message: typeof raw.message === "string" ? raw.message.slice(0, 500) : "",
    status: typeof raw.status === "number" ? raw.status : undefined,
    model: typeof raw.model === "string" ? raw.model.slice(0, 256) : undefined,
    latencyMs: typeof raw.latencyMs === "number" ? raw.latencyMs : undefined,
    requestId: typeof raw.requestId === "string" ? raw.requestId.slice(0, 120) : undefined,
  };
}

function sanitizeAgent(value: unknown): LocalAtmosphereGatewayConfig {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const gateway = sanitizeModelGateway(raw.gateway) || emptyGateway();
  const configured = gatewayIsConfigured({
    apiKey: gateway.apiKey || "",
    baseUrl: gateway.baseUrl || "",
    model: gateway.model || "",
  });
  return {
    gateway: { ...gateway, apiKey: gateway.apiKey || "" },
    enabled: raw.enabled === true && configured,
    health: sanitizeHealth(raw.health),
  };
}

export function sanitizeLocalAtmosphereGatewayFile(value: unknown): LocalAtmosphereGatewayFile {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.slice(0, 80) : new Date(0).toISOString(),
    agent: sanitizeAgent(raw.agent),
  };
}

async function nodeModules() {
  if (typeof process === "undefined" || !process.cwd) return null;
  try {
    const [fs, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    return { fs, path };
  } catch {
    return null;
  }
}

async function localProjectRoot(node: NonNullable<Awaited<ReturnType<typeof nodeModules>>>) {
  const candidates = [process.env.MOODLENS_PROJECT_ROOT, process.env.INIT_CWD, process.cwd()]
    .filter((value): value is string => typeof value === "string" && Boolean(value.trim()));
  for (const candidate of candidates) {
    const root = node.path.resolve(candidate);
    try {
      const packageJson = JSON.parse(await node.fs.readFile(node.path.join(root, "package.json"), "utf8")) as { name?: unknown };
      if (packageJson.name === "moodlens-ai-local-lab") return root;
    } catch {
      // Keep looking: bundled runtimes can expose an internal cwd before INIT_CWD.
    }
  }
  throw new Error("local_project_root_unavailable");
}

async function readSidecar() {
  try {
    const response = await fetch(LOCAL_ATMOSPHERE_GATEWAY_SIDECAR_URL, {
      headers: { [LOCAL_ATMOSPHERE_GATEWAY_SIDECAR_HEADER]: "1" },
      cache: "no-store",
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) return null;
    const body = await response.json() as { localFile?: unknown; file?: unknown };
    return {
      localFile: typeof body.localFile === "string" ? body.localFile : "",
      file: sanitizeLocalAtmosphereGatewayFile(body.file),
    };
  } catch {
    return null;
  }
}

async function writeSidecar(value: LocalAtmosphereGatewayFile) {
  const response = await fetch(LOCAL_ATMOSPHERE_GATEWAY_SIDECAR_URL, {
    method: "PUT",
    headers: {
      [LOCAL_ATMOSPHERE_GATEWAY_SIDECAR_HEADER]: "1",
      "content-type": "application/json",
    },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) throw new Error("local_file_storage_unavailable");
  const body = await response.json() as { file?: unknown };
  return sanitizeLocalAtmosphereGatewayFile(body.file);
}

export async function localAtmosphereGatewayFilePath() {
  const node = await nodeModules();
  if (node) {
    try {
      return node.path.join(await localProjectRoot(node), LOCAL_ATMOSPHERE_GATEWAY_DIRECTORY, LOCAL_ATMOSPHERE_GATEWAY_FILENAME);
    } catch {
      // The Cloudflare development runtime has a virtual cwd; use the local sidecar.
    }
  }
  return (await readSidecar())?.localFile || "";
}

export async function readLocalAtmosphereGatewayFile(): Promise<LocalAtmosphereGatewayFile> {
  const node = await nodeModules();
  if (node) {
    try {
      const file = node.path.join(await localProjectRoot(node), LOCAL_ATMOSPHERE_GATEWAY_DIRECTORY, LOCAL_ATMOSPHERE_GATEWAY_FILENAME);
      return sanitizeLocalAtmosphereGatewayFile(JSON.parse(await node.fs.readFile(file, "utf8")));
    } catch {
      // Missing host file and virtual runtimes both continue through the sidecar.
    }
  }
  return (await readSidecar())?.file || createLocalAtmosphereGatewayFile();
}

export async function writeLocalAtmosphereGatewayFile(value: LocalAtmosphereGatewayFile) {
  const node = await nodeModules();
  const sanitized = sanitizeLocalAtmosphereGatewayFile({ ...value, updatedAt: new Date().toISOString() });
  if (node) {
    try {
      const directory = node.path.join(await localProjectRoot(node), LOCAL_ATMOSPHERE_GATEWAY_DIRECTORY);
      const file = node.path.join(directory, LOCAL_ATMOSPHERE_GATEWAY_FILENAME);
      const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
      await node.fs.mkdir(directory, { recursive: true });
      await node.fs.writeFile(temporary, `${JSON.stringify(sanitized, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
      await node.fs.rename(temporary, file);
      return sanitized;
    } catch {
      // Fall through to the host-side storage process used by vinext.
    }
  }
  return writeSidecar(sanitized);
}

export async function readLocalAtmosphereModelGateway() {
  const file = await readLocalAtmosphereGatewayFile();
  const entry = file.agent;
  if (!entry.enabled || !entry.health?.ok) return null;
  return {
    provider: entry.gateway.provider || "custom",
    baseUrl: entry.gateway.baseUrl || "",
    apiKey: entry.gateway.apiKey || "",
    model: entry.gateway.model || "",
    enabled: true,
    supportsThinkingControl: /deepseek/i.test(entry.gateway.baseUrl || ""),
    source: "local_file" as const,
  };
}

export { isLocalSettingsRequest };
