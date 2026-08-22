import assert from "node:assert/strict";
import test from "node:test";
import {
  activeAtmosphereSignals,
  applyAtmosphereEvent,
  buildAtmosphereObservationPacket,
  createConversationAtmosphereState,
  dismissAtmosphereSignal,
  recordAtmosphereRequestDiagnostic,
} from "../lib/atmosphere-ui.ts";
import { createEmptyCanvas, entryByCode } from "../lib/emotion-canvas.ts";
import { createInvestigationWorksheet } from "../lib/investigation-worksheet.ts";
import type { AtmosphereEvent } from "../lib/atmosphere-observer-core.ts";

function event(overrides: Partial<AtmosphereEvent> = {}): AtmosphereEvent {
  return {
    schemaVersion: 1,
    eventId: "conversation-a:user-1:atmosphere:user_turn:v1",
    conversationId: "conversation-a",
    turnId: "user-1",
    turnNumber: 1,
    mode: "user_turn",
    createdAt: "2026-08-21T10:00:00.000Z",
    decision: "change",
    changeRelation: "shift",
    signals: [{
      id: "signal-worry",
      code: "3.05.02",
      label: "担心",
      layer: "3",
      hex: "#000000",
      metaphor: "测试时故意伪造的颜色",
      evidence: [{ turnId: "user-1", quote: "我有点担心" }],
      epistemicStatus: "direct",
      salience: "medium",
      normalizedWeight: 0.36,
    }],
    withdrawSignalIds: [],
    semanticField: {
      energy: "medium",
      clarity: "soft",
      pressure: "held",
      motionGesture: "hover",
      spatialTendency: "hold",
    },
    uncertaintyCode: "none",
    closureNodes: [],
    diagnostics: {
      requestId: "request-1",
      latencyMs: 800,
      toolCalls: 1,
      degraded: false,
      validationWarnings: [],
    },
    ...overrides,
  };
}

test("applies a verified event but re-reads color from the local codebook", () => {
  const next = applyAtmosphereEvent(createConversationAtmosphereState(), event());
  assert.equal(next.snapshot.primaryCode, "3.05.02");
  assert.equal(next.snapshot.primaryColor, entryByCode.get("3.05.02")?.hex);
  assert.notEqual(next.snapshot.primaryColor, "#000000");
  assert.deepEqual(next.activeSignalIds, ["signal-worry"]);
});

test("keeps the stable visual for hold and abstain events", () => {
  const changed = applyAtmosphereEvent(createConversationAtmosphereState(), event());
  const held = applyAtmosphereEvent(changed, event({
    eventId: "conversation-a:user-2:atmosphere:user_turn:v1",
    turnId: "user-2",
    turnNumber: 2,
    decision: "hold",
    signals: [],
  }));
  assert.deepEqual(held.snapshot, changed.snapshot);
  assert.equal(held.events.length, 2);
});

test("withdraws and locally dismisses signals without changing formal canvas state", () => {
  const changed = applyAtmosphereEvent(createConversationAtmosphereState(), event());
  const repaired = applyAtmosphereEvent(changed, event({
    eventId: "conversation-a:user-2:atmosphere:user_turn:v1",
    turnId: "user-2",
    turnNumber: 2,
    decision: "repair",
    changeRelation: "repair",
    signals: [],
    withdrawSignalIds: ["signal-worry"],
  }));
  assert.deepEqual(repaired.activeSignalIds, []);
  const dismissed = dismissAtmosphereSignal(changed, "signal-worry");
  assert.deepEqual(dismissed.activeSignalIds, []);
  assert.deepEqual(dismissed.dismissedSignalIds, ["signal-worry"]);
});

test("ignores stale or duplicate events", () => {
  const current = applyAtmosphereEvent(createConversationAtmosphereState(), event({ turnNumber: 4 }));
  assert.deepEqual(applyAtmosphereEvent(current, event({ turnNumber: 4 })), current);
  const stale = event({ eventId: "stale-event", turnId: "user-2", turnNumber: 2 });
  assert.deepEqual(applyAtmosphereEvent(current, stale), current);
});

test("builds closure packets without treating the control command as a user turn", () => {
  const recentEvents = Array.from({ length: 30 }, (_, index) => event({
    eventId: `event-${index}`,
    turnId: `user-${index}`,
    turnNumber: index + 1,
  }));
  const packet = buildAtmosphereObservationPacket({
    mode: "closure",
    conversationId: "conversation-a",
    turnId: "closure-1",
    turnNumber: 30,
    currentUserTurn: { content: "请整理并结束", sentAt: "2026-08-21T10:00:00.000Z" },
    conversationWindow: [{ id: "user-1", role: "user", content: "我有点担心" }],
    worksheet: createInvestigationWorksheet("conversation-a"),
    canvas: createEmptyCanvas(),
    recentEvents,
    closureSnapshot: { fullUserEvidence: [{ turnId: "user-1", quote: "我有点担心" }], finalCanvasRevision: 1 },
  });
  assert.equal(packet.currentUserTurn, undefined);
  assert.equal(packet.recentAtmosphereEvents.length, 24);
  assert.ok(packet.recentAtmosphereEvents[0].relativeWeight < packet.recentAtmosphereEvents.at(-1).relativeWeight);
  assert.equal(packet.recentAtmosphereEvents.at(-1).relativeWeight, 1);
  assert.equal(packet.mode, "closure");
});

test("retains older window signals while giving newer atmosphere a larger share", () => {
  const newerEntry = [...entryByCode.values()].find((entry) => entry.code !== "3.05.02");
  assert.ok(newerEntry);
  const first = applyAtmosphereEvent(createConversationAtmosphereState(), event({
    turnNumber: 1,
    signals: [{
      ...event().signals[0],
      id: "signal-old",
      normalizedWeight: 0.5,
    }],
  }));
  const next = applyAtmosphereEvent(first, event({
    eventId: "conversation-a:user-4:atmosphere:user_turn:v1",
    turnId: "user-4",
    turnNumber: 4,
    signals: [{
      ...event().signals[0],
      id: "signal-new",
      code: newerEntry.code,
      label: newerEntry.label,
      normalizedWeight: 0.5,
      evidence: [{ turnId: "user-4", quote: "这一轮出现了新的氛围" }],
    }],
  }));
  const visible = activeAtmosphereSignals(next);
  const older = visible.find((signal) => signal.id === "signal-old");
  const newer = visible.find((signal) => signal.id === "signal-new");
  assert.deepEqual(next.activeSignalIds, ["signal-old", "signal-new"]);
  assert.equal(next.events.length, 2);
  assert.ok(older);
  assert.ok(newer);
  assert.ok(older.normalizedWeight < newer.normalizedWeight);
});

test("records a degraded sidecar outcome without inventing an atmosphere event", () => {
  const state = recordAtmosphereRequestDiagnostic(createConversationAtmosphereState(), {
    eventId: "conversation-a:user-1:atmosphere:user_turn:v1",
    code: "atmosphere_observation_unavailable",
    degraded: true,
    latencyMs: 7001,
    recordedAt: "2026-08-21T10:00:07.001Z",
  });
  assert.equal(state.events.length, 0);
  assert.equal(state.snapshot.primaryCode, null);
  assert.equal(state.requestDiagnostics.at(-1)?.degraded, true);
  assert.equal(state.requestDiagnostics.at(-1)?.latencyMs, 7001);
});
