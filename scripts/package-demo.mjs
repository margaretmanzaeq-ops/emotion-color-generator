import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const releaseDir = join(root, "releases");
const staging = join(tmpdir(), `moodlens-demo-${process.pid}-${Date.now()}`);
const releaseName = "moodlens-ai-product-manager-demo-2026-08-23";
const archive = join(releaseDir, `${releaseName}.zip`);
const checksum = join(releaseDir, `${releaseName}.sha256`);
const releaseNotes = join(releaseDir, `${releaseName}-RELEASE_NOTES.md`);
const legacyChecksum = `${archive}.sha256`;

const includedDirectories = ["app", "lib", "worker", "build", "public", "evaluation", "tests", "scripts"];
const includedPaths = [
  "docs/recruiter",
  "knowledge/dialogue/core",
  "knowledge/dialogue/schemas",
  "knowledge/ontology/generated",
  "knowledge/ontology/manuals",
  "knowledge/ontology/sources",
];
const includedFiles = [
  "package.json",
  "package-lock.json",
  "README.md",
  ".env.example",
  ".openai/hosting.json",
  ".gitignore",
  "eslint.config.mjs",
  "next.config.ts",
  "postcss.config.mjs",
  "tsconfig.json",
  "tsconfig.atmosphere.json",
  "vite.config.ts",
  "worker-configuration.d.ts",
  "knowledge/ontology/README.md",
];
const excludedNames = new Set(["node_modules", ".git", ".next", "dist", ".wrangler", ".moodlens", "releases", "coverage", "private-sources", ".env.local"]);
const excludedExtensions = new Set([".log", ".pem", ".key"]);
const excludedRelativePaths = new Set([
  "tests/knowledge-pipeline.test.mjs",
  "docs/模板.md",
  "docs/multimodal-plan-v1.md",
  "docs/architecture-change-log.md",
]);
const binaryExtensions = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2"]);

function filesUnder(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (excludedNames.has(entry.name) || entry.name.startsWith(".env.")) return [];
    const full = join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(full);
    if (excludedExtensions.has(entry.name.slice(entry.name.lastIndexOf(".")))) return [];
    if (excludedRelativePaths.has(relative(root, full).split(sep).join("/"))) return [];
    return [full];
  });
}

function scanSensitive(files) {
  const findings = [];
  for (const file of files) {
    const name = relative(root, file);
    if (/\.env\.local$|\.pem$|\.key$|private-sources|node_modules|\.wrangler|\.moodlens|(^|[\\/])\.git([\\/]|$)/.test(name)) findings.push(name);
    if (name === ".env.example") continue;
    if (binaryExtensions.has(file.slice(file.lastIndexOf(".")).toLowerCase())) continue;
    const text = readFileSync(file, "utf8");
    const credentialPattern = /(sk-[A-Za-z0-9]{20,}|(?:API_KEY|TOKEN)\s*[:=]\s*(["'])([A-Za-z0-9_\-]{24,})\2)/gi;
    for (const match of text.matchAll(credentialPattern)) {
      const value = match[3] ?? match[1];
      if (/(?:test|example|dummy|fake|placeholder|replace|must-not-(?:leak|be-used))/i.test(value)) continue;
      findings.push(`${name} (possible secret)`);
      break;
    }
  }
  if (findings.length) throw new Error(`敏感文件扫描失败：\n${findings.join("\n")}`);
}

rmSync(staging, { recursive: true, force: true });
mkdirSync(staging, { recursive: true });
const sourceFiles = [
  ...includedDirectories.flatMap((directory) => filesUnder(join(root, directory))),
  ...includedPaths.flatMap((item) => filesUnder(join(root, item))),
  ...includedFiles.map((file) => join(root, file)).filter(existsSync),
];
scanSensitive(sourceFiles);

for (const source of sourceFiles) {
  const target = join(staging, relative(root, source));
  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, target);
}

const stagedPackagePath = join(staging, "package.json");
const stagedPackage = JSON.parse(readFileSync(stagedPackagePath, "utf8"));
stagedPackage.scripts = {
  dev: stagedPackage.scripts.dev,
  build: stagedPackage.scripts.build,
  start: stagedPackage.scripts.start,
  test: "npm run atmosphere:ui:test && npm run build && node --test tests/*.test.mjs",
  "atmosphere:ui:test": stagedPackage.scripts["atmosphere:ui:test"],
  lint: stagedPackage.scripts.lint,
  "ontology:generate": stagedPackage.scripts["ontology:generate"],
  "eval:models:verify": stagedPackage.scripts["eval:models:verify"],
  "demo:verify": stagedPackage.scripts["demo:verify"],
};
writeFileSync(stagedPackagePath, `${JSON.stringify(stagedPackage, null, 2)}\n`);

const manifest = sourceFiles.map((file) => ({
  path: relative(root, file).split(sep).join("/"),
  bytes: statSync(file).size,
})).sort((a, b) => a.path.localeCompare(b.path));
writeFileSync(join(staging, "release-manifest.json"), `${JSON.stringify({
  release: releaseName,
  generatedAt: new Date().toISOString(),
  evidenceDataVersion: "moodlens-recruiter-eval-2026-08-22.v1",
  files: manifest,
}, null, 2)}\n`);
const stagedNotes = `# MoodLens AI 产品经理招聘投递包\n\n- 版本：${releaseName}\n- 定位：可修正的自我理解对话研究原型（非医疗）\n- 在线 Demo：https://emotion-color-layers-0727.alicelidream.chatgpt.site/\n- 固定案例：/demo，人工策划、脱敏、无 Key 的确定性回放\n- Agent PRD：/prd，面向评委的正式只读阅览稿\n- 系统架构：四个逻辑 Agent 角色 + 确定性 Multi-Agent Harness\n- 验证状态：22 项 TypeScript + 141 项 Node，共 163 项自动化测试\n- 最新可靠性：统一 closure_offer；画布工具协议失败可在同一请求内保守收敛\n- 模型评测：HY3 与 DeepSeek 的既有筛选结果仍保留，均未通过当时的自动质量门\n- 用户研究：协议已建立，实际完成 0/5–8 人\n- 安全：不包含 .env.local、.moodlens、API Key、真实用户对话、私有全文或待审核来源卡\n\n发布包覆盖当前公开源码、评审页面、测试和结构化 PRD 附件；私有知识管线及其测试因分发边界不在包内。\n`;
writeFileSync(join(staging, "RELEASE_NOTES.md"), stagedNotes);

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
writeFileSync(releaseNotes, `${stagedNotes}\nSHA-256：\`${digest}\`\n`);
rmSync(staging, { recursive: true, force: true });
console.log(`Created ${relative(root, archive)}`);
console.log(`SHA-256 ${digest}`);
