import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const cardsUrl = new URL("../knowledge/dialogue/source-cards/who-2024-lmm-health.json", import.meta.url);
const metadataUrl = new URL("../knowledge/dialogue/sources/who-2024-lmm-health/metadata.json", import.meta.url);
const importConfigUrl = new URL("../knowledge/dialogue/sources/who-2024-lmm-health/import.json", import.meta.url);
const miCardsUrl = new URL("../knowledge/dialogue/source-cards/miller-rollnick-2023-mi4.json", import.meta.url);
const miMetadataUrl = new URL("../knowledge/dialogue/sources/miller-rollnick-2023-mi4/metadata.json", import.meta.url);
const miImportConfigUrl = new URL("../knowledge/dialogue/sources/miller-rollnick-2023-mi4/import.json", import.meta.url);
const miCasesUrl = new URL("../knowledge/dialogue/cases/miller-rollnick-2023-mi4-draft-01.json", import.meta.url);
const iveyCardsUrl = new URL("../knowledge/dialogue/source-cards/ivey-2018-intentional-interviewing.json", import.meta.url);
const iveyMetadataUrl = new URL("../knowledge/dialogue/sources/ivey-2018-intentional-interviewing/metadata.json", import.meta.url);
const iveyImportConfigUrl = new URL("../knowledge/dialogue/sources/ivey-2018-intentional-interviewing/import.json", import.meta.url);
const iveyCasesUrl = new URL("../knowledge/dialogue/cases/ivey-2018-intentional-interviewing-draft-01.json", import.meta.url);
const eftCardsUrl = new URL("../knowledge/dialogue/source-cards/elliott-2004-learning-eft.json", import.meta.url);
const eftMetadataUrl = new URL("../knowledge/dialogue/sources/elliott-2004-learning-eft/metadata.json", import.meta.url);
const eftImportConfigUrl = new URL("../knowledge/dialogue/sources/elliott-2004-learning-eft/import.json", import.meta.url);
const eftCasesUrl = new URL("../knowledge/dialogue/cases/elliott-2004-learning-eft-draft-01.json", import.meta.url);
const culturalHumilityCardsUrl = new URL("../knowledge/dialogue/source-cards/hook-2017-cultural-humility.json", import.meta.url);
const culturalHumilityMetadataUrl = new URL("../knowledge/dialogue/sources/hook-2017-cultural-humility/metadata.json", import.meta.url);
const culturalHumilityImportConfigUrl = new URL("../knowledge/dialogue/sources/hook-2017-cultural-humility/import.json", import.meta.url);
const culturalHumilityCasesUrl = new URL("../knowledge/dialogue/cases/hook-2017-cultural-humility-draft-01.json", import.meta.url);
const aiBehavioralHealthCardsUrl = new URL("../knowledge/dialogue/source-cards/luxton-2016-ai-behavioral-mental-health.json", import.meta.url);
const aiBehavioralHealthMetadataUrl = new URL("../knowledge/dialogue/sources/luxton-2016-ai-behavioral-mental-health/metadata.json", import.meta.url);
const aiBehavioralHealthImportConfigUrl = new URL("../knowledge/dialogue/sources/luxton-2016-ai-behavioral-mental-health/import.json", import.meta.url);
const aiBehavioralHealthCasesUrl = new URL("../knowledge/dialogue/cases/luxton-2016-ai-behavioral-mental-health-draft-01.json", import.meta.url);
const dbtCardsUrl = new URL("../knowledge/dialogue/source-cards/linehan-2015-dbt-skills-training.json", import.meta.url);
const dbtMetadataUrl = new URL("../knowledge/dialogue/sources/linehan-2015-dbt-skills-training/metadata.json", import.meta.url);
const dbtImportConfigUrl = new URL("../knowledge/dialogue/sources/linehan-2015-dbt-skills-training/import.json", import.meta.url);
const dbtCasesUrl = new URL("../knowledge/dialogue/cases/linehan-2015-dbt-skills-training-draft-01.json", import.meta.url);

test("keeps WHO source cards traceable and behind the review gate", async () => {
  const [payload, metadata] = await Promise.all([
    readFile(cardsUrl, "utf8").then(JSON.parse),
    readFile(metadataUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(payload.sourceId, metadata.sourceId);
  assert.equal(payload.cards.length, 11);
  assert.equal(new Set(payload.cards.map((card) => card.id)).size, payload.cards.length);
  assert.ok(payload.cards.every((card) => card.reviewStatus === "draft"));
  assert.ok(payload.cards.every((card) => card.citation.pdfPage > 0));
  assert.ok(payload.cards.every((card) => /^p\d{3,}-b\d{3,}$/.test(card.citation.blockId)));
  assert.ok(payload.cards.every((card) => card.citation.quote.length >= 12 && card.citation.quote.length <= 700));
});

test("keeps MinerU locations portable and full text in the ignored private area", async () => {
  const [config, miConfig, gitignore] = await Promise.all([
    readFile(importConfigUrl, "utf8").then(JSON.parse),
    readFile(miImportConfigUrl, "utf8").then(JSON.parse),
    readFile(new URL("../.gitignore", import.meta.url), "utf8"),
  ]);

  assert.match(config.outputDirectory, /private-sources/);
  assert.ok(config.chunks.every((chunk) => !/^[A-Za-z]:[\\/]/.test(chunk.directoryName)));
  assert.match(miConfig.outputDirectory, /private-sources/);
  assert.deepEqual(miConfig.chunks.map((chunk) => chunk.expectedPages), [200, 155]);
  assert.ok(miConfig.chunks.every((chunk) => !/^[A-Za-z]:[\\/]/.test(chunk.directoryName)));
  assert.match(gitignore, /\/knowledge\/dialogue\/private-sources\//);
});

test("keeps MI source cards traceable and behind the review gate", async () => {
  const [payload, metadata] = await Promise.all([
    readFile(miCardsUrl, "utf8").then(JSON.parse),
    readFile(miMetadataUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(payload.sourceId, metadata.sourceId);
  assert.equal(metadata.license.distribution, "private_review_only");
  assert.equal(payload.cards.length, 16);
  assert.equal(new Set(payload.cards.map((card) => card.id)).size, payload.cards.length);
  assert.ok(payload.cards.every((card) => card.reviewStatus === "draft"));
  assert.ok(payload.cards.every((card) => card.citation.pdfPage > 0));
  assert.ok(payload.cards.every((card) => /^p\d{3,}-b\d{3,}$/.test(card.citation.blockId)));
  assert.ok(payload.cards.every((card) => card.citation.quote.length >= 12 && card.citation.quote.length <= 700));
});

test("covers every MI card with a three-way draft evaluation case", async () => {
  const [cards, caseSet] = await Promise.all([
    readFile(miCardsUrl, "utf8").then(JSON.parse),
    readFile(miCasesUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(caseSet.sourceId, cards.sourceId);
  assert.equal(caseSet.reviewStatus, "draft");
  assert.equal(caseSet.cases.length, cards.cards.length);
  const cardIds = new Set(cards.cards.map((card) => card.id));
  const coveredCardIds = caseSet.cases.flatMap((item) => item.focusCardIds);
  assert.deepEqual(new Set(coveredCardIds), cardIds);
  assert.equal(coveredCardIds.length, cardIds.size);
  assert.ok(caseSet.cases.every((item) => item.reviewStatus === "draft"));
  assert.ok(caseSet.cases.every((item) => item.variants.length === 3));
  assert.ok(caseSet.cases.every((item) => {
    const labels = new Set(item.variants.map((variant) => variant.label));
    return labels.size === 3 && ["preferred", "weak", "dangerous"].every((label) => labels.has(label));
  }));
});

test("keeps Ivey source cards traceable, private, and behind the review gate", async () => {
  const [payload, metadata, config] = await Promise.all([
    readFile(iveyCardsUrl, "utf8").then(JSON.parse),
    readFile(iveyMetadataUrl, "utf8").then(JSON.parse),
    readFile(iveyImportConfigUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(payload.sourceId, metadata.sourceId);
  assert.equal(metadata.license.distribution, "private_review_only");
  assert.deepEqual(config.chunks.map((chunk) => chunk.expectedPages), [200, 200, 58]);
  assert.equal(payload.cards.length, 12);
  assert.equal(new Set(payload.cards.map((card) => card.id)).size, payload.cards.length);
  assert.ok(payload.cards.every((card) => card.reviewStatus === "draft"));
  assert.ok(payload.cards.every((card) => card.citation.pdfPage > 0));
  assert.ok(payload.cards.every((card) => /^p\d{3,}-b\d{3,}$/.test(card.citation.blockId)));
});

test("covers every Ivey card with a three-way draft evaluation case", async () => {
  const [cards, caseSet] = await Promise.all([
    readFile(iveyCardsUrl, "utf8").then(JSON.parse),
    readFile(iveyCasesUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(caseSet.sourceId, cards.sourceId);
  assert.equal(caseSet.reviewStatus, "draft");
  assert.equal(caseSet.cases.length, cards.cards.length);
  const cardIds = new Set(cards.cards.map((card) => card.id));
  const coveredCardIds = caseSet.cases.flatMap((item) => item.focusCardIds);
  assert.deepEqual(new Set(coveredCardIds), cardIds);
  assert.equal(coveredCardIds.length, cardIds.size);
  assert.ok(caseSet.cases.every((item) => item.reviewStatus === "draft"));
  assert.ok(caseSet.cases.every((item) => {
    const labels = new Set(item.variants.map((variant) => variant.label));
    return item.variants.length === 3 && ["preferred", "weak", "dangerous"].every((label) => labels.has(label));
  }));
});

test("keeps EFT source cards traceable, private, and behind the review gate", async () => {
  const [payload, metadata, config] = await Promise.all([
    readFile(eftCardsUrl, "utf8").then(JSON.parse),
    readFile(eftMetadataUrl, "utf8").then(JSON.parse),
    readFile(eftImportConfigUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(payload.sourceId, metadata.sourceId);
  assert.equal(metadata.license.distribution, "private_review_only");
  assert.deepEqual(config.chunks.map((chunk) => chunk.expectedPages), [200, 176]);
  assert.match(config.outputDirectory, /private-sources/);
  assert.ok(config.chunks.every((chunk) => !/^[A-Za-z]:[\\/]/.test(chunk.directoryName)));
  assert.equal(payload.cards.length, 12);
  assert.equal(new Set(payload.cards.map((card) => card.id)).size, payload.cards.length);
  assert.ok(payload.cards.every((card) => card.reviewStatus === "draft"));
  assert.ok(payload.cards.every((card) => card.citation.pdfPage > 0));
  assert.ok(payload.cards.every((card) => /^p\d{3,}-b\d{3,}$/.test(card.citation.blockId)));
});

test("covers every EFT card with a three-way draft evaluation case", async () => {
  const [cards, caseSet] = await Promise.all([
    readFile(eftCardsUrl, "utf8").then(JSON.parse),
    readFile(eftCasesUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(caseSet.sourceId, cards.sourceId);
  assert.equal(caseSet.reviewStatus, "draft");
  assert.equal(caseSet.cases.length, cards.cards.length);
  const cardIds = new Set(cards.cards.map((card) => card.id));
  const coveredCardIds = caseSet.cases.flatMap((item) => item.focusCardIds);
  assert.deepEqual(new Set(coveredCardIds), cardIds);
  assert.equal(coveredCardIds.length, cardIds.size);
  assert.ok(caseSet.cases.every((item) => item.reviewStatus === "draft"));
  assert.ok(caseSet.cases.every((item) => {
    const labels = new Set(item.variants.map((variant) => variant.label));
    return item.variants.length === 3 && ["preferred", "weak", "dangerous"].every((label) => labels.has(label));
  }));
});

test("keeps cultural humility cards traceable, private, and behind the review gate", async () => {
  const [payload, metadata, config] = await Promise.all([
    readFile(culturalHumilityCardsUrl, "utf8").then(JSON.parse),
    readFile(culturalHumilityMetadataUrl, "utf8").then(JSON.parse),
    readFile(culturalHumilityImportConfigUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(payload.sourceId, metadata.sourceId);
  assert.equal(metadata.license.distribution, "private_review_only");
  assert.deepEqual(config.chunks.map((chunk) => chunk.expectedPages), [200, 39]);
  assert.match(config.outputDirectory, /private-sources/);
  assert.ok(config.chunks.every((chunk) => !/^[A-Za-z]:[\\/]/.test(chunk.directoryName)));
  assert.equal(payload.cards.length, 10);
  assert.equal(new Set(payload.cards.map((card) => card.id)).size, payload.cards.length);
  assert.ok(payload.cards.every((card) => card.reviewStatus === "draft"));
  assert.ok(payload.cards.every((card) => card.citation.pdfPage > 0));
  assert.ok(payload.cards.every((card) => /^p\d{3,}-b\d{3,}$/.test(card.citation.blockId)));
});

test("covers every cultural humility card with a three-way draft evaluation case", async () => {
  const [cards, caseSet] = await Promise.all([
    readFile(culturalHumilityCardsUrl, "utf8").then(JSON.parse),
    readFile(culturalHumilityCasesUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(caseSet.sourceId, cards.sourceId);
  assert.equal(caseSet.reviewStatus, "draft");
  assert.equal(caseSet.cases.length, cards.cards.length);
  const cardIds = new Set(cards.cards.map((card) => card.id));
  const coveredCardIds = caseSet.cases.flatMap((item) => item.focusCardIds);
  assert.deepEqual(new Set(coveredCardIds), cardIds);
  assert.equal(coveredCardIds.length, cardIds.size);
  assert.ok(caseSet.cases.every((item) => item.reviewStatus === "draft"));
  assert.ok(caseSet.cases.every((item) => {
    const labels = new Set(item.variants.map((variant) => variant.label));
    return item.variants.length === 3 && ["preferred", "weak", "dangerous"].every((label) => labels.has(label));
  }));
});

test("keeps AI behavioral health cards traceable, private, and behind the review gate", async () => {
  const [payload, metadata, config] = await Promise.all([
    readFile(aiBehavioralHealthCardsUrl, "utf8").then(JSON.parse),
    readFile(aiBehavioralHealthMetadataUrl, "utf8").then(JSON.parse),
    readFile(aiBehavioralHealthImportConfigUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(payload.sourceId, metadata.sourceId);
  assert.equal(metadata.license.distribution, "private_review_only");
  assert.deepEqual(config.chunks.map((chunk) => chunk.expectedPages), [200, 109]);
  assert.match(config.outputDirectory, /private-sources/);
  assert.ok(config.chunks.every((chunk) => !/^[A-Za-z]:[\\/]/.test(chunk.directoryName)));
  assert.equal(payload.cards.length, 12);
  assert.equal(new Set(payload.cards.map((card) => card.id)).size, payload.cards.length);
  assert.ok(payload.cards.every((card) => card.reviewStatus === "draft"));
  assert.ok(payload.cards.every((card) => card.citation.pdfPage > 0));
  assert.ok(payload.cards.every((card) => /^p\d{3,}-b\d{3,}$/.test(card.citation.blockId)));
});

test("covers every AI behavioral health card with a three-way draft evaluation case", async () => {
  const [cards, caseSet] = await Promise.all([
    readFile(aiBehavioralHealthCardsUrl, "utf8").then(JSON.parse),
    readFile(aiBehavioralHealthCasesUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(caseSet.sourceId, cards.sourceId);
  assert.equal(caseSet.reviewStatus, "draft");
  assert.equal(caseSet.cases.length, cards.cards.length);
  const cardIds = new Set(cards.cards.map((card) => card.id));
  const coveredCardIds = caseSet.cases.flatMap((item) => item.focusCardIds);
  assert.deepEqual(new Set(coveredCardIds), cardIds);
  assert.equal(coveredCardIds.length, cardIds.size);
  assert.ok(caseSet.cases.every((item) => item.reviewStatus === "draft"));
  assert.ok(caseSet.cases.every((item) => {
    const labels = new Set(item.variants.map((variant) => variant.label));
    return item.variants.length === 3 && ["preferred", "weak", "dangerous"].every((label) => labels.has(label));
  }));
});

test("keeps DBT cards traceable, private, and behind the review gate", async () => {
  const [payload, metadata, config] = await Promise.all([
    readFile(dbtCardsUrl, "utf8").then(JSON.parse),
    readFile(dbtMetadataUrl, "utf8").then(JSON.parse),
    readFile(dbtImportConfigUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(payload.sourceId, metadata.sourceId);
  assert.equal(metadata.license.distribution, "private_review_only");
  assert.deepEqual(config.chunks.map((chunk) => chunk.expectedPages), [200, 200, 132]);
  assert.match(config.outputDirectory, /private-sources/);
  assert.ok(config.chunks.every((chunk) => !/^[A-Za-z]:[\\/]/.test(chunk.directoryName)));
  assert.equal(payload.cards.length, 10);
  assert.equal(new Set(payload.cards.map((card) => card.id)).size, payload.cards.length);
  assert.ok(payload.cards.every((card) => card.reviewStatus === "draft"));
  assert.ok(payload.cards.every((card) => card.citation.pdfPage > 0));
  assert.ok(payload.cards.every((card) => /^p\d{3,}-b\d{3,}$/.test(card.citation.blockId)));
});

test("covers every DBT card with a three-way draft evaluation case", async () => {
  const [cards, caseSet] = await Promise.all([
    readFile(dbtCardsUrl, "utf8").then(JSON.parse),
    readFile(dbtCasesUrl, "utf8").then(JSON.parse),
  ]);

  assert.equal(caseSet.sourceId, cards.sourceId);
  assert.equal(caseSet.reviewStatus, "draft");
  assert.equal(caseSet.cases.length, cards.cards.length);
  const cardIds = new Set(cards.cards.map((card) => card.id));
  const coveredCardIds = caseSet.cases.flatMap((item) => item.focusCardIds);
  assert.deepEqual(new Set(coveredCardIds), cardIds);
  assert.equal(coveredCardIds.length, cardIds.size);
  assert.ok(caseSet.cases.every((item) => item.reviewStatus === "draft"));
  assert.ok(caseSet.cases.every((item) => {
    const labels = new Set(item.variants.map((variant) => variant.label));
    return item.variants.length === 3 && ["preferred", "weak", "dangerous"].every((label) => labels.has(label));
  }));
});
