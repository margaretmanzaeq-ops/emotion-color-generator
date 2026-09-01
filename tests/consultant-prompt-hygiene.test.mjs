import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("model-facing consultant prompt sources do not contain mechanical voice templates", async () => {
  const sources = await Promise.all([
    "../app/api/chat/route.ts",
    "../lib/consultant-skill.ts",
    "../lib/consultant-style.ts",
    "../lib/conversation-context.ts",
    "../lib/dialogue-policy.ts",
    "../app/dialogue-knowledge.json",
  ].map((path) => readFile(new URL(path, import.meta.url), "utf8")));
  const joined = sources.join("\n");
  assert.doesNotMatch(joined, /稳稳接住|我算是接住|这样连起来就通了|这块说得很准/);
  assert.doesNotMatch(joined, /有效层数较多|六层中有真实证据且确实帮助理解的层越多越好/);
});

test("worksheet and work priority contracts state that evidence gaps do not create an agenda", async () => {
  const [worksheet, workBalance, route] = await Promise.all([
    readFile(new URL("../lib/investigation-worksheet.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/consultant-work-balance.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(worksheet, /createsAgenda: false/);
  assert.match(worksheet, /openStatus: "evidence_not_established"/);
  assert.match(workBalance, /dialogueWeight: 0\.6/);
  assert.match(workBalance, /codingWeight: 0\.4/);
  assert.match(route, /finalizeConsultantReply/);
  assert.match(route, /workDecision/);
});

test("model-facing dialogue plans expose codes instead of internal phrase lists", async () => {
  const [policy, route, knowledge] = await Promise.all([
    readFile(new URL("../lib/dialogue-policy.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/dialogue-knowledge.json", import.meta.url), "utf8"),
  ]);
  const promptSource = policy.slice(
    policy.indexOf("export function dialoguePlanPrompt"),
    policy.indexOf("export function isDeadEndReply"),
  );
  assert.match(promptSource, /dialogue_turn_contract_v3/);
  assert.match(promptSource, /constraintCodes/);
  assert.doesNotMatch(promptSource, /planValue\.prohibited|requiredContribution|openingPolicy/);
  assert.match(route, /dialoguePlan: dialoguePlanModelView\(dialoguePlan, turnObservation\)/);
  assert.match(route, /consultant_output_scope_v1/);
  assert.match(route, /theoryLayerNames: false/);
  assert.match(route, /target: "established_subject_matter"/);
  assert.match(route, /turnManagementNarration: false/);
  assert.match(route, /candidateRepair = repairConsultantLanguage/);
  assert.match(route, /conversationMessages: clientMessages/);
  assert.match(route, /consultantReplyRegenerationPrompt/);
  assert.doesNotMatch(route, /compactLatestTurn|continuityRegeneration|contextualRegenerationPreservesGrounding/);
  assert.doesNotMatch(route, /你刚才提到的这件事，可以先从具体发生的部分继续/);
  assert.doesNotMatch(knowledge, /不是.{0,40}而是/);
});

test("explicit no-summary requests stay inside the existing dialogue boundary", async () => {
  const [route, skill, core] = await Promise.all([
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/consultant-skill.ts", import.meta.url), "utf8"),
    readFile(new URL("../knowledge/dialogue/core/dialogue-core.json", import.meta.url), "utf8"),
  ]);
  assert.match(route, /function explicitlyRequestsNoSummary/);
  assert.match(route, /用户本轮明确要求不要总结或整理/);
  assert.match(route, /!noSummaryRequested && \(suggestsClosureOffer/);
  assert.match(route, /!summaryRequested && !noSummaryRequested/);
  assert.match(skill, /用户明确给出本轮表达边界时/);
  assert.match(core, /用户明确给出本轮表达边界时/);
});

test("consultant runtime has no affirmative-specific routing or forced agenda transition", async () => {
  const [route, policy, skill] = await Promise.all([
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/dialogue-policy.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/consultant-skill.ts", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(route, /isBriefInterpretationConfirmation|interpretationConfirmationTurn|agreementAnchor|confirmationTarget/);
  assert.doesNotMatch(route, /发展“\$\{agreementAnchor\}|简短确认校准上一条 proposition/);
  assert.match(route, /interpretAgreement: false/);
  assert.doesNotMatch(policy, /state\.semanticThread\.relation === "agreement"/);
  assert.doesNotMatch(policy, /用户已经确认当前理解；关闭这个确认点|当前确认点已经解决/);
  assert.match(skill, /respond_to_the_experience_not_turn_management/);
  assert.match(skill, /interactionNarration: false/);
});

test("assistant-invented binary phrasing is blocked by the existing rewrite path", async () => {
  const [policy, style, skill, charter, core] = await Promise.all([
    readFile(new URL("../lib/consultant-language-policy.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/consultant-style.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/consultant-skill.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/agent-charter.ts", import.meta.url), "utf8"),
    readFile(new URL("../knowledge/dialogue/core/dialogue-core.json", import.meta.url), "utf8"),
  ]);
  assert.match(policy, /expressionRewriteIssues/);
  assert.match(policy.slice(policy.indexOf("const expressionRewriteIssues")), /binary_forced_choice/);
  assert.match(policy, /userSuppliedChoice/);
  assert.match(policy, /operationalBinaryChoice/);
  assert.match(policy, /safetyBinaryChoice/);
  assert.match(style, /rewriteScope/);
  assert.match(style, /question_count/);
  assert.match(style, /non_exclusive_hypotheses/);
  assert.match(style, /最高优先级用户体验禁区/);
  assert.match(style, /即使语义正确也不得使用/);
  assert.match(style, /consultantUserExperienceHardBan/);
  assert.match(skill, /assistantInventedExclusiveAlternatives: false/);
  assert.match(skill, /priority: "absolute"/);
  assert.match(skill, /binary_choice/);
  assert.match(charter, /consultantUserExperienceHardBan/);
  assert.match(core, /"pivot"[\s\S]*?"questionPolicy": "one_open_question"/);
});
