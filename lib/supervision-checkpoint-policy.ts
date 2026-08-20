export type VersionedSupervisionCheckpoint = {
  conversationId: string;
  reviewedThroughTurnNumber: number;
  reviewedContextVersion: number;
};

export type SupervisionCheckpointSaveReason =
  | "saved"
  | "invalid"
  | "cross_conversation"
  | "turn_started"
  | "older_version";

export function decideSupervisionCheckpointSave(input: {
  candidate: VersionedSupervisionCheckpoint | null;
  current: VersionedSupervisionCheckpoint | null;
  conversationId: string;
  latestStartedTurnNumber: number;
}): SupervisionCheckpointSaveReason {
  const { candidate, current } = input;
  if (!candidate) return "invalid";
  if (candidate.conversationId !== input.conversationId) return "cross_conversation";
  if (candidate.reviewedThroughTurnNumber !== input.latestStartedTurnNumber) return "turn_started";
  if (!current) return "saved";
  if (current.conversationId !== candidate.conversationId) return "cross_conversation";
  if (candidate.reviewedThroughTurnNumber > current.reviewedThroughTurnNumber) return "saved";
  if (candidate.reviewedThroughTurnNumber < current.reviewedThroughTurnNumber) return "older_version";
  return candidate.reviewedContextVersion > current.reviewedContextVersion ? "saved" : "older_version";
}
