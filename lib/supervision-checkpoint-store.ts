import {
  sanitizeSupervisionCheckpoint,
  type SupervisionCheckpoint,
} from "@/lib/supervision";
import {
  decideSupervisionCheckpointSave,
  type SupervisionCheckpointSaveReason,
} from "@/lib/supervision-checkpoint-policy";

export type SupervisionCheckpointStatus = "idle" | "pending" | "ready" | "stale" | "failed";

export type SupervisionCheckpointThread = {
  supervisionCheckpoint: SupervisionCheckpoint | null;
  supervisionStatus: SupervisionCheckpointStatus;
  updatedAt: string;
};

export type SupervisionCheckpointWorkspace<TThread extends SupervisionCheckpointThread> = {
  threads: Record<string, TThread>;
};

export type SupervisionCheckpointSaveResult<TWorkspace> = {
  workspace: TWorkspace;
  checkpoint: SupervisionCheckpoint | null;
  status: "ready" | "stale";
  applied: boolean;
  reason: SupervisionCheckpointSaveReason | "missing_thread";
};

export interface SupervisionCheckpointStore<TWorkspace> {
  saveIfNewer(input: {
    workspace: TWorkspace;
    conversationId: string;
    checkpoint: unknown;
    latestStartedTurnNumber: number;
    now?: string;
  }): SupervisionCheckpointSaveResult<TWorkspace>;
}

export function createLocalWorkspaceSupervisionCheckpointStore<
  TThread extends SupervisionCheckpointThread,
  TWorkspace extends SupervisionCheckpointWorkspace<TThread>,
>(): SupervisionCheckpointStore<TWorkspace> {
  return {
    saveIfNewer(input) {
      const target = input.workspace.threads[input.conversationId];
      const checkpoint = sanitizeSupervisionCheckpoint(input.checkpoint);
      const reason: SupervisionCheckpointSaveResult<TWorkspace>["reason"] = target
        ? decideSupervisionCheckpointSave({
            candidate: checkpoint,
            current: target.supervisionCheckpoint,
            conversationId: input.conversationId,
            latestStartedTurnNumber: input.latestStartedTurnNumber,
          })
        : "missing_thread";

      if (!target || !checkpoint || reason !== "saved") {
        if (!target) {
          return { workspace: input.workspace, checkpoint: null, status: "stale", applied: false, reason };
        }
        const workspace = {
          ...input.workspace,
          threads: {
            ...input.workspace.threads,
            [input.conversationId]: {
              ...target,
              supervisionStatus: "stale" as const,
              updatedAt: input.now ?? new Date().toISOString(),
            },
          },
        } as TWorkspace;
        return { workspace, checkpoint: null, status: "stale", applied: false, reason };
      }

      const workspace = {
        ...input.workspace,
        threads: {
          ...input.workspace.threads,
          [input.conversationId]: {
            ...target,
            supervisionCheckpoint: checkpoint,
            supervisionStatus: "ready" as const,
            updatedAt: input.now ?? new Date().toISOString(),
          },
        },
      } as TWorkspace;
      return { workspace, checkpoint, status: "ready", applied: true, reason: "saved" };
    },
  };
}
