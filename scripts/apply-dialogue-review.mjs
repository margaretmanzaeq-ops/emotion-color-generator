import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const dialogueRoot = path.join(projectRoot, "knowledge", "dialogue");
const boardRoot = path.join(projectRoot, "work", "dialogue-review");

function argumentValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requireConfirm() {
  if (!process.argv.includes("--confirm")) {
    throw new Error("Review changes are disabled by default. Re-run with --confirm after checking the board.");
  }
}

function field(body, name) {
  const match = body.match(new RegExp(`^- ${name}:\\s*(.*)$`, "m"));
  return match ? match[1].replace(/\s+#.*$/, "").trim() : "";
}

function checked(body, label) {
  return new RegExp(`^- \\[x\\] ${label}`).test(body);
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

requireConfirm();
const selectedSource = argumentValue("--source");
const boardPaths = selectedSource
  ? [path.join(boardRoot, `${selectedSource}.md`)]
  : (await readdir(boardRoot, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => path.join(boardRoot, entry.name));

const metadataPaths = await jsonFiles(path.join(dialogueRoot, "sources"));
const cardPaths = await jsonFiles(path.join(dialogueRoot, "source-cards"));
const casePaths = await jsonFiles(path.join(dialogueRoot, "cases"));
const metadataFiles = new Map();
for (const file of metadataPaths.filter((candidate) => path.basename(candidate) === "metadata.json")) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  metadataFiles.set(payload.sourceId, { file, payload });
}
const cardFiles = new Map();
for (const file of cardPaths) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  cardFiles.set(payload.sourceId, { file, payload });
}
const caseFiles = new Map();
for (const file of casePaths) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  caseFiles.set(payload.sourceId, { file, payload });
}

for (const boardPath of boardPaths) {
  const sourceId = path.basename(boardPath, ".md");
  const board = await readFile(boardPath, "utf8");
  const cardFile = cardFiles.get(sourceId);
  const metadataFile = metadataFiles.get(sourceId);
  const caseFile = caseFiles.get(sourceId);
  if (!cardFile || !metadataFile) throw new Error(`No source files found for review board ${sourceId}.`);

  const cardBlocks = [...board.matchAll(/^## 卡片 ([a-z0-9-]+)\n([\s\S]*?)(?=^## 卡片 |(?![\s\S]))/gmi)];
  const blocksById = new Map(cardBlocks.map((match) => [match[1], match[2]]));
  if (blocksById.size !== cardFile.payload.cards.length) {
    throw new Error(`${sourceId}: board has ${blocksById.size} card sections, expected ${cardFile.payload.cards.length}.`);
  }

  let approvedCards = 0;
  for (const card of cardFile.payload.cards) {
    const body = blocksById.get(card.id);
    if (!body) throw new Error(`${sourceId}: board is missing card ${card.id}.`);
    const decision = field(body, "decision") || "pending";
    const reviewer = field(body, "reviewer");
    const reviewedAt = field(body, "reviewedAt");
    if (["approve", "revise", "reject"].includes(decision) && (!reviewer || !reviewedAt)) {
      throw new Error(`${sourceId}/${card.id}: reviewer and reviewedAt are required for ${decision}.`);
    }
    if (decision === "reject") card.reviewStatus = "rejected";
    else if (decision === "revise") card.reviewStatus = "draft";
    else if (decision === "approve") {
      if (!checked(body, "引文与原文一致") || !checked(body, "产品化改写通过领域审核") || !checked(body, "案例盲测通过")) {
        throw new Error(`${sourceId}/${card.id}: all three review checks are required before approval.`);
      }
      card.reviewStatus = "approved";
      approvedCards += 1;
    } else if (checked(body, "产品化改写通过领域审核")) card.reviewStatus = "domain_reviewed";
    else if (checked(body, "引文与原文一致")) card.reviewStatus = "source_verified";
  }

  const sourceDecision = field(board, "sourceDecision") || "pending";
  const sourceReviewer = field(board, "sourceReviewer");
  const sourceReviewedAt = field(board, "sourceReviewedAt");
  if (sourceDecision === "approve") {
    if (!sourceReviewer || !sourceReviewedAt) throw new Error(`${sourceId}: source reviewer and date are required.`);
    if (approvedCards !== cardFile.payload.cards.length) throw new Error(`${sourceId}: every card must be approved before the source is approved.`);
    if (!caseFile) throw new Error(`${sourceId}: an approved case set is required.`);
    caseFile.payload.reviewStatus = "approved";
    for (const item of caseFile.payload.cases) item.reviewStatus = "approved";
    metadataFile.payload.reviewStatus = "approved";
  } else if (sourceDecision === "reject") {
    metadataFile.payload.reviewStatus = "rejected";
  }

  await Promise.all([
    writeFile(cardFile.file, `${JSON.stringify(cardFile.payload, null, 2)}\n`, "utf8"),
    writeFile(metadataFile.file, `${JSON.stringify(metadataFile.payload, null, 2)}\n`, "utf8"),
    ...(sourceDecision === "approve" ? [writeFile(caseFile.file, `${JSON.stringify(caseFile.payload, null, 2)}\n`, "utf8")] : []),
  ]);
  console.log(`Applied ${sourceId}: ${approvedCards}/${cardFile.payload.cards.length} cards approved.`);
}
