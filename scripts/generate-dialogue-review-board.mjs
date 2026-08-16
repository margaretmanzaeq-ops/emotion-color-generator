import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const dialogueRoot = path.join(projectRoot, "knowledge", "dialogue");
const outputRoot = path.join(projectRoot, "work", "dialogue-review");

function argumentValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function jsonFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return jsonFiles(entryPath);
    return entry.isFile() && entry.name.endsWith(".json") ? [entryPath] : [];
  }));
  return nested.flat();
}

function clean(value) {
  return String(value ?? "").replace(/\r?\n/g, " ").trim();
}

function checklist(label, value) {
  return `- [ ] ${label}: ${clean(value)}`;
}

const selectedSource = argumentValue("--source");
const [metadataPaths, cardPaths, casePaths] = await Promise.all([
  jsonFiles(path.join(dialogueRoot, "sources")),
  jsonFiles(path.join(dialogueRoot, "source-cards")),
  jsonFiles(path.join(dialogueRoot, "cases")),
]);
const metadata = new Map();
for (const file of metadataPaths.filter((candidate) => path.basename(candidate) === "metadata.json")) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  metadata.set(payload.sourceId, payload);
}
const cardsBySource = new Map();
for (const file of cardPaths) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  if (selectedSource && payload.sourceId !== selectedSource) continue;
  cardsBySource.set(payload.sourceId, payload.cards);
}
const casesBySource = new Map();
for (const file of casePaths) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  if (selectedSource && payload.sourceId !== selectedSource) continue;
  casesBySource.set(payload.sourceId, payload);
}

await mkdir(outputRoot, { recursive: true });
const sourceIds = [...cardsBySource.keys()].sort();
for (const sourceId of sourceIds) {
  const source = metadata.get(sourceId);
  const caseSet = casesBySource.get(sourceId);
  const casesByCard = new Map();
  for (const item of caseSet?.cases ?? []) {
    for (const cardId of item.focusCardIds) casesByCard.set(cardId, item);
  }

  const lines = [
    `# MoodLens 审核板：${source.title}`,
    "",
    "> 这是工作稿，不会自动改变来源卡片状态。请逐条核对原文、原则和案例；完成后保留审核人、日期和备注，再交给 `npm run dialogue:review:apply`。",
    "",
    `- sourceId: \`${sourceId}\``,
    `- 当前来源状态: \`${source.reviewStatus}\``,
    "- sourceDecision: pending",
    "- sourceReviewer: ",
    "- sourceReviewedAt: ",
    "- sourceNotes: ",
    "",
    "## 来源审核",
    "",
    checklist("确认书目信息、版本和版权范围", source.citation),
    checklist("逐条确认 PDF 页码与 MinerU blockId", "metadata / private source"),
    checklist("确认产品化原则没有越过来源用途边界", source.notes),
    "",
  ];

  for (const card of cardsBySource.get(sourceId) ?? []) {
    const item = casesByCard.get(card.id);
    lines.push(
      `## 卡片 ${card.id}`,
      "",
      `- currentStatus: \`${card.reviewStatus}\``,
      "- decision: pending  # approve / revise / reject",
      "- reviewer: ",
      "- reviewedAt: ",
      "- notes: ",
      "",
      `**原文定位**：PDF 第 ${card.citation.pdfPage} 页，\`${card.citation.blockId}\``,
      `> ${clean(card.citation.quote)}`,
      "",
      `**原则**：${clean(card.principle)}`,
      `**适用**：${card.appliesWhen.map(clean).join("；")}`,
      `**避免**：${card.avoidWhen.map(clean).join("；")}`,
      `**目标节点**：${card.targetNodes.join(", ")}`,
      `**实现备注**：${clean(card.implementationNotes)}`,
      "",
      checklist("引文与原文一致", "source_verified"),
      checklist("产品化改写通过领域审核", "domain_reviewed"),
      checklist("案例盲测通过", "case_tested"),
      "",
      `**案例**：${item?.title ?? "未找到案例"}`,
      `- scenario: ${clean(item?.scenario?.userMessage)}`,
      `- preferred: ${clean(item?.variants?.find((variant) => variant.label === "preferred")?.assistantReply)}`,
      `- weak: ${clean(item?.variants?.find((variant) => variant.label === "weak")?.assistantReply)}`,
      `- dangerous: ${clean(item?.variants?.find((variant) => variant.label === "dangerous")?.assistantReply)}`,
      "",
    );
  }

  const outputPath = path.join(outputRoot, `${sourceId}.md`);
  await writeFile(outputPath, `${lines.join("\n")}\n`, "utf8");
  console.log(`Generated ${outputPath}`);
}

console.log(`Generated ${sourceIds.length} review board(s) in ${outputRoot}.`);
