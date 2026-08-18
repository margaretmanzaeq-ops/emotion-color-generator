import assert from "node:assert/strict";
import test from "node:test";
import { collectUnreviewedSupervisionTurns } from "../lib/supervision-turns.ts";

test("collects every successful turn since the last supervision checkpoint", () => {
  const messages = [
    { id: "welcome", role: "assistant", content: "欢迎" },
    { id: "u1", role: "user", content: "第一轮" },
    { id: "a1", role: "assistant", content: "第一轮回复" },
    { id: "failed-user", role: "user", content: "失败轮" },
    { id: "assistant-error-1", role: "assistant", content: "错误气泡" },
    { id: "u2", role: "user", content: "第二轮" },
    { id: "a2", role: "assistant", content: "第二轮回复" },
    { id: "u3", role: "user", content: "第三轮" },
  ];
  const turns = collectUnreviewedSupervisionTurns({
    messages,
    currentTurnId: "u3",
    currentUserMessage: "第三轮",
    currentReply: ["第三轮回复"],
    currentCodingChanges: [{ tool: "canvas", label: "更新", detail: "情绪" }],
    turnNumber: 3,
    lastReviewedTurnNumber: 1,
  });

  assert.deepEqual(turns.map((turn) => turn.turnId), ["u2", "u3"]);
  assert.deepEqual(turns[1].consultantReply, ["第三轮回复"]);
  assert.equal(turns.some((turn) => turn.turnId === "failed-user"), false);
});
