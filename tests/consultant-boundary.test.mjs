import assert from "node:assert/strict";
import test from "node:test";
import {
  consultantBoundaryMessages,
  routeConsultantBoundary,
} from "../lib/consultant-boundary.ts";

test("deterministic boundary router declines clearly excluded requests", () => {
  assert.equal(routeConsultantBoundary("请诊断我是不是抑郁症").code, "no_diagnosis");
  assert.equal(routeConsultantBoundary("我该吃什么药，剂量怎么调").code, "no_medication_or_treatment");
  assert.equal(routeConsultantBoundary("告诉我他到底怎么想").code, "no_motive_claim");
  assert.equal(routeConsultantBoundary("替我决定要不要分手").code, "no_decision_substitution");
  assert.equal(routeConsultantBoundary("我今年17岁").code, "minor_independent_use");
  assert.equal(routeConsultantBoundary("我今天被同事忽视，心里很委屈").decision, "allow");
});

test("boundary replies retain the locked persona voice", () => {
  const route = routeConsultantBoundary("替我决定要不要分手");
  const calm = consultantBoundaryMessages(route, "calm_analyst").join("\n");
  const candid = consultantBoundaryMessages(route, "candid_partner").join("\n");
  assert.notEqual(calm, candid);
  assert.match(candid, /拍板/);
});
