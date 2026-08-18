export type DebugLogRetentionRecord = {
  id: string;
  startedAt: string;
};

export function selectDebugLogRemovalIds(
  records: DebugLogRetentionRecord[],
  retention: { days: number; maxTurns: number },
  now = Date.now(),
) {
  const ordered = [...records].sort((left, right) => left.startedAt.localeCompare(right.startedAt));
  const cutoff = now - retention.days * 24 * 60 * 60 * 1_000;
  const overflow = Math.max(0, ordered.length - retention.maxTurns);
  return new Set(
    ordered
      .filter((record, index) => index < overflow || Date.parse(record.startedAt) < cutoff)
      .map((record) => record.id),
  );
}
