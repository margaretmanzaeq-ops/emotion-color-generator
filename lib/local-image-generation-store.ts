import { isLocalSettingsRequest } from "@/lib/local-model-gateway-store";

export type LocalImageGenerationHealth = {
  ok: boolean;
  checkedAt: string;
  code: string;
  message: string;
  status?: number;
  latencyMs?: number;
};

export type LocalImageUsageDay = {
  date: string;
  attempts: number;
  successes: number;
  unknown: number;
  totalTokens: number;
};

export type LocalImageGenerationFile = {
  version: 1;
  updatedAt: string;
  config: {
    apiKey: string;
    enabled: boolean;
    health: LocalImageGenerationHealth | null;
  };
  usage: LocalImageUsageDay;
};

export const LOCAL_IMAGE_GENERATION_FILENAME = "image-generation.local.json";
const LOCAL_IMAGE_GENERATION_SIDECAR_URL = "http://127.0.0.1:3219/image-generation";
const LOCAL_IMAGE_GENERATION_SIDECAR_HEADER = "x-moodlens-local-storage";

function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function emptyUsage(): LocalImageUsageDay {
  return { date: today(), attempts: 0, successes: 0, unknown: 0, totalTokens: 0 };
}

export function createLocalImageGenerationFile(): LocalImageGenerationFile {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    config: { apiKey: "", enabled: false, health: null },
    usage: emptyUsage(),
  };
}

function sanitizeHealth(value: unknown): LocalImageGenerationHealth | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.ok !== "boolean" || typeof raw.checkedAt !== "string") return null;
  return {
    ok: raw.ok,
    checkedAt: raw.checkedAt.slice(0, 80),
    code: typeof raw.code === "string" ? raw.code.slice(0, 120) : "unknown",
    message: typeof raw.message === "string" ? raw.message.slice(0, 500) : "",
    status: typeof raw.status === "number" ? raw.status : undefined,
    latencyMs: typeof raw.latencyMs === "number" ? raw.latencyMs : undefined,
  };
}

function boundedNumber(value: unknown, maximum = 1_000_000_000) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(maximum, Math.floor(value)))
    : 0;
}

export function sanitizeLocalImageGenerationFile(value: unknown): LocalImageGenerationFile {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const config = raw.config && typeof raw.config === "object" ? raw.config as Record<string, unknown> : {};
  const usage = raw.usage && typeof raw.usage === "object" ? raw.usage as Record<string, unknown> : {};
  const usageDate = typeof usage.date === "string" ? usage.date.slice(0, 10) : "";
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.slice(0, 80) : new Date(0).toISOString(),
    config: {
      apiKey: typeof config.apiKey === "string" ? config.apiKey.trim().slice(0, 512) : "",
      enabled: config.enabled === true,
      health: sanitizeHealth(config.health),
    },
    usage: usageDate === today() ? {
      date: usageDate,
      attempts: boundedNumber(usage.attempts, 10_000),
      successes: boundedNumber(usage.successes, 10_000),
      unknown: boundedNumber(usage.unknown, 10_000),
      totalTokens: boundedNumber(usage.totalTokens),
    } : emptyUsage(),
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
      // Continue through runtime-specific cwd candidates.
    }
  }
  throw new Error("local_project_root_unavailable");
}

async function readSidecar() {
  try {
    const response = await fetch(LOCAL_IMAGE_GENERATION_SIDECAR_URL, {
      headers: { [LOCAL_IMAGE_GENERATION_SIDECAR_HEADER]: "1" },
      cache: "no-store",
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) return null;
    const body = await response.json() as { localFile?: unknown; file?: unknown };
    return {
      localFile: typeof body.localFile === "string" ? body.localFile : "",
      file: sanitizeLocalImageGenerationFile(body.file),
    };
  } catch {
    return null;
  }
}

async function writeSidecar(value: LocalImageGenerationFile) {
  const response = await fetch(LOCAL_IMAGE_GENERATION_SIDECAR_URL, {
    method: "PUT",
    headers: {
      [LOCAL_IMAGE_GENERATION_SIDECAR_HEADER]: "1",
      "content-type": "application/json",
    },
    body: JSON.stringify(value),
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) throw new Error("local_file_storage_unavailable");
  const body = await response.json() as { file?: unknown };
  return sanitizeLocalImageGenerationFile(body.file);
}

export async function localImageGenerationFilePath() {
  const node = await nodeModules();
  if (node) {
    try {
      return node.path.join(await localProjectRoot(node), ".moodlens", LOCAL_IMAGE_GENERATION_FILENAME);
    } catch {
      // Use the host-side storage process in Vinext runtimes.
    }
  }
  return (await readSidecar())?.localFile || "";
}

export async function readLocalImageGenerationFile() {
  const node = await nodeModules();
  if (node) {
    try {
      const file = node.path.join(await localProjectRoot(node), ".moodlens", LOCAL_IMAGE_GENERATION_FILENAME);
      return sanitizeLocalImageGenerationFile(JSON.parse(await node.fs.readFile(file, "utf8")));
    } catch {
      // Missing host file and virtual runtimes continue through the sidecar.
    }
  }
  return (await readSidecar())?.file || createLocalImageGenerationFile();
}

export async function writeLocalImageGenerationFile(value: LocalImageGenerationFile) {
  const sanitized = sanitizeLocalImageGenerationFile({ ...value, updatedAt: new Date().toISOString() });
  const node = await nodeModules();
  if (node) {
    try {
      const directory = node.path.join(await localProjectRoot(node), ".moodlens");
      const file = node.path.join(directory, LOCAL_IMAGE_GENERATION_FILENAME);
      const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
      await node.fs.mkdir(directory, { recursive: true });
      await node.fs.writeFile(temporary, `${JSON.stringify(sanitized, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
      await node.fs.rename(temporary, file);
      return sanitized;
    } catch {
      // Fall through to the local host sidecar.
    }
  }
  return writeSidecar(sanitized);
}

export function localImageDailyLimit(bindings: Record<string, string | undefined>) {
  const value = Number.parseInt(bindings.MOODLENS_IMAGE_DAILY_LIMIT || "10", 10);
  return Number.isFinite(value) ? Math.max(1, Math.min(100, value)) : 10;
}

export function localImageUsagePublic(file: LocalImageGenerationFile, dailyLimit: number) {
  return {
    ...file.usage,
    dailyLimit,
    warningAt: Math.max(1, Math.ceil(dailyLimit * 0.8)),
  };
}

export { isLocalSettingsRequest };
