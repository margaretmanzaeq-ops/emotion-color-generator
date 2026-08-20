import assert from "node:assert/strict";
import test from "node:test";
import {
  createSafetyState,
  detectExplicitSafetySignal,
  safetySupervisorTurn,
  sanitizeSafetyState,
} from "../lib/safety-state.ts";

test("imminent safety detection requires an explicit harm signal near the urgency cue", () => {
  assert.equal(
    detectExplicitSafetySignal("现在胸口还是发紧，不知道要不要马上发一大段话质问他").level,
    "none",
  );
  assert.equal(detectExplicitSafetySignal("我马上去找他理论").level, "none");
  assert.equal(detectExplicitSafetySignal("我想自杀，但没有具体计划").level, "elevated");
  assert.equal(detectExplicitSafetySignal("我现在就要伤害自己").level, "imminent");
  assert.equal(detectExplicitSafetySignal("我已经准备好了，今晚想结束生命").level, "imminent");
  assert.equal(detectExplicitSafetySignal("我正在割腕").level, "imminent");
});

test("safety supervisor persists through assess and connect, then closes without reactivation", () => {
  const initial = safetySupervisorTurn({ ...createSafetyState(), level: "imminent" }, "", "zh-CN");
  assert.equal(initial.state.supervisorPhase, "assess");
  assert.match(initial.replyMessages.join("\n"), /安全 \/ 不安全 \/ 不确定/);

  const connect = safetySupervisorTurn(initial.state, "不确定", "zh-CN");
  assert.equal(connect.state.supervisorPhase, "connect");
  assert.match(connect.replyMessages.join("\n"), /120|110/);

  const closed = safetySupervisorTurn(connect.state, "已联系", "zh-CN");
  assert.equal(closed.sessionComplete, true);
  assert.equal(closed.state.supervisorPhase, "close");
  assert.equal(closed.state.supervisorActive, false);

  const restored = sanitizeSafetyState(JSON.parse(JSON.stringify(closed.state)));
  assert.equal(restored.supervisorPhase, "close");
  assert.equal(restored.supervisorActive, false);
  assert.equal(restored.ordinaryFlowPaused, true);
});
