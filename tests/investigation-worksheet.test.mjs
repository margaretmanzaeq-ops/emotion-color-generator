import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("consultant and worksheet share one complete radial theory snapshot", async () => {
  const [theory, worksheet, skill, ontology] = await Promise.all([
    readFile(new URL("../lib/emotion-theory.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/investigation-worksheet.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/consultant-skill.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/emotion-ontology.json", import.meta.url), "utf8").then(JSON.parse),
  ]);
  assert.equal(ontology.entries.length, 173);
  assert.match(theory, /radial_evidence_graph/);
  assert.match(theory, /compositionRules/);
  assert.match(theory, /contentHash/);
  assert.match(theory, /另外五层/);
  assert.match(worksheet, /connections/);
  assert.match(worksheet, /status: "candidate"/);
  assert.match(skill, /emotionTheoryFoundationPrompt/);
  assert.doesNotMatch(skill, /internalUnderstanding/);
});

test("worksheet contract preserves evidence and does not expose advice fields", async () => {
  const source = await readFile(new URL("../app/api/worksheet/route.ts", import.meta.url), "utf8");
  assert.match(source, /submit_worksheet_update/);
  assert.match(source, /evidencedLayers/);
  assert.match(source, /declinedLayers/);
  assert.match(source, /candidateCodes/);
  assert.match(source, /SUPERVISOR_API_KEY/);
  assert.doesNotMatch(source, /suggestedQuestion|nextTask|recommendation/);
  assert.doesNotMatch(source, /submit_supervision_review/);
});

test("consultant route uses the worksheet only as an external two-turn snapshot", async () => {
  const [route, page, canvas] = await Promise.all([
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/emotion-canvas.ts", import.meta.url), "utf8"),
  ]);
  assert.match(route, /investigationWorksheetPrompt/);
  assert.match(route, /turnNumber % 2 !== 0/);
  assert.doesNotMatch(route, /internalUnderstandingPrompt/);
  assert.doesNotMatch(route, /updateInternalUnderstandingState/);
  assert.match(page, /updateInvestigationWorksheetViaApi/);
  assert.match(page, /nextTurn % 2 === 0/);
  assert.doesNotMatch(canvas, /InternalUnderstandingState/);
});

test("completion hands worksheet evidence to the formal theory selector", async () => {
  const route = await readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8");
  assert.match(route, /worksheetCompletionTheoryClues/);
  assert.match(route, /worksheet_completion_handoff_v1/);
  assert.match(route, /工作表内容不会直接成为画布事实/);
  assert.match(route, /pendingTheoryClues\.set\(clue\.id, clue\)/);
  assert.match(route, /select_theory_codes/);
  assert.match(route, /const attemptProfiles = forcedTheoryDecision/);
  assert.match(route, /forced_tool_content_json_recovery_v1/);
  assert.match(route, /focusedTheoryDecisionToolDefinition/);
  assert.match(route, /isDotsModelGateway/);
  assert.match(route, /dotsTheoryToolDefinition/);
  assert.match(route, /const requestTools = focusedTools\.map/);
  assert.match(route, /profile\.compactSchema \? compactToolDefinition\(tool\) : tool/);
  assert.match(route, /forcedToolArgumentFailure/);
  assert.match(route, /tool_arguments_invalid_json/);
  assert.doesNotMatch(route, /继续追问新增价值很低/);
});
