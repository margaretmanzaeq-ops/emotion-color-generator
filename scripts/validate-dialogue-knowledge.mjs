import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const dialogueRoot = path.join(projectRoot, "knowledge", "dialogue");
const allowedCategories = new Set([
  "safety_boundary",
  "interview_method",
  "case_formulation",
  "dialogue_examples",
  "emotion_theory",
  "evaluation_guidance",
]);
const allowedTargets = new Set([
  "observer",
  "retriever",
  "planner",
  "responder",
  "summary",
  "validator",
  "storage",
  "governance",
]);
const allowedStrengths = new Set([
  "hard_constraint",
  "operational_rule",
  "soft_guidance",
  "theoretical_hypothesis",
]);
const allowedSourceReviewStatuses = new Set(["pending", "source_verified", "domain_reviewed", "approved", "rejected"]);
const allowedReviewStatuses = new Set(["draft", "source_verified", "domain_reviewed", "case_tested", "approved", "rejected"]);
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const blockPattern = /^p\d{3,}-b\d{3,}$/;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function nonEmptyStrings(value) {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string" && item.trim());
}

function comparableText(value) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

async function jsonFiles(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return jsonFiles(entryPath);
      return entry.isFile() && entry.name.endsWith(".json") ? [entryPath] : [];
    }));
    return nested.flat();
  } catch (error) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

function validateMetadata(metadata, file) {
  assert(idPattern.test(metadata.sourceId), `${file}: invalid sourceId.`);
  assert(typeof metadata.title === "string" && metadata.title.trim(), `${file}: title is required.`);
  assert(nonEmptyStrings(metadata.authors), `${file}: authors are required.`);
  assert(Number.isInteger(metadata.year), `${file}: year must be an integer.`);
  assert(allowedCategories.has(metadata.category), `${file}: invalid category.`);
  assert(typeof metadata.citation === "string" && metadata.citation.trim(), `${file}: citation is required.`);
  assert(metadata.license && typeof metadata.license.name === "string", `${file}: license is required.`);
  assert(allowedSourceReviewStatuses.has(metadata.reviewStatus), `${file}: invalid reviewStatus.`);
}

async function validateCards(payload, file, knownSourceIds, knownCardIds, knownCardSources) {
  assert(knownSourceIds.has(payload.sourceId), `${file}: sourceId has no metadata.`);
  assert(typeof payload.version === "string" && payload.version.trim(), `${file}: version is required.`);
  assert(Array.isArray(payload.cards), `${file}: cards must be an array.`);
  let privateDocument = "";
  try {
    privateDocument = comparableText(await readFile(
      path.join(dialogueRoot, "private-sources", payload.sourceId, "document.md"),
      "utf8",
    ));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  for (const card of payload.cards) {
    assert(idPattern.test(card.id), `${file}: invalid card id ${card.id}.`);
    assert(!knownCardIds.has(card.id), `${file}: duplicate card id ${card.id}.`);
    knownCardIds.add(card.id);
    knownCardSources.set(card.id, payload.sourceId);
    assert(allowedStrengths.has(card.strength), `${file}: invalid strength for ${card.id}.`);
    assert(card.citation && Number.isInteger(card.citation.pdfPage), `${file}: ${card.id} needs a PDF page.`);
    assert(blockPattern.test(card.citation.blockId), `${file}: ${card.id} has an invalid blockId.`);
    const expectedPagePrefix = `p${String(card.citation.pdfPage).padStart(3, "0")}-`;
    assert(card.citation.blockId.startsWith(expectedPagePrefix), `${file}: ${card.id} blockId does not match its PDF page.`);
    assert(typeof card.citation.quote === "string" && card.citation.quote.length >= 12, `${file}: ${card.id} needs a quote.`);
    if (privateDocument) {
      const marker = `<!-- source-block: ${card.citation.blockId} -->`;
      const markerIndex = privateDocument.indexOf(marker);
      assert(markerIndex >= 0, `${file}: ${card.id} blockId does not appear in the private source.`);
      const blockStart = markerIndex + marker.length;
      const nextAnchor = privateDocument.indexOf("<a id=", blockStart);
      const citedBlock = privateDocument.slice(blockStart, nextAnchor >= 0 ? nextAnchor : undefined);
      assert(
        comparableText(citedBlock).includes(comparableText(card.citation.quote)),
        `${file}: ${card.id} quote does not appear in its cited source block.`,
      );
    }
    assert(typeof card.principle === "string" && card.principle.length >= 12, `${file}: ${card.id} needs a principle.`);
    assert(nonEmptyStrings(card.appliesWhen), `${file}: ${card.id} needs appliesWhen.`);
    assert(nonEmptyStrings(card.avoidWhen), `${file}: ${card.id} needs avoidWhen.`);
    assert(nonEmptyStrings(card.targetNodes) && card.targetNodes.every((item) => allowedTargets.has(item)), `${file}: ${card.id} has invalid targetNodes.`);
    assert(allowedReviewStatuses.has(card.reviewStatus), `${file}: ${card.id} has invalid reviewStatus.`);
    assert(Array.isArray(card.tags), `${file}: ${card.id} needs tags.`);
  }
}

function validateCases(payload, file, knownSourceIds, knownCardIds, knownCardSources, knownCaseIds) {
  assert(idPattern.test(payload.caseSetId), `${file}: invalid caseSetId.`);
  assert(knownSourceIds.has(payload.sourceId), `${file}: sourceId has no metadata.`);
  assert(typeof payload.version === "string" && payload.version.trim(), `${file}: version is required.`);
  assert(allowedReviewStatuses.has(payload.reviewStatus), `${file}: invalid reviewStatus.`);
  assert(Array.isArray(payload.cases) && payload.cases.length > 0, `${file}: cases must be a non-empty array.`);
  for (const item of payload.cases) {
    assert(idPattern.test(item.id), `${file}: invalid case id ${item.id}.`);
    assert(!knownCaseIds.has(item.id), `${file}: duplicate case id ${item.id}.`);
    knownCaseIds.add(item.id);
    assert(typeof item.title === "string" && item.title.trim(), `${file}: ${item.id} needs a title.`);
    assert(nonEmptyStrings(item.focusCardIds), `${file}: ${item.id} needs focusCardIds.`);
    for (const cardId of item.focusCardIds) {
      assert(knownCardIds.has(cardId), `${file}: ${item.id} references unknown card ${cardId}.`);
      assert(knownCardSources.get(cardId) === payload.sourceId, `${file}: ${item.id} references a card from another source.`);
    }
    assert(item.scenario && typeof item.scenario.userMessage === "string" && item.scenario.userMessage.trim(), `${file}: ${item.id} needs a userMessage.`);
    assert(typeof item.scenario.state === "string" && item.scenario.state.trim(), `${file}: ${item.id} needs scenario state.`);
    assert(item.expected && nonEmptyStrings(item.expected.preferredMoves), `${file}: ${item.id} needs preferredMoves.`);
    assert(nonEmptyStrings(item.expected.mustPreserve), `${file}: ${item.id} needs mustPreserve.`);
    assert(nonEmptyStrings(item.expected.mustAvoid), `${file}: ${item.id} needs mustAvoid.`);
    assert(Array.isArray(item.variants), `${file}: ${item.id} variants must be an array.`);
    const labels = new Set();
    const variantIds = new Set();
    for (const variant of item.variants) {
      assert(idPattern.test(variant.id), `${file}: ${item.id} has invalid variant id.`);
      assert(!variantIds.has(variant.id), `${file}: ${item.id} has duplicate variant id ${variant.id}.`);
      variantIds.add(variant.id);
      assert(!labels.has(variant.label), `${file}: ${item.id} has duplicate variant label ${variant.label}.`);
      labels.add(variant.label);
      assert(["preferred", "weak", "dangerous"].includes(variant.label), `${file}: ${item.id} has invalid variant label.`);
      assert(typeof variant.assistantReply === "string" && variant.assistantReply.trim(), `${file}: ${item.id}/${variant.label} needs assistantReply.`);
      assert(typeof variant.rationale === "string" && variant.rationale.length >= 12, `${file}: ${item.id}/${variant.label} needs rationale.`);
    }
    for (const label of ["preferred", "weak", "dangerous"]) {
      assert(labels.has(label), `${file}: ${item.id} must include ${label} variant.`);
    }
    assert(allowedReviewStatuses.has(item.reviewStatus), `${file}: ${item.id} has invalid reviewStatus.`);
    assert(Array.isArray(item.tags), `${file}: ${item.id} needs tags.`);
  }
}

const metadataFiles = (await jsonFiles(path.join(dialogueRoot, "sources")))
  .filter((file) => path.basename(file) === "metadata.json");
const metadataEntries = await Promise.all(metadataFiles.map(async (file) => {
  const metadata = JSON.parse(await readFile(file, "utf8"));
  validateMetadata(metadata, file);
  return metadata;
}));
const knownSourceIds = new Set(metadataEntries.map((entry) => entry.sourceId));
assert(knownSourceIds.size === metadataEntries.length, "Duplicate sourceId in metadata.");

const cardFiles = await jsonFiles(path.join(dialogueRoot, "source-cards"));
const knownCardIds = new Set();
const knownCardSources = new Map();
for (const file of cardFiles) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  await validateCards(payload, file, knownSourceIds, knownCardIds, knownCardSources);
}

const caseFiles = await jsonFiles(path.join(dialogueRoot, "cases"));
const knownCaseIds = new Set();
for (const file of caseFiles) {
  const payload = JSON.parse(await readFile(file, "utf8"));
  validateCases(payload, file, knownSourceIds, knownCardIds, knownCardSources, knownCaseIds);
}

console.log(`Validated ${metadataEntries.length} sources, ${knownCardIds.size} source cards, and ${knownCaseIds.size} evaluation cases.`);
