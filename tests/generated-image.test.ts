import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  buildGeneratedImagePrompt,
  resolveGeneratedImageCodes,
  sanitizeGeneratedImageSelections,
  sanitizeGeneratedImageMetadata,
  type GeneratedImageSelection,
} from "../lib/generated-image.ts";
import {
  CONVERSATION_CAPTURE_MAX_PIXELS,
  conversationCaptureFilename,
  conversationCapturePlan,
} from "../lib/conversation-capture.ts";
import {
  detectImageMime,
  imageBytesMatchMime,
  providerError,
  validProviderImageUrl,
} from "../app/api/image-generation/route.ts";
import {
  localImageUsagePublic,
  sanitizeLocalImageGenerationFile,
} from "../lib/local-image-generation-store.ts";

const confirmedSelection: GeneratedImageSelection = {
  layer: "3",
  code: "3.05.02",
  status: "user_confirmed",
};

test("resolves image codes from the server-side ontology and ignores client labels, colors, and prompts", () => {
  const sanitized = sanitizeGeneratedImageSelections([{
    ...confirmedSelection,
    label: "伪造标签",
    hex: "#000000",
    prompt: "这里是聊天原文和任意客户端 Prompt",
    evidence: "不应进入提示词的证据原句",
  }]);
  assert.deepEqual(sanitized, [confirmedSelection]);
  const [resolved] = resolveGeneratedImageCodes(sanitized);
  assert.ok(resolved);
  assert.notEqual(resolved.label, "伪造标签");
  assert.notEqual(resolved.hex, "#000000");

  const prompt = buildGeneratedImagePrompt(sanitized, "abstract");
  assert.match(prompt, new RegExp(resolved.label));
  assert.match(prompt, new RegExp(resolved.hex, "i"));
  assert.doesNotMatch(prompt, /聊天原文|证据原句|任意客户端|伪造标签/);
});

test("rejects unknown, mismatched, duplicate, and rejected image codes", () => {
  assert.deepEqual(sanitizeGeneratedImageSelections([
    { layer: "2", code: confirmedSelection.code, status: "user_confirmed" },
    { layer: "3", code: "3.99.99", status: "user_confirmed" },
    { ...confirmedSelection, status: "user_rejected" },
  ]), []);
  assert.equal(sanitizeGeneratedImageSelections([
    confirmedSelection,
    confirmedSelection,
  ]).length, 1);
});

test("sanitizes persisted image metadata without trusting stored ontology fields", () => {
  const metadata = sanitizeGeneratedImageMetadata({
    assetId: "asset-1",
    model: "another-model",
    style: "landscape",
    selectedCodes: [{ ...confirmedSelection, label: "伪造", hex: "#000000" }],
    totalTokens: 123.9,
    createdAt: "2026-08-22T08:00:00.000Z",
    mimeType: "image/png",
  });
  assert.ok(metadata);
  assert.equal(metadata.model, "hy-image-v3");
  assert.notEqual(metadata.selectedCodes[0]?.label, "伪造");
  assert.notEqual(metadata.selectedCodes[0]?.hex, "#000000");
  assert.equal(metadata.totalTokens, 123);
});

test("plans one PNG at 2x when safe, lowers only to 1x, and refuses oversize captures", () => {
  assert.deepEqual(conversationCapturePlan(900, 1_000), {
    pixelRatio: 2,
    outputWidth: 1_800,
    outputHeight: 2_000,
  });
  const lowered = conversationCapturePlan(1_000, 10_000);
  assert.ok(lowered);
  assert.ok(lowered.pixelRatio >= 1 && lowered.pixelRatio < 2);
  assert.ok(lowered.outputWidth * lowered.outputHeight <= CONVERSATION_CAPTURE_MAX_PIXELS);
  assert.equal(conversationCapturePlan(1_000, 40_000), null);
  assert.match(conversationCaptureFilename("项目/隐私:对话"), /^MoodLens-项目-隐私-对话-/);
});

test("accepts only HTTPS Tencent temporary assets and verifies image signatures", () => {
  assert.equal(validProviderImageUrl("https://bucket.cos.ap-shanghai.myqcloud.com/image.png")?.startsWith("https://"), true);
  assert.equal(validProviderImageUrl("http://bucket.cos.ap-shanghai.myqcloud.com/image.png"), null);
  assert.equal(validProviderImageUrl("https://myqcloud.com.attacker.example/image.png"), null);
  assert.equal(validProviderImageUrl("https://example.com/image.png"), null);
  assert.equal(imageBytesMatchMime(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), "image/png"), true);
  assert.equal(imageBytesMatchMime(Uint8Array.from([255, 216, 255, 224]), "image/jpeg"), true);
  assert.equal(detectImageMime(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])), "image/png");
  assert.equal(imageBytesMatchMime(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), "image/jpeg"), false);
  assert.equal(imageBytesMatchMime(Uint8Array.from([60, 104, 116, 109, 108]), "image/png"), false);
});

test("maps provider failures without automatic retries", () => {
  assert.equal(providerError(401)[0], "tokenhub_unauthorized");
  assert.equal(providerError(402)[0], "tokenhub_billing_required");
  assert.equal(providerError(422)[0], "tokenhub_content_rejected");
  assert.equal(providerError(429)[0], "tokenhub_rate_limited");
  assert.equal(providerError(500)[0], "tokenhub_request_failed");
});

test("resets usage by date and exposes the 80 percent warning threshold", () => {
  const sanitized = sanitizeLocalImageGenerationFile({
    config: { apiKey: "secret-key", enabled: true },
    usage: { date: "2000-01-01", attempts: 99, successes: 99, unknown: 99, totalTokens: 99 },
  });
  const usage = localImageUsagePublic(sanitized, 10);
  assert.equal(usage.attempts, 0);
  assert.equal(usage.warningAt, 8);
  assert.equal(usage.dailyLimit, 10);
});

test("local UI contains one experience path and sends no free-form image prompt", async () => {
  const [pageSource, settingsSource, routeSource] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/settings/api/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/image-generation/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(pageSource, /把一段经历说清楚，把理解留给自己/);
  assert.match(pageSource, /下载长图/);
  assert.doesNotMatch(pageSource, /useState<[^>]*reviewMode|setReviewMode|setChatView/);
  assert.match(settingsSource, /评审只读视图/);
  assert.doesNotMatch(settingsSource, /type="password"|imageApiKeyInputRef|method:\s*"POST"|method:\s*"DELETE"/);
  assert.doesNotMatch(pageSource, /JSON\.stringify\([^\n]*prompt/);
  assert.match(routeSource, /footnote:\s*"AI生成·MoodLens"/);
  assert.match(routeSource, /model,\s*\n\s*prompt,\s*\n\s*size:\s*"1024x1024"/);
  assert.doesNotMatch(routeSource, /body\.(prompt|chat|evidence)/);
});
