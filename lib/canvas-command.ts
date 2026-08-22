export type CanvasCommandIntent = "checkpoint" | "finish";

function compact(value: unknown, limit = 12_000) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";
}

const canvasAction = String.raw`(?:调用|生成|整理|更新|刷新|重整|修正|重新(?:调用|生成|整理|更新))`;
const canvasObject = String.raw`(?:一下|一次|当前|现有|原有|六层|情绪|编码|这张|这个|本次|后的|好)?(?:的)?画布`;
const continuation = String.raw`(?:并|然后|再)?(?:继续|不要结束|保留对话)?`;
const finish = /(?:并|然后|再)?(?:结束|完成|收束)(?:本次|这次|当前)?(?:对话|讨论)(?:即可|吧)?[。！!？?，,\s]*$/;
const directCanvasCommand = new RegExp(
  String.raw`^(?:请|麻烦|帮我|可以)?${canvasAction}(?:一下|一次)?${canvasObject}${continuation}(?:并)?(?:结束|完成|收束)?(?:本次|这次|当前)?(?:对话|讨论)?[。！!？?，,\s]*$`,
);
const referencedCanvasCommand = new RegExp(
  String.raw`(?:(?:根据|基于)(?:这些|以上|上述|前面|上面|刚才|当前)(?:内容|信息|对话|讨论|总结|记录|结果)?|(?:结合|核对|回看)(?:整段|全部|已有|当前|前面|上面|刚才)(?:对话|内容|记录|结果))(?:，|,|：|:|\s)*(?:请|麻烦|帮我|可以)?${canvasAction}(?:一下|一次)?${canvasObject}${continuation}(?:并)?(?:结束|完成|收束)?(?:本次|这次|当前)?(?:对话|讨论)?[。！!？?，,\s]*$`,
);

function finalClause(text: string) {
  const clauses = text.split(/[\n。！!？?；;]/).map((item) => item.trim()).filter(Boolean);
  return clauses.at(-1) || text;
}

/**
 * Recognizes explicit canvas-control turns without treating an ordinary mention
 * of canvas updating as a command. Long messages must end in an anaphoric
 * control clause, for example “根据这些重新整理画布”.
 */
export function canvasCommandIntent(value: unknown): CanvasCommandIntent | null {
  const text = compact(value);
  if (!text) return null;
  const tail = finalClause(text);
  const direct = directCanvasCommand.test(text);
  const referencedTail = referencedCanvasCommand.test(tail);
  if (!direct && !referencedTail) return null;
  return finish.test(text) ? "finish" : "checkpoint";
}
