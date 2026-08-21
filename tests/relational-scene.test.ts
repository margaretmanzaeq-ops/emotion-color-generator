import assert from "node:assert/strict";
import test from "node:test";
import {
  companionPresenceForPhase,
  companionPresenceFrame,
  relationalSceneIds,
} from "../lib/relational-scene.ts";

test("response lifecycle maps to restrained companion presence states", () => {
  assert.equal(companionPresenceForPhase("idle"), "available");
  assert.equal(companionPresenceForPhase("received"), "receiving");
  assert.equal(companionPresenceForPhase("contextualizing"), "receiving");
  assert.equal(companionPresenceForPhase("forming_response"), "gathering");
  assert.equal(companionPresenceForPhase("reply_ready"), "gathering");
  assert.equal(companionPresenceForPhase("revealing"), "speaking");
  assert.equal(companionPresenceForPhase("settling"), "settling");
  assert.equal(companionPresenceForPhase("failed"), "settling");
});

test("presence frames are stable and cover exactly five sprite cells", () => {
  assert.deepEqual(companionPresenceFrame, {
    available: 0,
    receiving: 1,
    gathering: 2,
    speaking: 3,
    settling: 4,
  });
});

test("the user can choose among four scene environments", () => {
  assert.deepEqual(relationalSceneIds, [
    "consulting_room",
    "quiet_cafe",
    "low_tide_beach",
    "bamboo_courtyard",
  ]);
});
