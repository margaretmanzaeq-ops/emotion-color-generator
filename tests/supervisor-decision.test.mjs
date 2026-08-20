import assert from "node:assert/strict";
import test from "node:test";
import {
  sanitizeSupervisorDecision,
  supervisionDirectivePrompt,
} from "../lib/supervisor-decision.ts";

function decision(value, scope = "advisory", constraints = []) {
  return sanitizeSupervisorDecision({
    scope,
    decision: value,
    reasonCodes: ["test"],
    evidenceQuotes: ["用户原话"],
    reflection: {
      missedEvidence: [],
      alternativeViews: [],
      interactionRisks: [],
      nextMoveOptions: ["保留用户主动权"],
    },
    constraints,
    validForTurnNumber: 3,
  });
}

test("sanitizes all five supervisor decisions", () => {
  for (const value of ["allow", "ask_user", "proceed_limited", "decline"]) {
    assert.equal(decision(value).decision, value);
  }
  assert.equal(decision("takeover", "critical").decision, "takeover");
});

test("only whitelisted constraints survive and constraints become binding", () => {
  const result = decision("proceed_limited", "advisory", ["no_diagnosis", "rewrite_persona"]);
  assert.deepEqual(result.constraints, ["no_diagnosis"]);
  assert.equal(result.scope, "binding");
});

test("invalid takeover combinations cannot enter critical flow", () => {
  assert.equal(decision("takeover", "advisory").decision, "decline");
  assert.equal(decision("allow", "critical").scope, "binding");
});

test("a directive is visible only on its exact target turn", () => {
  const value = decision("proceed_limited", "binding", ["no_question"]);
  assert.match(supervisionDirectivePrompt(value, 3), /no_question/);
  assert.equal(supervisionDirectivePrompt(value, 4), "");
});
