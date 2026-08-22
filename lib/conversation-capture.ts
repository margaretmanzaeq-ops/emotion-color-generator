export const CONVERSATION_CAPTURE_MAX_EDGE = 32_000;
export const CONVERSATION_CAPTURE_MAX_PIXELS = 32_000_000;

export type ConversationCapturePlan = {
  pixelRatio: number;
  outputWidth: number;
  outputHeight: number;
};

export function conversationCapturePlan(width: number, height: number): ConversationCapturePlan | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  const edgeRatio = Math.min(CONVERSATION_CAPTURE_MAX_EDGE / width, CONVERSATION_CAPTURE_MAX_EDGE / height);
  const pixelRatio = Math.min(2, edgeRatio, Math.sqrt(CONVERSATION_CAPTURE_MAX_PIXELS / (width * height)));
  if (pixelRatio < 1) return null;
  const safeRatio = Math.floor(pixelRatio * 1_000) / 1_000;
  return {
    pixelRatio: safeRatio,
    outputWidth: Math.floor(width * safeRatio),
    outputHeight: Math.floor(height * safeRatio),
  };
}

export function conversationCaptureFilename(title: string, date = new Date()) {
  const safeTitle = title.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\s+/g, " ").slice(0, 48) || "本次对话";
  return `MoodLens-${safeTitle}-${date.toISOString().slice(0, 10)}.png`;
}
