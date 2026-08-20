import assert from "node:assert/strict";
import test from "node:test";
import {
  consultantWorkDirective,
  decideConsultantWork,
  defaultConsultantWorkBalance,
  sanitizeConsultantWorkBalance,
} from "../lib/consultant-work-balance.ts";

const state = {
  engagement: "open",
  consecutiveQuestions: 0,
  unresolvedLayers: ["4"],
};

const worksheet = {
  anchors: [{ connections: [{ status: "open" }] }],
};

test("default 60/40 balance keeps dialogue support ahead of worksheet gaps", () => {
  const decision = decideConsultantWork({
    balance: defaultConsultantWorkBalance,
    state,
    worksheet,
    intent: "continue",
  });
  assert.equal(decision.priority, "dialogue_support");
  assert.equal(decision.allowNewCodingProbe, false);
  assert.ok(decision.dialogueScore > decision.codingScore);
  assert.ok(decision.reasonCodes.includes("worksheet_open_is_evidence_state_only"));
});

test("weights are normalized and a 40/60 setting can permit a high-value coding clarification", () => {
  const balance = sanitizeConsultantWorkBalance({ dialogueWeight: 40, codingWeight: 60 });
  assert.deepEqual(balance, { version: 1, dialogueWeight: 0.4, codingWeight: 0.6 });
  const decision = decideConsultantWork({
    balance,
    state,
    worksheet,
    intent: "continue",
  });
  assert.equal(decision.priority, "coding_clarification");
  assert.equal(decision.allowNewCodingProbe, true);
});

test("correction, high burden and consecutive questions always protect dialogue", () => {
  for (const overrides of [
    { correction: true },
    { responseBurden: "high" },
    { recentQuestionTurns: 2 },
  ]) {
    const decision = decideConsultantWork({
      balance: { version: 1, dialogueWeight: 0.2, codingWeight: 0.8 },
      state,
      worksheet,
      intent: "continue",
      ...overrides,
    });
    assert.equal(decision.priority, "dialogue_support");
    assert.equal(decision.allowNewCodingProbe, false);
  }
});

test("the model-facing work directive exposes a priority but not numeric weights", () => {
  const directive = consultantWorkDirective(decideConsultantWork({
    state,
    worksheet,
    intent: "continue",
  }));
  assert.match(directive, /dialogue_support/);
  assert.match(directive, /worksheetCreatesAgenda/);
  assert.doesNotMatch(directive, /0\.6|0\.4|dialogueWeight|codingWeight/);
});
