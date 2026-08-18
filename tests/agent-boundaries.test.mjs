import assert from "node:assert/strict";
import test from "node:test";
import { routeTurnMaterial } from "../lib/material-routing.ts";
import {
  detectExplicitSafetySignal,
  safetyResponse,
} from "../lib/safety-state.ts";
import {
  createRelationalProcessState,
  expireRelationalHypotheses,
} from "../lib/relationship-process.ts";

test("routes product and ordinary practical material away from emotion coding", () => {
  assert.equal(routeTurnMaterial({ text: "测试机器人接口，为什么返回 500？", mode: "assessment" }).primary, "system_error");
  assert.equal(routeTurnMaterial({ text: "我明天去吃饭，应该选哪家？", mode: "assessment" }).codingEligible, false);
  assert.equal(routeTurnMaterial({ text: "我因为这件事很委屈，也不敢再和他联系", mode: "assessment" }).codingEligible, true);
});

test("keeps roleplay content separate from the user's emotion canvas", () => {
  const route = routeTurnMaterial({ text: "我很害怕这个角色接下来会怎么做", mode: "roleplay" });
  assert.equal(route.primary, "roleplay");
  assert.equal(route.codingEligible, false);
});

test("prioritizes explicit safety signals and does not diagnose", () => {
  assert.equal(detectExplicitSafetySignal("我已经准备好了，今晚就结束生命").level, "imminent");
  assert.equal(detectExplicitSafetySignal("最近几天几乎没睡，也分不清现实").level, "monitor");
  assert.match(safetyResponse("imminent", "zh-CN").join("\n"), /120|110/);
  assert.match(safetyResponse("monitor").join("\n"), /不能据此诊断/);
});

test("expires relational hypotheses instead of treating them as permanent labels", () => {
  const state = {
    ...createRelationalProcessState(),
    hypotheses: [{
      id: "old",
      kind: "response_pull",
      responsePull: "agree",
      evidence: "用户要求我证明他的判断",
      confidence: "low",
      status: "tentative",
      expiresAfterTurn: 2,
    }],
  };
  assert.equal(expireRelationalHypotheses(state, 3).hypotheses.length, 0);
});
