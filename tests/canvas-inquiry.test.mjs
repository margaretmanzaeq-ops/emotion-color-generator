import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("keeps a challenged canvas record in the same conversation instead of editing evidence", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /function beginCanvasInquiry/);
  assert.doesNotMatch(page, /setMode\(/);
  assert.match(page, /setCanvasInquiry\(sameInquiry \? canvasInquiry : createCanvasInquiry/);
  assert.match(page, /canvasInquiry: runtimeCanvasInquiry/);
  assert.match(page, /正在讨论/);
  assert.match(page, /function updateCanvasFromInquiry\(trigger: "agreement" \| "user_end"/);
  assert.match(page, /结束并更新画布/);
  assert.match(page, /hideUserMessage: true/);
  assert.match(page, /skipWorksheetUpdate: true/);
  assert.match(page, /automaticCanvasUpdatesRef\.current\.add/);
  assert.match(page, /canvasInquiryUpdateRunnerRef\.current\("agreement"\)/);
  assert.doesNotMatch(page, /function saveCanvasItemCorrection/);
  assert.doesNotMatch(page, /userNote: note|evidence: note/);
});

test("sanitizes inquiry evidence from the formal canvas and exposes only a focused model contract", async () => {
  const source = await readFile(new URL("../lib/canvas-inquiry.ts", import.meta.url), "utf8");
  assert.match(source, /const item = currentCanvasItem\(canvas, layer, raw\.code\)/);
  assert.match(source, /evidenceQuotes: item\.evidenceQuotes\.slice/);
  assert.match(source, /rationale: item\.rationale/);
  assert.match(source, /continuity: "same_conversation"/);
  assert.match(source, /worksheetGapsCreateAgenda: false/);
  assert.match(source, /unrelatedCodingProbes: false/);
  assert.match(source, /must_signal_in_same_turn_before_opening_another_topic/);
  assert.match(source, /do_not_ask_an_unrelated_followup_question/);
  assert.match(source, /canvasUpdateAfterValidatedConsensus: "automatic"/);
  assert.match(source, /userEndingDiscussionTriggersUpdate: true/);
  assert.match(source, /canvasUpdateRequiresUserAction: false/);
  assert.match(source, /raw\.status === "updating"[\s\S]*\? "open"/);
});

test("automatically updates only after a validated inquiry agreement", async () => {
  const route = await readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8");
  assert.match(route, /name: "mark_canvas_inquiry_ready"/);
  assert.match(route, /sanitizeCanvasInquiry\(payload\.canvasInquiry, initialCanvas\)/);
  assert.match(route, /evidenceAppearsInUserMessages\(quote, evidenceMessages\)/);
  assert.match(route, /canvas: currentCanvas/);
  assert.match(route, /actions: \["auto_update_canvas"\]/);
  assert.match(route, /tell_user_current_understanding_while_canvas_updates_automatically/);
  assert.match(route, /页面将自动在旧画布基础上更新/);
  assert.doesNotMatch(route, /wait_for_canvas_update_choice/);
  assert.match(route, /phase: "canvas_inquiry_ready"/);
});

test("persists inquiry focus and marks earlier canvas messages when a new canvas is shown", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /moodlens-local-workspace-v11/);
  assert.match(page, /canvasInquiry: sanitizeCanvasInquiry\(raw\.canvasInquiry, canvas\)/);
  assert.match(page, /canvasVersionStatus: "outdated" as const/);
  assert.match(page, /canvasVersionStatus: "current"/);
  assert.match(page, /已有新版/);
});
