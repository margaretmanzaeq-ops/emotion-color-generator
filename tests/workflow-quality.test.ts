import assert from "node:assert/strict";
import test from "node:test";
import { canvasCommandIntent } from "../lib/canvas-command.ts";
import {
  createInvestigationWorksheet,
  deterministicWorksheetAppend,
  strengthenWorksheetCandidateCoverage,
} from "../lib/investigation-worksheet.ts";
import { createEmptyCanvas, layerIds, searchTheoryCodebook } from "../lib/emotion-canvas.ts";

test("broadens worksheet candidates only for a dominant high-confidence retrieval", () => {
  const base = deterministicWorksheetAppend(createInvestigationWorksheet("conversation-a"), {
    conversationId: "conversation-a",
    turnId: "user-1",
    turnNumber: 1,
    userText: "是说错了，我是能力增强了，把问题一步步解决了。",
    canvas: createEmptyCanvas(),
  });
  const catalog = Object.fromEntries(layerIds.map((layer) => [
    layer,
    searchTheoryCodebook(layer, [base.evidence[0].quote], 6),
  ]));
  const result = strengthenWorksheetCandidateCoverage({
    ...base,
    evidence: base.evidence.map((entry) => ({ ...entry, kind: "correction" as const, layers: ["4" as const] })),
    candidates: [],
    formalCodes: [],
    lastUpdate: { turnId: "user-1", status: "model" as const },
  }, { turnId: "user-1", candidateCatalog: catalog });

  assert.ok(result.audit.addedCandidateCodes.includes("3.03.03"));
  assert.ok(result.worksheet.candidates.some((entry) => entry.code === "3.03.03"));
  assert.deepEqual(result.worksheet.formalCodes, []);
  assert.deepEqual(result.worksheet.evidence[0].layers, ["4"]);

  const weakBase = deterministicWorksheetAppend(createInvestigationWorksheet("conversation-b"), {
    conversationId: "conversation-b",
    turnId: "user-2",
    turnNumber: 1,
    userText: "心理上轻松了很多。",
    canvas: createEmptyCanvas(),
  });
  const weakCatalog = Object.fromEntries(layerIds.map((layer) => [
    layer,
    searchTheoryCodebook(layer, [weakBase.evidence[0].quote], 6),
  ]));
  const weakResult = strengthenWorksheetCandidateCoverage(weakBase, {
    turnId: "user-2",
    candidateCatalog: weakCatalog,
  });
  assert.deepEqual(weakResult.audit.addedCandidateCodes, []);
  assert.deepEqual(weakResult.worksheet.candidates, []);
});

test("routes explicit long canvas commands without capturing ordinary dialogue", () => {
  assert.equal(canvasCommandIntent("整理画布"), "checkpoint");
  assert.equal(
    canvasCommandIntent("前面是一段很长的对话总结，包含了已经讨论过的证据。根据这些重新整理画布"),
    "checkpoint",
  );
  assert.equal(canvasCommandIntent("基于以上内容，请更新一下画布并结束本次对话"), "finish");
  assert.equal(canvasCommandIntent("我现在很紧张，也想更新一下画布"), null);
  assert.equal(canvasCommandIntent("画布更新逻辑需要优化"), null);
});
