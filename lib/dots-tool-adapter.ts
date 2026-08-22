function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/**
 * dots3-note-prev currently serializes arrays of objects as an empty array in
 * native tool arguments. Use parallel primitive arrays for this one tool; the
 * server reconstructs the original decisions and applies the same validators.
 */
export function dotsTheoryToolDefinition<T>(tool: T): T {
  const rawTool = record(tool);
  const fn = record(rawTool?.function);
  if (!rawTool || !fn || fn.name !== "select_theory_codes") return tool;
  const parameters = record(fn.parameters);
  const properties = record(parameters?.properties);
  if (!parameters || !properties) return tool;

  return {
    ...rawTool,
    function: {
      ...fn,
      description: "对每个 remainingClueId 提交且只提交一个正式决定。各列数组必须等长，相同下标共同组成一项决定。",
      parameters: {
        type: "object",
        properties: {
          clueIds: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            items: { type: "string" },
            description: "按 remainingClueIds 顺序提交的 clueId。",
          },
          decisionTypes: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            items: { type: "string", enum: ["select", "abstain", "remove"] },
            description: "每个 clueId 的决定。",
          },
          codes: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            items: { type: "string" },
            description: "select 时填候选编码；其他决定填空字符串。",
          },
          confidences: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            items: { type: "string", enum: ["high", "medium"] },
          },
          relations: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            items: { type: "string", enum: ["enacted", "opposed", "considered", "inhibited"] },
            description: "非行动层或无特殊关系时使用 enacted。",
          },
          relationEvidence: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            items: { type: "string" },
            description: "非 enacted 时填用户原话证据；其他情况填空字符串。",
          },
          rationales: {
            type: "array",
            minItems: 1,
            maxItems: 24,
            items: { type: "string" },
            description: "依次说明每项决定的证据、定义和边界理由。",
          },
          ...(properties.note ? { note: properties.note } : {}),
        },
        required: [
          "clueIds",
          "decisionTypes",
          "codes",
          "confidences",
          "rationales",
        ],
      },
    },
  } as T;
}
