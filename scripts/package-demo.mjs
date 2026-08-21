import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const releaseDir = join(root, "releases");
const staging = join(tmpdir(), `moodlens-demo-${process.pid}-${Date.now()}`);
const archive = join(releaseDir, "moodlens-ai-product-manager-demo-v1.zip");
const checksum = join(releaseDir, "moodlens-ai-product-manager-demo-v1.sha256");
const legacyChecksum = `${archive}.sha256`;

const includedDirectories = ["app", "lib", "worker", "build", "public", "knowledge", "docs", "tests", "scripts"];
const includedFiles = ["package.json", "package-lock.json", "README.md", ".env.example", ".openai/hosting.json", ".gitignore", "tsconfig.json", "vite.config.ts"];
const excludedNames = new Set(["node_modules", ".git", ".next", "dist", ".wrangler", ".moodlens", "releases", "coverage", "private-sources", ".env.local"]);
const excludedExtensions = new Set([".log", ".pem", ".key"]);

function filesUnder(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (excludedNames.has(entry.name) || entry.name.startsWith(".env.")) return [];
    const full = join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(full);
    if (excludedExtensions.has(entry.name.slice(entry.name.lastIndexOf(".")))) return [];
    return [full];
  });
}

function scanSensitive(files) {
  const findings = [];
  for (const file of files) {
    const name = relative(root, file);
    if (/\.env\.local$|\.pem$|\.key$|private-sources|node_modules|\.wrangler|\.moodlens|(^|[\\/])\.git([\\/]|$)/.test(name)) findings.push(name);
    if (name === ".env.example") continue;
    const text = readFileSync(file, "utf8");
    if (/(?:sk-[A-Za-z0-9]{20,}|(?:API_KEY|TOKEN)\s*[:=]\s*["'][A-Za-z0-9_\-]{24,}["'])/i.test(text)) {
      findings.push(`${name} (possible secret)`);
    }
  }
  if (findings.length) throw new Error(`敏感文件扫描失败：\n${findings.join("\n")}`);
}

rmSync(staging, { recursive: true, force: true });
mkdirSync(staging, { recursive: true });
const sourceFiles = [
  ...includedDirectories.flatMap((directory) => filesUnder(join(root, directory))),
  ...includedFiles.map((file) => join(root, file)).filter(existsSync),
];
scanSensitive(sourceFiles);

for (const source of sourceFiles) {
  const target = join(staging, relative(root, source));
  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, target);
}

rmSync(archive, { force: true });
rmSync(legacyChecksum, { force: true });
rmSync(checksum, { force: true });
mkdirSync(releaseDir, { recursive: true });
const isWindows = process.platform === "win32";
if (isWindows) {
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Compress-Archive -Path '${staging}\\*' -DestinationPath '${archive}' -Force`], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || "Compress-Archive failed");
} else {
  const result = spawnSync("zip", ["-qr", archive, "."], { cwd: staging, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "zip failed");
}

const digest = createHash("sha256").update(readFileSync(archive)).digest("hex");
writeFileSync(checksum, `${digest}  ${archive.split(sep).pop()}\n`);
rmSync(staging, { recursive: true, force: true });
console.log(`Created ${relative(root, archive)}`);
console.log(`SHA-256 ${digest}`);
