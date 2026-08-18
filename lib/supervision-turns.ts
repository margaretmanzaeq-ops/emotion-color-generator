type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type CompletedTurn = {
  turnId: string;
  userMessage: string;
  consultantReply: string[];
  codingChanges: Array<{ tool: string; label: string; detail: string }>;
};

export function collectUnreviewedSupervisionTurns(input: {
  messages: ConversationMessage[];
  currentTurnId: string;
  currentUserMessage: string;
  currentReply: string[];
  currentCodingChanges: CompletedTurn["codingChanges"];
  turnNumber: number;
  lastReviewedTurnNumber: number;
}): CompletedTurn[] {
  const grouped: Array<CompletedTurn & { failed: boolean }> = [];
  let current: (CompletedTurn & { failed: boolean }) | null = null;

  for (const message of input.messages) {
    if (message.role === "user") {
      if (current) grouped.push(current);
      current = {
        turnId: message.id,
        userMessage: message.content,
        consultantReply: [],
        codingChanges: [],
        failed: false,
      };
      continue;
    }
    if (!current) continue;
    if (message.id.startsWith("assistant-error")) current.failed = true;
    else current.consultantReply.push(message.content);
  }
  if (current) grouped.push(current);

  const currentTurn = grouped.find((turn) => turn.turnId === input.currentTurnId);
  if (currentTurn) {
    currentTurn.userMessage = input.currentUserMessage;
    currentTurn.consultantReply = input.currentReply;
    currentTurn.codingChanges = input.currentCodingChanges;
    currentTurn.failed = false;
  } else {
    grouped.push({
      turnId: input.currentTurnId,
      userMessage: input.currentUserMessage,
      consultantReply: input.currentReply,
      codingChanges: input.currentCodingChanges,
      failed: false,
    });
  }

  const unreviewedCount = Math.max(1, input.turnNumber - input.lastReviewedTurnNumber);
  return grouped
    .filter((turn) => !turn.failed && turn.consultantReply.length > 0)
    .slice(-Math.min(20, unreviewedCount))
    .map((turn) => ({
      turnId: turn.turnId,
      userMessage: turn.userMessage,
      consultantReply: turn.consultantReply,
      codingChanges: turn.codingChanges,
    }));
}
