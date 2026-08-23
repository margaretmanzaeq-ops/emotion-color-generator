import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeConsultantStyle,
  compileConsultantStyle,
  consultantReplyRegenerationPrompt,
  consultantPersonaIds,
  createConsultantStyleSnapshot,
  sanitizeConsultantStyleSnapshot,
  styleRewritePreservesMeaning,
  updateConsultantStyleSnapshot,
} from "../lib/consultant-style.ts";
import {
  consultantTechnicalReplyFallback,
  inspectConsultantLanguage,
  repairConsultantLanguage,
  requiresExpressionRewrite,
} from "../lib/consultant-language-policy.ts";

test("four consultant personas compile to distinct voice contracts", () => {
  const prompts = consultantPersonaIds.map((preset) => compileConsultantStyle(
    createConsultantStyleSnapshot(preset, true),
    { conversationId: "c1", turnId: "t1", turnNumber: 1 },
  ).prompt);
  assert.equal(new Set(prompts).size, 4);
  assert.match(prompts[0], /温柔贴近/);
  assert.match(prompts[1], /冷静拆解/);
  assert.match(prompts[2], /直言搭档/);
  assert.match(prompts[3], /敏锐提问/);
});

test("style snapshots sanitize invalid controls and cannot mutate after lock", () => {
  const sanitized = sanitizeConsultantStyleSnapshot({
    preset: "candid_partner",
    warmth: "invalid",
    directness: "direct",
    locked: false,
  });
  assert.equal(sanitized.warmth, "contained");
  assert.equal(sanitized.directness, "direct");
  const locked = { ...sanitized, locked: true };
  assert.deepEqual(updateConsultantStyleSnapshot(locked, { warmth: "warm" }), locked);
});

test("rhythm and question cadence are stable on retry and vary across turns", () => {
  const style = createConsultantStyleSnapshot("perceptive_inquirer", true);
  const first = compileConsultantStyle(style, { conversationId: "c1", turnId: "u1", turnNumber: 1 });
  const retry = compileConsultantStyle(style, { conversationId: "c1", turnId: "u1", turnNumber: 1 });
  assert.equal(first.rhythmPattern, retry.rhythmPattern);
  assert.equal(first.questionTurn, retry.questionTurn);
  const patterns = new Set(Array.from({ length: 12 }, (_, index) => compileConsultantStyle(
    style,
    { conversationId: "c1", turnId: `u${index + 1}`, turnNumber: index + 1 },
  ).rhythmPattern));
  assert.ok(patterns.size > 1);

  const questionCounts = Object.fromEntries(["selective", "balanced", "frequent"].map((frequency) => {
    const snapshot = { ...createConsultantStyleSnapshot("calm_analyst", true), questionFrequency: frequency };
    const count = Array.from({ length: 16 }, (_, index) => compileConsultantStyle(
      snapshot,
      { conversationId: "cadence", turnNumber: index + 1 },
    ).questionTurn).filter(Boolean).length;
    return [frequency, count];
  }));
  assert.ok(questionCounts.selective < questionCounts.balanced);
  assert.ok(questionCounts.balanced < questionCounts.frequent);
});

test("template detector triggers one rewrite threshold and semantic guard rejects drift", () => {
  const diagnostics = analyzeConsultantStyle("我理解你的感受——这不是脆弱，而是：你需要：被看见。");
  assert.equal(diagnostics.rewriteSuggested, true);
  assert.ok(diagnostics.issues.includes("mechanical_opening"));
  assert.ok(diagnostics.issues.includes("em_dash"));
  assert.equal(styleRewritePreservesMeaning(
    "这可能和你担心失败有关。你愿意先确认一个细节吗？",
    "这和你担心失败有关。我们换个方向。",
  ), false);
  assert.equal(styleRewritePreservesMeaning(
    "这可能和你担心失败有关。你愿意先确认一个细节吗？",
    "你担心失败，这可能是其中一条线索。愿意先确认一个细节吗？",
  ), true);
});

test("language policy detects mechanical phrasing without emptying the draft", () => {
  const source = [
    "嗯，这样听下来更清楚了。",
    "刚才说的这些我算是接住了。",
    "你现在更在意的是失控感。",
  ];
  const issues = inspectConsultantLanguage(source.join("\n\n"));
  assert.ok(issues.includes("mechanical_confirmation"));
  const repaired = repairConsultantLanguage(source);
  assert.equal(repaired.changed, true);
  assert.ok(repaired.messages.length > 0);
  assert.match(repaired.messages.join(""), /失控感/);
  assert.equal(requiresExpressionRewrite(repaired.issues), false);
  assert.equal(
    repairConsultantLanguage(["我知道自己想把事情做好，但越检查越累。"]).messages[0],
    "我知道自己想把事情做好，但越检查越累。",
  );
});

test("language policy keeps an empty acknowledgement for contextual regeneration", () => {
  const repaired = repairConsultantLanguage(["嗯"]);
  assert.deepEqual(repaired.messages, ["嗯"]);
  assert.equal(repaired.changed, false);
  assert.equal(requiresExpressionRewrite(repaired.issues), false);
  assert.doesNotMatch(consultantTechnicalReplyFallback, /具体发生/);
});

test("question-budget issues stay intact for contextual regeneration", () => {
  const repaired = repairConsultantLanguage([
    "这件事同时牵动了工作和关系。你更在意哪一边？另一边现在是什么感受？",
  ], { maxQuestions: 1 });
  assert.ok(repaired.issues.includes("multiple_questions"));
  assert.equal((repaired.messages.join("").match(/[？?]/g) ?? []).length, 2);
  assert.equal(requiresExpressionRewrite(repaired.issues), false);

  const supportOnly = repairConsultantLanguage([
    "这里可以先停在已经说清的部分。还需要继续补充吗？",
  ], { recentQuestionTurns: 2, maxQuestions: 0 });
  assert.ok(supportOnly.issues.includes("consecutive_questioning"));
  assert.equal((supportOnly.messages.join("").match(/[？?]/g) ?? []).length, 1);
});

test("style analysis treats mechanical mid-sentence confirmation as a rewrite-level issue", () => {
  const diagnostics = analyzeConsultantStyle("前面的内容我算是接住了。你更在意的是节奏失去控制。");
  assert.ok(diagnostics.issues.includes("mechanical_confirmation"));
  assert.equal(diagnostics.rewriteSuggested, true);
});

test("style analysis routes user-visible theory and worksheet language to one rewrite", () => {
  const diagnostics = analyzeConsultantStyle("我先把已经说清的几层列出来。情绪（第3层）：烦躁。这个锚点还连接着工作表里的需要层面。");
  assert.ok(diagnostics.issues.includes("internal_process_language"));
  assert.equal(diagnostics.rewriteSuggested, true);
  const repaired = repairConsultantLanguage(["- **情绪（第3层）**：烦躁。"]);
  assert.doesNotMatch(repaired.messages.join(""), /\*\*|第3层/);
});

test("style analysis rejects binary emotion classification and forced two-option questions", () => {
  const diagnostics = analyzeConsultantStyle("这个累不是情绪本身。你的烦更多是冲着汇报，还是冲着反复检查？");
  assert.ok(diagnostics.issues.includes("emotion_binary_split"));
  assert.ok(diagnostics.issues.includes("binary_forced_choice"));
  assert.equal(diagnostics.rewriteSuggested, true);
  const repaired = repairConsultantLanguage([
    "这个累不是情绪本身。你说的烦更多是冲着汇报，还是冲着反复检查？还是两者都有？",
  ], { maxQuestions: 1 });
  assert.match(repaired.messages.join(""), /情绪本身|还是/);
  assert.equal(requiresExpressionRewrite(repaired.issues), true);
});

test("language repair reports malformed and binary drafts without deleting them", () => {
  const malformed = analyzeConsultantStyle("那时候你是怎么待着游戏的？");
  assert.ok(malformed.issues.includes("ungrammatical_collocation"));
  assert.equal(malformed.rewriteSuggested, true);

  const binary = repairConsultantLanguage([
    "你的烦更像失控，还是更像失望？如果是前者，我们看节奏。如果是后者，我们看期待。",
  ]);
  assert.ok(binary.issues.includes("binary_forced_choice"));
  assert.match(binary.messages.join(""), /失控|失望|前者|后者/);
  assert.equal(requiresExpressionRewrite(binary.issues), true);
});

test("binary policy preserves only user-supplied, operational, and safety choices", () => {
  const userSupplied = repairConsultantLanguage([
    "现在更像失控，还是更像失望？",
  ], { userEvidence: "我分不清到底是失控，还是失望。" });
  assert.equal(userSupplied.issues.includes("binary_forced_choice"), false);

  const unrelatedOptions = repairConsultantLanguage([
    "现在更像外部压力，还是更像内部标准？",
  ], { userEvidence: "我分不清到底是失控，还是失望。" });
  assert.ok(unrelatedOptions.issues.includes("binary_forced_choice"));

  const rejected = repairConsultantLanguage([
    "现在更像失控，还是更像失望？",
  ], { userEvidence: "我不想做失控还是失望的二选一。" });
  assert.ok(rejected.issues.includes("binary_forced_choice"));

  const operational = repairConsultantLanguage(["你想继续聊，还是先结束讨论？"]);
  assert.equal(operational.issues.includes("binary_forced_choice"), false);

  const safety = repairConsultantLanguage(["你现在是安全的，还是有伤害自己的打算？"]);
  assert.equal(safety.issues.includes("binary_forced_choice"), false);

  const invented = repairConsultantLanguage([
    "是外面有人或事压着你、躲不掉，还是你自己也认了某种该做的标准，所以走不掉？",
  ], { userEvidence: "我总觉得自己走不掉。" });
  assert.ok(invented.issues.includes("binary_forced_choice"));
  assert.equal(requiresExpressionRewrite(invented.issues), true);
});

test("style analysis flags assistant-introduced abstract body metaphors", () => {
  const diagnostics = analyzeConsultantStyle(
    "这让你心里发紧，也有些空落落，像是一直悬着。",
    [],
    "游戏结束后，我觉得很烦躁。",
  );
  assert.ok(diagnostics.issues.includes("scene_detached_metaphor"));
  assert.equal(diagnostics.rewriteSuggested, true);

  const grounded = analyzeConsultantStyle(
    "你提到心里发紧，也有些空落落。",
    [],
    "我心里发紧，也有些空落落。",
  );
  assert.equal(grounded.issues.includes("scene_detached_metaphor"), false);
});

test("language repair reports worksheet-style structure without emptying the draft", () => {
  const repaired = repairConsultantLanguage([
    "你描述得很清楚，，再说说其中能连起来的地方。",
    "已经有的事实与体验",
    "具体事件：线上会议被打断。身体信号：肩膀绷着。你对这件事的理解：意见没有被认真对待。",
    "这几层之间的联系",
  ]);
  assert.ok(repaired.issues.includes("report_like_structure"));
  assert.ok(repaired.issues.includes("punctuation_glitch"));
  assert.match(repaired.messages.join(""), /线上会议被打断/);
  assert.ok(repaired.messages.length > 0);
  assert.equal(requiresExpressionRewrite(repaired.issues), true);
});

test("style guard catches field-by-field reports and categorical binary framing", () => {
  const source = "身体上，你肩膀绷着——这是一个信号。情绪上，你感到烦躁。一个是身体状态，另一个是情绪状态，这两者性质不同。";
  const diagnostics = analyzeConsultantStyle(source, [], "我肩膀绷着，心里很烦躁");
  assert.ok(diagnostics.issues.includes("report_like_structure"));
  assert.ok(diagnostics.issues.includes("categorical_binary_frame"));
  assert.equal(diagnostics.rewriteSuggested, true);
  const repaired = repairConsultantLanguage([source], { userEvidence: "我肩膀绷着，心里很烦躁" });
  assert.doesNotMatch(repaired.messages.join(""), /身体上|情绪上|——/);
  assert.match(repaired.messages.join(""), /一个是|另一个是|这两者/);
  assert.equal(requiresExpressionRewrite(repaired.issues), true);
});

test("expression rewrite sees the full dialogue and preserves the original action", () => {
  const prompt = consultantReplyRegenerationPrompt(
    "你的烦更像失控，还是更像失望？",
    compileConsultantStyle(createConsultantStyleSnapshot("perceptive_inquirer", true), {
      conversationId: "regen",
      turnNumber: 3,
    }),
    ["binary_forced_choice"],
    [
      { role: "assistant", content: "这次游戏没有带来原本期待的放松。" },
      { role: "user", content: "是的" },
    ],
  );
  assert.match(prompt, /consultant_expression_rewrite_v1/);
  assert.match(prompt, /open_expression_space/);
  assert.match(prompt, /subject_matter_first/);
  assert.match(prompt, /no_turn_management_narration/);
  assert.match(prompt, /question_count/);
  assert.match(prompt, /这次游戏没有带来原本期待的放松/);
  assert.match(prompt, /是的/);
  assert.match(prompt, /expression_only_rewrite/);
  assert.match(prompt, /non_exclusive_hypotheses/);
  assert.match(prompt, /binary_forced_choice/);
  assert.equal(styleRewritePreservesMeaning(
    "你的烦更像失控，还是更像失望？",
    "这份烦躁还可以沿着你自己的感受继续展开。",
  ), false);
  assert.match(prompt, /rewriteScope/);
  assert.match(prompt, /是的/);
});

test("semantic guard preserves quoted content without freezing quote punctuation", () => {
  assert.equal(styleRewritePreservesMeaning(
    "你说“心里很烦”，也提到“怕遗漏”。",
    "心里很烦和怕遗漏都在这段体验里。",
  ), true);
  assert.equal(styleRewritePreservesMeaning(
    "你说“心里很烦”，也许还要继续确认。",
    "心里很烦可能还需要再看看。",
    "用户只说心里很烦",
  ), true);
});

test("meaning guard keeps deterministic repair when a rewrite drifts", () => {
  const repaired = repairConsultantLanguage([
    "好，我已经稳稳接住了。这件事让你很难受，也让你一直在回避。",
  ]);
  assert.equal(repaired.changed, true);
  assert.equal(styleRewritePreservesMeaning(repaired.messages.join("\n\n"), "今天的安排已经完全不同，先处理别的事情。"), false);
  assert.doesNotMatch(repaired.messages.join(""), /接住|好，我/);
});
