import {
  MODEL_AGENT_ROLES,
  gatewayIsConfigured,
  sanitizeModelGateway,
  type ModelAgentRole,
  type ModelGatewayInput,
} from "@/lib/model-gateway";

export type LocalGatewayHealth = {
  ok: boolean;
  checkedAt: string;
  code: string;
  message: string;
  status?: number;
  model?: string;
  latencyMs?: number;
  requestId?: string;
  checks?: LocalGatewayHealthCheck[];
};

export type LocalGatewayHealthCheck = {
  id: "connection" | "chat" | "tool_protocol" | "canvas_protocol";
  label: string;
  ok: boolean;
  code: string;
  message: string;
  status?: number;
  latencyMs?: number;
};

export type LocalGatewayAgentConfig = {
  gateway: ModelGatewayInput & { apiKey: string };
  enabled: boolean;
  health: LocalGatewayHealth | null;
};

export type LocalGatewayFile = {
  version: 1;
  updatedAt: string;
  agents: Record<ModelAgentRole, LocalGatewayAgentConfig>;
};

export const LOCAL_GATEWAY_DIRECTORY = ".moodlens";
export const LOCAL_GATEWAY_FILENAME = "model-gateways.local.json";
const LOCAL_GATEWAY_SIDECAR_URL = "http://127.0.0.1:3219/model-gateways";
const LOCAL_GATEWAY_SIDECAR_HEADER = "x-moodlens-local-storage";

function emptyGateway(): ModelGatewayInput & { apiKey: string } {
  return { provider: "custom", baseUrl: "", apiKey: "", model: "" };
}

function emptyAgent(): LocalGatewayAgentConfig {
  return { gateway: emptyGateway(), enabled: false, health: null };
}

export function createLocalGatewayFile(): LocalGatewayFile {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    agents: { consultant: emptyAgent(), worksheet: emptyAgent(), supervision: emptyAgent() },
  };
}

function sanitizeHealth(value: unknown): LocalGatewayHealth | null {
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
    checks: Array.isArray(raw.checks)
      ? raw.checks.flatMap((value) => {
          if (!value || typeof value !== "object") return [];
          const check = value as Record<string, unknown>;
          if (
            check.id !== "connection" && check.id !== "chat" &&
            check.id !== "tool_protocol" && check.id !== "canvas_protocol"
          ) return [];
          return [{
            id: check.id,
            label: typeof check.label === "string" ? check.label.slice(0, 80) : "",
            ok: check.ok === true,
            code: typeof check.code === "string" ? check.code.slice(0, 120) : "unknown",
            message: typeof check.message === "string" ? check.message.slice(0, 500) : "",
            status: typeof check.status === "number" ? check.status : undefined,
            latencyMs: typeof check.latencyMs === "number" ? check.latencyMs : undefined,
          } satisfies LocalGatewayHealthCheck];
        }).slice(0, 4)
      : undefined,
  };
}

function sanitizeAgent(value: unknown): LocalGatewayAgentConfig {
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

export function sanitizeLocalGatewayFile(value: unknown): LocalGatewayFile {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const agents = raw.agents && typeof raw.agents === "object"
    ? raw.agents as Record<string, unknown>
    : {};
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.slice(0, 80) : new Date(0).toISOString(),
    agents: {
      consultant: sanitizeAgent(agents.consultant),
      worksheet: sanitizeAgent(agents.worksheet),
      supervision: sanitizeAgent(agents.supervision),
    },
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
    const response = await fetch(LOCAL_GATEWAY_SIDECAR_URL, {
      headers: { [LOCAL_GATEWAY_SIDECAR_HEADER]: "1" },
      cache: "no-store",
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) return null;
    const body = await response.json() as { localFile?: unknown; file?: unknown };
    return {
      localFile: typeof body.localFile === "string" ? body.localFile : "",
      file: sanitizeLocalGatewayFile(body.file),
    };
  } catch {
    return null;
  }
}

async function writeSidecar(value: LocalGatewayFile) {
  const response = await fetch(LOCAL_GATEWAY_SIDECAR_URL, {
    method: "PUT",
    headers: {
      [LOCAL_GATEWAY_SIDECAR_HEADER]: "1",
      "content-type": "application/json",
    },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) throw new Error("local_file_storage_unavailable");
  const body = await response.json() as { file?: unknown };
  return sanitizeLocalGatewayFile(body.file);
}

export async function localGatewayFilePath() {
  const node = await nodeModules();
  if (node) {
    try {
      return node.path.join(await localProjectRoot(node), LOCAL_GATEWAY_DIRECTORY, LOCAL_GATEWAY_FILENAME);
    } catch {
      // The Cloudflare development runtime has a virtual cwd; use the local sidecar.
    }
  }
  return (await readSidecar())?.localFile || "";
}

export async function readLocalGatewayFile(): Promise<LocalGatewayFile> {
  const node = await nodeModules();
  if (node) {
    try {
      const file = node.path.join(await localProjectRoot(node), LOCAL_GATEWAY_DIRECTORY, LOCAL_GATEWAY_FILENAME);
      return sanitizeLocalGatewayFile(JSON.parse(await node.fs.readFile(file, "utf8")));
    } catch {
      // Missing host file and virtual runtimes both continue through the sidecar.
    }
  }
  return (await readSidecar())?.file || createLocalGatewayFile();
}

export async function writeLocalGatewayFile(value: LocalGatewayFile) {
  const node = await nodeModules();
  const sanitized = sanitizeLocalGatewayFile({ ...value, updatedAt: new Date().toISOString() });
  if (node) {
    try {
      const directory = node.path.join(await localProjectRoot(node), LOCAL_GATEWAY_DIRECTORY);
      const file = node.path.join(directory, LOCAL_GATEWAY_FILENAME);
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

export async function readLocalModelGateway(role: ModelAgentRole) {
  const file = await readLocalGatewayFile();
  const entry = file.agents[role];
  return entry.enabled && entry.health?.ok ? entry.gateway : null;
}

export async function readLocalModelGatewayState(role: ModelAgentRole) {
  const file = await readLocalGatewayFile();
  const entry = file.agents[role];
  const configured = gatewayIsConfigured(entry.gateway);
  if (entry.enabled && entry.health?.ok && configured) {
    return { status: "active" as const, entry };
  }
  if (entry.health || configured) {
    return { status: "failed" as const, entry };
  }
  return { status: "absent" as const, entry };
}

export function isLocalSettingsRequest(request: Request) {
  try {
    const hostname = new URL(request.url).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return false;
  }
}

export function isModelAgentRole(value: unknown): value is ModelAgentRole {
  return MODEL_AGENT_ROLES.some((role) => role.id === value);
}
