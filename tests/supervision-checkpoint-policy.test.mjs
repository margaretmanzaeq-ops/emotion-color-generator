import assert from "node:assert/strict";
import test from "node:test";
import { decideSupervisionCheckpointSave } from "../lib/supervision-checkpoint-policy.ts";

const checkpoint = (conversationId, turn, version = 1) => ({
  conversationId,
  reviewedThroughTurnNumber: turn,
  reviewedContextVersion: version,
});

test("accepts only a newer checkpoint for the same conversation and latest started turn", () => {
  assert.equal(decideSupervisionCheckpointSave({
    candidate: checkpoint("a", 3, 2), current: checkpoint("a", 3, 1), conversationId: "a", latestStartedTurnNumber: 3,
  }), "saved");
  assert.equal(decideSupervisionCheckpointSave({
    candidate: checkpoint("b", 3), current: null, conversationId: "a", latestStartedTurnNumber: 3,
  }), "cross_conversation");
  assert.equal(decideSupervisionCheckpointSave({
    candidate: checkpoint("a", 3), current: null, conversationId: "a", latestStartedTurnNumber: 4,
  }), "turn_started");
  assert.equal(decideSupervisionCheckpointSave({
    candidate: checkpoint("a", 3, 1), current: checkpoint("a", 3, 2), conversationId: "a", latestStartedTurnNumber: 3,
  }), "older_version");
});
