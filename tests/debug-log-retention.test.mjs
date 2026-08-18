import assert from "node:assert/strict";
import test from "node:test";
import { selectDebugLogRemovalIds } from "../lib/debug-log-retention.ts";

test("prunes debug logs by both age and newest-turn capacity", () => {
  const now = Date.parse("2026-08-17T12:00:00.000Z");
  const ageRecords = [
    { id: "expired", startedAt: "2026-05-18T11:59:59.000Z" },
    { id: "retained", startedAt: "2026-05-19T12:00:00.000Z" },
  ];
  assert.deepEqual(
    [...selectDebugLogRemovalIds(ageRecords, { days: 90, maxTurns: 5_000 }, now)],
    ["expired"],
  );

  const capacityRecords = Array.from({ length: 5_002 }, (_, index) => ({
    id: `turn-${index}`,
    startedAt: new Date(now - (5_002 - index) * 1_000).toISOString(),
  }));
  assert.deepEqual(
    [...selectDebugLogRemovalIds(capacityRecords, { days: 90, maxTurns: 5_000 }, now)],
    ["turn-0", "turn-1"],
  );
});
