import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const manualUrl = new URL("../knowledge/ontology/manuals/emotion_layers_codebook_v0.1.md", import.meta.url);
const compositionUrl = new URL("../knowledge/ontology/manuals/emotion_layers_composition_rules_v0.1.md", import.meta.url);
const ontologyReadmeUrl = new URL("../knowledge/ontology/README.md", import.meta.url);
const sourceIndexUrl = new URL("../knowledge/ontology/sources/downloaded_papers.md", import.meta.url);
const colorGeneratorUrl = new URL("../scripts/generate-emotion-color-codebook.mjs", import.meta.url);
const ontologyGeneratorUrl = new URL("../scripts/generate-emotion-ontology.mjs", import.meta.url);
const colorCodebookUrl = new URL("../app/color-codebook.json", import.meta.url);
const ontologyUrl = new URL("../app/emotion-ontology.json", import.meta.url);
const gitignoreUrl = new URL("../.gitignore", import.meta.url);

function manualEntries(markdown) {
  return [...markdown.matchAll(/^\|\s*`(\d\.\d{2}\.\d{2})`\s*\|\s*([^|]+?)\s*\|/gm)]
    .map((match) => ({ code: match[1], label: match[2].trim() }));
}

test("keeps the authored emotion ontology separate from dialogue knowledge", async () => {
  const [manual, composition, readme, sourceIndex, gitignore] = await Promise.all([
    readFile(manualUrl, "utf8"),
    readFile(compositionUrl, "utf8"),
    readFile(ontologyReadmeUrl, "utf8"),
    readFile(sourceIndexUrl, "utf8"),
    readFile(gitignoreUrl, "utf8"),
  ]);

  assert.equal(manualEntries(manual).length, 173);
  assert.match(composition, /编号组合原则/);
  assert.match(readme, /不决定 AI 下一轮如何回应/);
  assert.match(sourceIndex, /没有复制到 `knowledge\/ontology\/`/);
  assert.match(gitignore, /\/knowledge\/ontology\/private-sources\//);
});

test("generates the runtime ontology without an external research path", async () => {
  const [manual, colorGenerator, ontologyGenerator, colorPayload, ontology] = await Promise.all([
    readFile(manualUrl, "utf8"),
    readFile(colorGeneratorUrl, "utf8"),
    readFile(ontologyGeneratorUrl, "utf8"),
    readFile(colorCodebookUrl, "utf8").then(JSON.parse),
    readFile(ontologyUrl, "utf8").then(JSON.parse),
  ]);

  assert.doesNotMatch(colorGenerator, /research[\\/]literature/);
  assert.doesNotMatch(ontologyGenerator, /EMOTION_THEORY_SOURCE|research[\\/]literature/);
  const entries = manualEntries(manual);
  assert.equal(colorPayload.entries.length, entries.length);
  assert.equal(ontology.entries.length, entries.length);
  assert.deepEqual(
    colorPayload.entries.map(({ code, label }) => ({ code, label })),
    entries,
  );
  assert.deepEqual(
    ontology.entries.map(({ code, label, hex }) => ({ code, label, hex })),
    colorPayload.entries.map(({ code, label, hex }) => ({ code, label, hex })),
  );
  assert.equal(
    ontology.generatedFrom.manual,
    "knowledge/ontology/manuals/emotion_layers_codebook_v0.1.md",
  );
});
