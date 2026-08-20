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
  assert.match(page, /更新画布/);
  assert.match(page, /继续讨论/);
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
  assert.match(source, /canvasUpdateRequiresUserAction: true/);
});

test("lets the consultant signal inquiry readiness without changing the canvas", async () => {
  const route = await readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8");
  assert.match(route, /name: "mark_canvas_inquiry_ready"/);
  assert.match(route, /sanitizeCanvasInquiry\(payload\.canvasInquiry, initialCanvas\)/);
  assert.match(route, /evidenceAppearsInUserMessages\(quote, evidenceMessages\)/);
  assert.match(route, /canvas: currentCanvas/);
  assert.match(route, /actions: \["update_canvas", "continue_inquiry"\]/);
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
