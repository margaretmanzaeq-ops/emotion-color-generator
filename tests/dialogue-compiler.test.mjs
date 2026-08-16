import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const runtimeUrl = new URL("../app/dialogue-knowledge.json", import.meta.url);
const coreUrl = new URL("../knowledge/dialogue/core/dialogue-core.json", import.meta.url);
const compilerUrl = new URL("../scripts/compile-dialogue-knowledge.mjs", import.meta.url);

test("keeps runtime dialogue knowledge on the approved-only channel", async () => {
  const [runtime, core, compiler] = await Promise.all([
    readFile(runtimeUrl, "utf8").then(JSON.parse),
    readFile(coreUrl, "utf8").then(JSON.parse),
    readFile(compilerUrl, "utf8"),
  ]);

  assert.equal(runtime.compilation.gate, "approved-only");
  assert.equal(runtime.compilation.channel, "runtime");
  assert.equal(runtime.compilation.runtimeEligible, true);
  assert.deepEqual(runtime.principles, core.principles);
  assert.deepEqual(runtime.moves, core.moves);
  assert.match(compiler, /work\/dialogue-knowledge-test\.json/);
  assert.doesNotMatch(compiler, /app[\\/]dialogue-knowledge-test\.json/);
});

test("does not treat a test-only compilation as a runtime release", async () => {
  const runtime = JSON.parse(await readFile(runtimeUrl, "utf8"));
  assert.equal(runtime.compilation.approvedRuleCount, 0);
  assert.deepEqual(runtime.professionalRules, []);
});
