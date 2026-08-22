function parseTaggedValue(value: string) {
  const text = value.trim();
  if (!text) return "";
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/**
 * TokenHub/HY3 can place its real function arguments in provider tags while
 * leaving an echoed JSON object before them. Recover only explicit key/value
 * pairs whose opening and closing tags share the same provider-generated id.
 */
export function parseProviderTaggedToolArguments(value: unknown) {
  if (typeof value !== "string" || !value.includes("<arg_key:")) return null;
  const argumentsRecord: Record<string, unknown> = {};
  const taggedArgument = /<arg_key:([^>\s]+)>([\s\S]*?)<\/arg_key:\1>\s*<arg_value:\1>([\s\S]*?)<\/arg_value:\1>/gi;
  for (const match of value.matchAll(taggedArgument)) {
    const key = match[2]?.trim();
    if (!key || !/^[a-z_][a-z0-9_-]{0,63}$/i.test(key)) continue;
    argumentsRecord[key] = parseTaggedValue(match[3] ?? "");
  }
  return Object.keys(argumentsRecord).length ? argumentsRecord : null;
}

export function normalizeSingleDecisionArray(args: Record<string, unknown> | null) {
  if (!args) return null;
  const requiredColumnNames = [
    "clueIds",
    "decisionTypes",
    "codes",
    "confidences",
    "rationales",
  ] as const;
  const columns = requiredColumnNames.map((name) => args[name]);
  if (columns.every(Array.isArray)) {
    const [clueIds, decisionTypes, codes, confidences, rationales] =
      columns as unknown as unknown[][];
    const length = clueIds.length;
    const aligned = length >= 1 && length <= 24 && columns.every((column) => column.length === length);
    const rawRelations = args.relations;
    const rawRelationEvidence = args.relationEvidence;
    const relations = rawRelations === undefined
      ? Array.from({ length }, () => "enacted")
      : Array.isArray(rawRelations) ? rawRelations : [];
    const relationEvidence = rawRelationEvidence === undefined
      ? Array.from({ length }, () => "")
      : Array.isArray(rawRelationEvidence) ? rawRelationEvidence : [];
    const optionalAligned = relations.length === length && relationEvidence.length === length;
    const valid = aligned && clueIds.every((clueId, index) => (
      typeof clueId === "string" && Boolean(clueId.trim()) &&
      (decisionTypes[index] === "select" || decisionTypes[index] === "abstain" || decisionTypes[index] === "remove") &&
      typeof codes[index] === "string" &&
      (confidences[index] === "high" || confidences[index] === "medium") &&
      (relations[index] === "enacted" || relations[index] === "opposed" || relations[index] === "considered" || relations[index] === "inhibited") &&
      typeof relationEvidence[index] === "string" &&
      typeof rationales[index] === "string"
    )) && optionalAligned;
    if (valid) {
      return {
        ...args,
        decisions: clueIds.map((clueId, index) => ({
          clueId,
          decision: decisionTypes[index],
          code: codes[index],
          confidence: confidences[index],
          relation: relations[index],
          relationEvidence: relationEvidence[index],
          rationale: rationales[index],
        })),
      };
    }
  }
  const decisions = args.decisions;
  if (Array.isArray(decisions)) return args;
  if (decisions && typeof decisions === "object") {
    return { ...args, decisions: [decisions] };
  }
  if (typeof decisions === "string") {
    const parsed = parseTaggedValue(decisions);
    if (Array.isArray(parsed)) return { ...args, decisions: parsed };
    if (parsed && typeof parsed === "object") return { ...args, decisions: [parsed] };
  }
  return args;
}
