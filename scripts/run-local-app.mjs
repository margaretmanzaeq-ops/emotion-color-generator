import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = process.cwd();
const mode = process.argv[2] === "start" ? "start" : "dev";
const vinextArgs = process.argv.slice(3);
const host = "127.0.0.1";
const runtimeArgs = vinextArgs.some((argument) => argument === "--host" || argument.startsWith("--host="))
  ? vinextArgs
  : ["--host", host, ...vinextArgs];
const port = 3219;
const directory = join(root, ".moodlens");
const modelGatewayFile = join(directory, "model-gateways.local.json");
const atmosphereGatewayFile = join(directory, "atmosphere-gateway.local.json");
const imageGenerationFile = join(directory, "image-generation.local.json");
const evaluationRecordsFile = join(directory, "evaluation-records.local.json");
const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf8"));

if (packageJson.name !== "moodlens-ai-local-lab") {
  throw new Error("请在 MoodLens 项目根目录运行 npm run dev 或 npm start");
}

function send(response, status, body) {
  response.writeHead(status, {
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(body));
}

function isLoopback(address = "") {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

async function readStoredFile(localFile) {
  try {
    return JSON.parse(await readFile(localFile, "utf8"));
  } catch {
    return null;
  }
}

function resolveStorageTarget(pathname) {
  if (pathname === "/model-gateways") {
    return {
      localFile: modelGatewayFile,
      isValid: (value) => value?.version === 1 && value?.agents && typeof value.agents === "object",
      invalidCode: "invalid_local_gateway_file",
    };
  }
  if (pathname === "/atmosphere-gateway") {
    return {
      localFile: atmosphereGatewayFile,
      isValid: (value) => value?.version === 1 && value?.agent && typeof value.agent === "object",
      invalidCode: "invalid_local_atmosphere_gateway_file",
    };
  }
  if (pathname === "/image-generation") {
    return {
      localFile: imageGenerationFile,
      isValid: (value) => value?.version === 1 && value?.config && value?.usage,
      invalidCode: "invalid_local_image_generation_file",
    };
  }
  if (pathname === "/evaluation") {
    return {
      localFile: evaluationRecordsFile,
      isValid: (value) => value?.version === 1 && Array.isArray(value?.records),
      invalidCode: "invalid_local_evaluation_file",
    };
  }
  return null;
}

const storageServer = createServer(async (request, response) => {
  if (!isLoopback(request.socket.remoteAddress) || request.headers["x-moodlens-local-storage"] !== "1") {
    send(response, 403, { code: "local_storage_forbidden" });
    return;
  }
  const url = new URL(request.url || "/", `http://${host}:${port}`);
  const target = resolveStorageTarget(url.pathname);
  if (!target) {
    send(response, 404, { code: "not_found" });
    return;
  }
  if (request.method === "GET") {
    send(response, 200, { localFile: target.localFile, file: await readStoredFile(target.localFile) });
    return;
  }
  if (request.method !== "PUT" || !String(request.headers["content-type"] || "").startsWith("application/json")) {
    send(response, 405, { code: "method_not_allowed" });
    return;
  }
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) {
      send(response, 413, { code: "payload_too_large" });
      request.destroy();
      return;
    }
  }
  try {
    const value = JSON.parse(body);
    if (!target.isValid(value)) throw new Error("invalid");
    await mkdir(directory, { recursive: true });
    const temporary = `${target.localFile}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, target.localFile);
    send(response, 200, { localFile: target.localFile, file: value });
  } catch {
    send(response, 400, { code: target.invalidCode });
  }
});

await new Promise((resolveListen, rejectListen) => {
  storageServer.once("error", rejectListen);
  storageServer.listen(port, host, () => {
    storageServer.off("error", rejectListen);
    resolveListen();
  });
});

console.log(`  Local API file: ${modelGatewayFile}`);
console.log(`  Local atmosphere file: ${atmosphereGatewayFile}`);
console.log(`  Local image file: ${imageGenerationFile}`);
const vinextCli = resolve(root, "node_modules", "vinext", "dist", "cli.js");
const child = spawn(process.execPath, [vinextCli, mode, ...runtimeArgs], {
  cwd: root,
  env: { ...process.env, MOODLENS_PROJECT_ROOT: root },
  stdio: "inherit",
});

let closing = false;
async function close(exitCode = 0) {
  if (closing) return;
  closing = true;
  if (!child.killed) child.kill();
  await new Promise((resolveClose) => storageServer.close(resolveClose));
  process.exit(exitCode);
}

child.once("exit", (code) => { void close(code ?? 1); });
child.once("error", (error) => {
  console.error(error);
  void close(1);
});
process.once("SIGINT", () => { void close(0); });
process.once("SIGTERM", () => { void close(0); });
