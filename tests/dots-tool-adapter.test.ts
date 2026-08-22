import assert from "node:assert/strict";
import test from "node:test";
import { dotsTheoryToolDefinition } from "../lib/dots-tool-adapter.ts";
import { modelGatewayHeaders } from "../lib/model-gateway.ts";
import { normalizeSingleDecisionArray } from "../lib/model-tool-arguments.ts";

const originalTool = {
  type: "function",
  function: {
    name: "select_theory_codes",
    description: "original",
    parameters: {
      type: "object",
      properties: {
        decisions: { type: "array", items: { type: "object" } },
        note: { type: "string" },
      },
      required: ["decisions"],
    },
  },
};

test("adapts Dots theory decisions to aligned primitive columns", () => {
  const adapted = dotsTheoryToolDefinition(originalTool);
  assert.notEqual(adapted, originalTool);
  const properties = adapted.function.parameters.properties as Record<string, unknown>;
  assert.equal(properties.decisions, undefined);
  assert.deepEqual(Object.keys(properties), [
    "clueIds",
    "decisionTypes",
    "codes",
    "confidences",
    "relations",
    "relationEvidence",
    "rationales",
    "note",
  ]);
  assert.deepEqual(adapted.function.parameters.required, [
    "clueIds",
    "decisionTypes",
    "codes",
    "confidences",
    "rationales",
  ]);
});

test("reconstructs multiple Dots decision columns without weakening decision validation", () => {
  const normalized = normalizeSingleDecisionArray({
    clueIds: ["clue-1", "clue-2"],
    decisionTypes: ["select", "abstain"],
    codes: ["3.05.00", ""],
    confidences: ["high", "medium"],
    relations: ["enacted", "enacted"],
    relationEvidence: ["", ""],
    rationales: ["候选定义与证据相符", "证据不足以区分候选"],
  });
  assert.deepEqual(normalized?.decisions, [{
    clueId: "clue-1",
    decision: "select",
    code: "3.05.00",
    confidence: "high",
    relation: "enacted",
    relationEvidence: "",
    rationale: "候选定义与证据相符",
  }, {
    clueId: "clue-2",
    decision: "abstain",
    code: "",
    confidence: "medium",
    relation: "enacted",
    relationEvidence: "",
    rationale: "证据不足以区分候选",
  }]);
});

test("does not reconstruct misaligned or invalid Dots columns", () => {
  const invalid = normalizeSingleDecisionArray({
    clueIds: ["clue-1", "clue-2"],
    decisionTypes: ["select"],
    codes: ["3.05.00", "3.05.01"],
    confidences: ["high", "medium"],
    relations: ["enacted", "enacted"],
    relationEvidence: ["", ""],
    rationales: ["理由 1", "理由 2"],
  });
  assert.equal(invalid?.decisions, undefined);
});

test("uses the existing enacted default when Dots omits optional relationship columns", () => {
  const normalized = normalizeSingleDecisionArray({
    clueIds: ["clue-1"],
    decisionTypes: ["select"],
    codes: ["3.05.00"],
    confidences: ["high"],
    rationales: ["证据与候选定义相符"],
  });
  assert.deepEqual(normalized?.decisions, [{
    clueId: "clue-1",
    decision: "select",
    code: "3.05.00",
    confidence: "high",
    relation: "enacted",
    relationEvidence: "",
    rationale: "证据与候选定义相符",
  }]);
});

test("uses the documented api-key header only for Dots", () => {
  assert.deepEqual(modelGatewayHeaders({
    provider: "custom",
    baseUrl: "https://note3-prev-api.askdiandian.com/v1",
    model: "dots3-note-prev",
    apiKey: "secret",
  }), {
    "content-type": "application/json",
    "api-key": "secret",
  });
  assert.deepEqual(modelGatewayHeaders({
    provider: "tokenhub",
    baseUrl: "https://tokenhub.tencentmaas.com/v1",
    model: "hy3",
    apiKey: "secret",
  }), {
    "content-type": "application/json",
    authorization: "Bearer secret",
  });
});
