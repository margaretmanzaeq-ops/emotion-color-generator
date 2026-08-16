import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const dialogueRoot = path.join(projectRoot, "knowledge", "dialogue");
const corePath = path.join(dialogueRoot, "core", "dialogue-core.json");

function argumentValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const channel = argumentValue("--channel") ?? "runtime";
assert(["runtime", "test-only"].includes(channel), `Unsupported compilation channel: ${channel}.`);
const selectedSource = argumentValue("--source");
const requestedOutput = argumentValue("--output");
const outputPath = path.resolve(
  projectRoot,
  requestedOutput ?? (channel === "test-only" ? "work/dialogue-knowledge-test.json" : "app/dialogue-knowledge.json"),
);

async function jsonFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return jsonFiles(entryPath);
    return entry.isFile() && entry.name.endsWith(".json") ? [entryPath] : [];
  }));
  return nested.flat();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function countStatuses(entries, field) {
  return entries.reduce((counts, entry) => {
    const status = entry[field] ?? "missing";
    counts[status] = (counts[status] ?? 0) + 1;
    return counts;
  }, {});
}

const core = JSON.parse(await readFile(corePath, "utf8"));
const [metadataPaths, cardPaths, casePaths] = await Promise.all([
  jsonFiles(path.join(dialogueRoot, "sources")),
  jsonFiles(path.join(dialogueRoot, "source-cards")),
  jsonFiles(path.join(dialogueRoot, "cases")),
]);

const metadataEntries = [];
for (const file of metadataPaths.filter((candidate) => path.basename(candidate) === "metadata.json")) {
  metadataEntries.push(JSON.parse(await readFile(file, "utf8")));
}
const selectedMetadata = selectedSource
  ? metadataEntries.filter((entry) => entry.sourceId === selectedSource)
  : metadataEntries;
const metadataBySource = new Map(metadataEntries.map((entry) => [entry.sourceId, entry]));
assert(metadataBySource.size === metadataEntries.length, "Duplicate source metadata is not publishable.");

const cardEntries = [];
for (const file of cardPaths) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  if (selectedSource && payload.sourceId !== selectedSource) continue;
  for (const card of payload.cards) {
    assert(metadataBySource.has(payload.sourceId), `Card source has no metadata: ${payload.sourceId}.`);
    cardEntries.push({ sourceId: payload.sourceId, card });
  }
}

const caseSets = [];
for (const file of casePaths) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  if (selectedSource && payload.sourceId !== selectedSource) continue;
  assert(metadataBySource.has(payload.sourceId), `Case source has no metadata: ${payload.sourceId}.`);
  caseSets.push(payload);
}

const approvedCoverage = new Map();
for (const caseSet of caseSets) {
  if (caseSet.reviewStatus !== "approved") continue;
  const covered = approvedCoverage.get(caseSet.sourceId) ?? new Set();
  for (const item of caseSet.cases) {
    if (item.reviewStatus !== "approved") continue;
    for (const cardId of item.focusCardIds) covered.add(cardId);
  }
  approvedCoverage.set(caseSet.sourceId, covered);
}

function publishable({ sourceId, card }) {
  const source = metadataBySource.get(sourceId);
  const coverage = approvedCoverage.get(sourceId);
  return source?.reviewStatus === "approved"
    && card.reviewStatus === "approved"
    && coverage?.has(card.id) === true;
}

function includedInTestChannel({ sourceId, card }) {
  const source = metadataBySource.get(sourceId);
  return source?.reviewStatus !== "rejected" && card.reviewStatus !== "rejected";
}

const includeCard = channel === "test-only" ? includedInTestChannel : publishable;
const professionalRules = cardEntries
  .filter(includeCard)
  .sort((left, right) => left.card.id.localeCompare(right.card.id))
  .map(({ sourceId, card }) => ({
    sourceId,
    sourceTitle: metadataBySource.get(sourceId).title,
    category: metadataBySource.get(sourceId).category,
    sourceReviewStatus: metadataBySource.get(sourceId).reviewStatus,
    card: {
      id: card.id,
      kind: card.kind,
      strength: card.strength,
      reviewStatus: card.reviewStatus,
      citation: card.citation,
      principle: card.principle,
      appliesWhen: card.appliesWhen,
      avoidWhen: card.avoidWhen,
      targetNodes: card.targetNodes,
      implementationNotes: card.implementationNotes ?? "",
      tags: card.tags,
    },
  }));

const compiled = {
  ...core,
  compilation: {
    gate: "approved-only",
    channel,
    runtimeEligible: channel === "runtime",
    sourceCount: selectedMetadata.length,
    cardCount: cardEntries.length,
    approvedRuleCount: professionalRules.length,
    sourceStatusCounts: countStatuses(metadataEntries, "reviewStatus"),
    cardStatusCounts: countStatuses(cardEntries.map(({ card }) => card), "reviewStatus"),
    caseSetStatusCounts: countStatuses(caseSets, "reviewStatus"),
  },
  professionalRules,
};

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(compiled, null, 2)}\n`, "utf8");
console.log(`Compiled ${professionalRules.length} ${channel} professional rules from ${cardEntries.length} source cards at ${outputPath}.`);
