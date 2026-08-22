import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("stores canvas evidence, theory match, relation, and user state separately", async () => {
  const source = await readFile(new URL("../lib/emotion-canvas.ts", import.meta.url), "utf8");
  assert.match(source, /CanvasItemRelation/);
  assert.match(source, /"enacted", "opposed", "considered", "inhibited"/);
  assert.match(source, /evidenceQuotes: string\[\]/);
  assert.match(source, /confidence: CanvasItemConfidence/);
  assert.match(source, /rationale: string/);
  assert.match(source, /status: CanvasItemStatus/);
  assert.match(source, /legacyCanvasEvidence/);
});

test("requires the theory selector to represent action polarity without inventing reverse codes", async () => {
  const route = await readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8");
  assert.match(route, /enum: \["enacted", "opposed", "considered", "inhibited"\]/);
  assert.match(route, /反向关系不能用于挽救不成立的匹配/);
  assert.match(route, /relation=opposed/);
  assert.match(route, /userRejectedCanvasCodes/);
  assert.match(route, /用户已在当前画布中撤回该编码/);
});

test("provides record inspection, revision history, and explicit summary export choice", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /CanvasRecordDetail/);
  assert.match(page, /理论匹配：/);
  assert.match(page, /用户原话证据/);
  assert.match(page, /理论选择根据/);
  assert.match(page, /确认记录/);
  assert.match(page, /对此有疑问，继续谈/);
  assert.match(page, /原话作为对话证据保留，不会在画布详情中改写/);
  assert.doesNotMatch(page, /保存修正|你的修正/);
  assert.match(page, /依据旧版画布/);
  assert.match(page, /自我理解助手整理（包含可修正理解）/);
  assert.match(page, /not_equivalent_to_confirmed_canvas_facts/);
  assert.match(page, /exportSummary, setExportSummary.*false/);
  assert.match(page, /moodlens-canvas-.*\.json/);
  assert.match(page, /image\/png/);
  assert.match(page, /window\.print/);
});

test("includes the emblem in visual exports and exposes download from the chat canvas", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /function emblemSvgMarkup/);
  assert.match(page, /\$\{emblemSvgMarkup\(canvas\)\}/);
  assert.match(page, /drawEmblemToCanvas\(context, canvas/);
  assert.match(page, /onDownload:\s*\(\) => void/);
  assert.match(page, /<button type="button" onClick=\{onDownload\}>下载画布<\/button>/);
  assert.match(page, /canvasGenerateImageAction/);
  assert.match(page, /message\.id === latestCanvasMessageId \? onGenerateImage/);
  assert.match(page, /exportGeneratedImage, setExportGeneratedImage/);
  assert.match(page, /加入最近生成的/);
  assert.match(page, /context\.drawImage\(image/);
});
