import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  atmosphereTools,
  createAtmosphereAbstainEvent,
  createAtmosphereCodebook,
  lookupAtmosphereCodebook,
  normalizeAtmosphereEvent,
  parseAtmosphereToolArguments,
  sanitizeAtmosphereObservationPacket,
} from "../lib/atmosphere-observer-core.ts";

const ontology = JSON.parse(await readFile(new URL("../app/emotion-ontology.json", import.meta.url), "utf8"));
const codebook = createAtmosphereCodebook(ontology.entries);
const theory = { version: ontology.version, contentHash: "test-content-hash" };

test("accepts standard and provider-wrapped atmosphere tool arguments", () => {
  const standard = { evidenceQuotes: ["我有点担心"], layers: ["3"], limit: 6 };
  assert.deepEqual(
    parseAtmosphereToolArguments(JSON.stringify(standard), "lookup_atmosphere_codebook"),
    standard,
  );
  assert.deepEqual(
    parseAtmosphereToolArguments(JSON.stringify({
      tool: "lookup_atmosphere_codebook",
      arguments: standard,
    }), "lookup_atmosphere_codebook"),
    standard,
  );
  const mismatched = { tool: "emit_atmosphere_event", arguments: standard };
  assert.deepEqual(
    parseAtmosphereToolArguments(JSON.stringify(mismatched), "lookup_atmosphere_codebook"),
    mismatched,
  );
});

function emptyCanvas() {
  return { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] };
}

function packetValue(overrides = {}) {
  const currentText = overrides.currentText ?? "我也说不清为什么，感觉有些模糊。";
  return {
    schemaVersion: 1,
    eventId: "conversation-a:user-2:atmosphere:v1",
    mode: "user_turn",
    conversationId: "conversation-a",
    turnId: "user-2",
    turnNumber: 2,
    occurredAt: "2026-08-21T10:00:00.000Z",
    currentUserTurn: { content: currentText, sentAt: "2026-08-21T10:00:00.000Z" },
    conversationWindow: [
      { id: "user-1", role: "user", content: "这两天我总是在反复想那件事。" },
      { id: "assistant-1", role: "assistant", content: "你愿意从最近一次说起吗？" },
      { id: "user-2", role: "user", content: currentText },
    ],
    evidenceSnapshot: {
      activeEvidence: [{
        id: "evidence-2",
        turnId: "user-2",
        turnNumber: 2,
        quote: currentText,
        kind: overrides.kind ?? "new",
        layers: ["1"],
      }],
      candidateCodes: [{ evidenceId: "evidence-2", layer: "1", code: "1.03.02", status: "candidate" }],
      formalCodes: [],
      rejectedEvidenceIds: [],
      supersededEvidenceIds: [],
      theoryVersion: ontology.version,
      theoryContentHash: "test-content-hash",
    },
    canvasSnapshot: emptyCanvas(),
    recentAtmosphereEvents: overrides.recentAtmosphereEvents ?? [],
  };
}

function packet(overrides = {}) {
  const sanitized = sanitizeAtmosphereObservationPacket(packetValue(overrides), codebook, theory);
  assert.ok(sanitized);
  return sanitized;
}

test("defines an isolated two-tool atmosphere contract", () => {
  assert.deepEqual(
    atmosphereTools.map((tool) => tool.function.name),
    ["lookup_atmosphere_codebook", "emit_atmosphere_event"],
  );
  assert.doesNotMatch(JSON.stringify(atmosphereTools), /chat|supervision|worksheet_update|canvas_change/i);
});

test("sanitizes one conversation packet and keeps assistant text out of evidence authority", () => {
  const sanitized = packet();
  assert.equal(sanitized.conversationId, "conversation-a");
  assert.equal(sanitized.currentUserTurn.content, "我也说不清为什么，感觉有些模糊。");
  assert.equal(sanitized.conversationWindow.length, 3);

  const invalid = sanitizeAtmosphereObservationPacket({ mode: "user_turn" }, codebook, theory);
  assert.equal(invalid, null);
});

test("queries only from verifiable user evidence and never returns hex to the model", () => {
  const current = packet();
  const result = lookupAtmosphereCodebook(
    current,
    { evidenceQuotes: ["说不清为什么"], layers: ["1"], limit: 4 },
    (layer) => [...codebook.values()].filter((entry) => entry.layer === layer && entry.code === "1.03.02"),
  );
  assert.equal(result.ok, true);
  assert.equal(result.candidates[0].code, "1.03.02");
  assert.equal("hex" in result.candidates[0], false);

  const fabricated = lookupAtmosphereCodebook(
    current,
    { evidenceQuotes: ["这句话从未出现"], layers: ["1"], limit: 4 },
    () => [],
  );
  assert.equal(fabricated.ok, false);
  assert.equal(fabricated.code, "unverifiable_evidence");
});

test("normalizes a grounded signal and fills fixed color on the server side", () => {
  const current = packet();
  const event = normalizeAtmosphereEvent(current, {
    decision: "change",
    changeRelation: "shift",
    signals: [{
      code: "1.03.02",
      evidence: [{ turnId: "user-2", quote: "说不清为什么" }],
      epistemicStatus: "direct",
      salience: "medium",
    }],
    withdrawSignalIds: [],
    semanticField: {
      energy: "medium",
      clarity: "diffuse",
      pressure: "held",
      motionGesture: "hover",
      spatialTendency: "hold",
    },
    uncertaintyCode: "none",
    closureNodes: [],
  }, codebook, new Set(["1.03.02"]), { requestId: "request-1" });

  assert.equal(event.decision, "change");
  assert.equal(event.signals.length, 1);
  assert.equal(event.signals[0].hex, codebook.get("1.03.02").hex);
  assert.equal(event.signals[0].normalizedWeight, 0.36);
  assert.equal(event.diagnostics.validationWarnings.length, 0);
});

test("rejects fabricated quotes and unsupported formal claims", () => {
  const current = packet();
  const fabricated = normalizeAtmosphereEvent(current, {
    decision: "change",
    changeRelation: "shift",
    signals: [{
      code: "1.03.02",
      evidence: [{ turnId: "user-2", quote: "并不存在的原话" }],
      epistemicStatus: "direct",
      salience: "high",
    }],
    withdrawSignalIds: [],
    semanticField: {},
    uncertaintyCode: "none",
    closureNodes: [],
  }, codebook, new Set(["1.03.02"]), { requestId: "request-2" });
  assert.equal(fabricated.decision, "abstain");
  assert.equal(fabricated.signals.length, 0);
  assert.match(fabricated.diagnostics.validationWarnings.join("\n"), /unverifiable_evidence/);

  const unsupportedFormal = normalizeAtmosphereEvent(current, {
    decision: "change",
    changeRelation: "continue",
    signals: [{
      code: "1.03.02",
      evidence: [{ turnId: "user-2", quote: "感觉有些模糊" }],
      epistemicStatus: "formal",
      salience: "medium",
    }],
    withdrawSignalIds: [],
    semanticField: {},
    uncertaintyCode: "none",
    closureNodes: [],
  }, codebook, new Set(["1.03.02"]), { requestId: "request-3" });
  assert.equal(unsupportedFormal.decision, "abstain");
  assert.match(unsupportedFormal.diagnostics.validationWarnings.join("\n"), /formal_status_not_supported/);
});

test("allows a correction turn to withdraw only known atmosphere signals", () => {
  const previousSignal = {
    id: "atmosphere-signal-old",
    code: "1.03.02",
    epistemicStatus: "tentative",
  };
  const current = packet({
    currentText: "不对，不是这个意思，先不要这样理解。",
    kind: "correction",
    recentAtmosphereEvents: [{
      eventId: "old-event",
      turnId: "user-1",
      turnNumber: 1,
      decision: "change",
      changeRelation: "shift",
      relativeWeight: 0.78,
      signals: [previousSignal],
    }],
  });
  const event = normalizeAtmosphereEvent(current, {
    decision: "repair",
    changeRelation: "repair",
    signals: [],
    withdrawSignalIds: [previousSignal.id, "unknown-signal"],
    semanticField: {
      energy: "low",
      clarity: "soft",
      pressure: "held",
      motionGesture: "still",
      spatialTendency: "hold",
    },
    uncertaintyCode: "correction_pending",
    closureNodes: [],
  }, codebook, new Set(), { requestId: "request-4" });

  assert.equal(event.decision, "repair");
  assert.deepEqual(event.withdrawSignalIds, [previousSignal.id]);
});

test("creates deterministic abstention without consulting another agent", () => {
  const current = packet({ currentText: "请整理当前六层画布并结束。" });
  const event = createAtmosphereAbstainEvent(current, "control_turn", {
    requestId: "request-5",
    degraded: false,
  });
  assert.equal(event.decision, "abstain");
  assert.equal(event.uncertaintyCode, "control_turn");
  assert.equal(event.signals.length, 0);
});

test("keeps the route and gateway isolated from every existing agent deployment", async () => {
  const [route, gateway, settingsRoute, localStore] = await Promise.all([
    readFile(new URL("../app/api/atmosphere-observation/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/atmosphere-model-gateway.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/atmosphere-gateway/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/local-atmosphere-gateway-store.ts", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(route, /\/api\/(?:chat|worksheet|supervision)/);
  assert.doesNotMatch(route, /runConversationTurn|reviewInBackground|SupervisionCheckpoint/);
  assert.match(gateway, /ATMOSPHERE_API_KEY/);
  assert.match(gateway, /ATMOSPHERE_BASE_URL/);
  assert.match(gateway, /ATMOSPHERE_MODEL/);
  assert.doesNotMatch(gateway, /MODEL_API_KEY|CONSULTANT_|SUPERVISOR_|DEEPSEEK_/);
  assert.match(settingsRoute, /atmosphere-gateway\.local\.json|localAtmosphereGatewayFilePath/);
  assert.match(localStore, /LOCAL_ATMOSPHERE_GATEWAY_FILENAME/);
  assert.doesNotMatch(localStore, /MODEL_API_KEY|CONSULTANT_|SUPERVISOR_|DEEPSEEK_/);
});
