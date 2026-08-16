import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render(pathname = "/", init = {}) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${pathname}`, init),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders three MoodLens recording modes", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>MoodLens AI · 情绪画布实验室<\/title>/i);
  assert.match(html, /直接记录/);
  assert.match(html, /引导式评估/);
  assert.match(html, /角色扮演/);
  assert.match(html, /直接选择你的感受/);
  assert.match(html, /编码记录/);
  assert.match(html, /MoodLens AI · Local Lab/);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site|vinext-starter/i);
});

test("renders the interactive backend architecture workbench and professional knowledge flow", async () => {
  const response = await render("/architecture");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /后端架构工具台/);
  assert.match(html, /系统全景/);
  assert.match(html, /循环修复/);
  assert.match(html, /精修清单/);
  assert.match(html, /观察者/);
  assert.match(html, /对话调度器/);
  assert.match(html, /用户校准/);
  assert.match(html, /专业资料如何进入系统/);
  assert.match(html, /interview_method/);

  const knowledge = JSON.parse(
    await readFile(new URL("../app/dialogue-knowledge.json", import.meta.url), "utf8"),
  );
  assert.equal(knowledge.version, "0.1-dialogue-core");
  assert.ok(knowledge.principles.length >= 7);
  assert.ok(knowledge.professionalSourceSlots.length >= 4);
});

test("reports missing local API configuration without exposing a secret", async () => {
  const originalKey = process.env.DEEPSEEK_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  try {
    const statusResponse = await render("/api/chat");
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json();
    assert.deepEqual(status, {
      configured: false,
      model: "deepseek-v4-flash",
      knowledgeChannel: "runtime",
      knowledgeRuleCount: 0,
      demoMode: false,
    });

    const chatResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "有点乱" }] }),
    });
    assert.equal(chatResponse.status, 503);
    const result = await chatResponse.json();
    assert.equal(result.code, "not_configured");
    assert.equal(result.diagnostics.phase, "not_configured");
    assert.match(result.diagnostics.requestId, /^[0-9a-f-]{36}$/);
    assert.doesNotMatch(JSON.stringify(result), /Bearer|sk-|replace-with/);
  } finally {
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("treats topic refusal as a pivot while keeping explicit pause local", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "skip-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "experience",
                    focus: "很多事情同时消耗精力",
                    missing: "",
                    closureReadiness: "exploring",
                    assessedLayers: ["3"],
                    unresolvedLayers: [],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "low_bandwidth",
                    boundaryScope: "probe",
                    declinedFocus: "继续细拆每件事",
                    userAgency: "delegated",
                    responseBurden: "high",
                    handoffToAssistant: true,
                    correction: false,
                    evidence: "这些我并不想说，太麻烦了",
                  },
                  formulation: {
                    centralPattern: "几件事情同时占用精力，但用户不想继续承担逐项组织的负担",
                    innerTension: "",
                    protectedValue: "剩余精力",
                    alternative: "也可能只是不喜欢刚才的问法",
                    confidence: "medium",
                    confirmation: "untested",
                    evidence: ["最近好几件事情叠在一起", "这些我并不想说，太麻烦了"],
                  },
                  note: "拒绝当前问法，不是暂停",
                }),
              },
            }],
          },
        }],
      });
    }
    if (modelCalls === 2) {
      assert.equal(body.tool_choice, "none");
      const observerResult = JSON.parse(body.messages.at(-1).content);
      assert.equal(observerResult.dialoguePlan.move, "pivot");
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: "那部分不再让你细拆。[[BUBBLE]]你已经说过几件事叠在一起，我先替你找它们共同消耗你的地方，你只需要判断像不像。",
          },
        }],
      });
    }
    if (modelCalls === 3) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "handoff-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "experience",
                    focus: "几件事情同时消耗精力",
                    missing: "",
                    closureReadiness: "exploring",
                    assessedLayers: ["3"],
                    unresolvedLayers: [],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  note: "用户要求 AI 继续推进",
                }),
              },
            }],
          },
        }],
      });
    }
    assert.equal(modelCalls, 4);
    assert.equal(body.tool_choice, "none");
    return Response.json({ choices: [{ message: { role: "assistant", content: "好，那就停在这儿。" } }] });
  };

  const canvas = {
    "1": [],
    "2": [],
    "3": [{ code: "3.05.02", evidence: "担心汇报", source: "user" }],
    "4": [],
    "5": [],
    "6": [],
  };

  try {
    const skipResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "最近好几件事情叠在一起，我有点烦。" },
          { role: "assistant", content: "能不能把每一件都拆开说说？" },
          { role: "user", content: "这些我并不想说，太麻烦了" },
        ],
        canvas,
        mode: "assessment",
      }),
    });
    assert.equal(skipResponse.status, 200);
    const skipped = await skipResponse.json();
    assert.equal(skipped.conversationIntent, "topic_skip");
    assert.match(skipped.reply, /不再让你细拆/);
    assert.deepEqual(skipped.canvas["3"].map((item) => item.code), ["3.05.02"]);
    assert.equal(skipped.dialoguePlan.move, "pivot");
    assert.equal(skipped.conversationState.lastMove, "pivot");
    assert.equal(skipped.diagnostics.toolCalls, 1);

    const handoffResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "最近好几件事情叠在一起，我有点烦。" },
          { role: "assistant", content: skipped.reply },
          { role: "user", content: "然后呢？" },
        ],
        canvas,
        mode: "assessment",
        conversationState: skipped.conversationState,
      }),
    });
    assert.equal(handoffResponse.status, 200);
    const handedOff = await handoffResponse.json();
    assert.equal(handedOff.conversationIntent, "handoff");
    assert.match(handedOff.reply, /没有说要结束/);
    assert.doesNotMatch(handedOff.reply, /停在这儿/);
    assert.equal(handedOff.traces.at(-1).tool, "dialogue_continuity_guard");

    const pauseResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "我想先缓一缓，等会儿再说" }],
        canvas,
        mode: "assessment",
      }),
    });
    assert.equal(pauseResponse.status, 200);
    const paused = await pauseResponse.json();
    assert.equal(paused.conversationIntent, "pause");
    assert.match(paused.reply, /先暂停一下/);
    assert.equal(paused.sessionComplete, false);
    assert.equal(modelCalls, 4);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("turns a short confirmation into progress instead of repeating the same hypothesis", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async () => {
    modelCalls += 1;
    throw new Error("short confirmation should not call the model");
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "最近很多事情叠在一起，我一直在反复检查。" },
          { role: "assistant", content: "不确定时反复检查，希望重新找回确定感。" },
          { role: "user", content: "完全正确" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "experience",
          focus: "核对反复检查背后的共同模式",
          missing: "这份模式在身体或情绪上最明显的表现",
          closureReadiness: "exploring",
          assessedLayers: ["3"],
          unresolvedLayers: ["2"],
          updateHistory: [2],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "shared",
          lastMove: "hypothesize",
          consecutiveQuestions: 0,
          formulationStatus: "testable",
          centralPattern: "不确定时反复检查，希望重新找回确定感",
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.conversationState.formulationStatus, "confirmed");
    assert.equal(result.conversationState.centralPattern, "不确定时反复检查，希望重新找回确定感");
    assert.notEqual(result.dialoguePlan.move, "hypothesize");
    assert.equal(result.dialoguePlan.move, "deepen");
    assert.ok(result.traces.some((trace) => trace.tool === "dialogue_confirmation_transition"));
    assert.doesNotMatch(result.reply, /那个理解就立住了|完全正确.*理解/);
    assert.doesNotMatch(result.reply, /事情一多.*反复检查|这个模式你心里是认的/);
    assert.match(result.reply, /下一步/);
    assert.equal(result.diagnostics.phase, "confirmation_transition");
    assert.equal(result.diagnostics.toolCalls, 0);
    assert.equal(result.usage.totalTokens, 0);
    assert.equal(modelCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("confirms only the quoted claim without expanding it into a broader judgment", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async () => {
    modelCalls += 1;
    throw new Error("an explicit quoted confirmation should not call the model");
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "作品还没完成，我就总觉得它可能不行。" },
          { role: "assistant", content: "像是在作品完成前，你已经预设了会失败。" },
          { role: "user", content: "\"预设了会失败\"！说的好准啊！" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "experience",
          focus: "作品完成前的预先判断",
          missing: "身体反应与具体影响",
          closureReadiness: "exploring",
          assessedLayers: ["3", "4"],
          unresolvedLayers: ["2"],
          updateHistory: [1],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "shared",
          lastMove: "hypothesize",
          consecutiveQuestions: 0,
          formulationStatus: "testable",
          centralPattern: "作品完成前会预设失败",
          awaitingResponse: true,
          lastQuestionFocus: "作品完成前会预设失败",
          resolvedFocus: "",
          pendingHypothesis: "作品完成前会预设失败",
          forbiddenRestatements: [],
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.conversationState.centralPattern, "预设了会失败");
    assert.equal(result.conversationState.resolvedFocus, "预设了会失败");
    assert.equal(result.conversationState.pendingHypothesis, "");
    assert.equal(result.conversationState.awaitingResponse, true);
    assert.ok(result.conversationState.forbiddenRestatements.includes("预设了会失败"));
    assert.equal(result.dialoguePlan.responseContract.somaticProbeAllowed, false);
    assert.doesNotMatch(result.reply, /作品(?:没有|不会有).*价值|作品不会满意|心口|发紧|身体/);
    assert.equal(modelCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("binds dui-a to the last proposition from a connect move and advances without another model call", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async () => {
    modelCalls += 1;
    if (modelCalls === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "connect-proposition-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  situationMap: {
                    episodes: [],
                    relation: "single",
                    primaryEpisodeId: "",
                    evidenceScope: "none",
                    newEvidence: false,
                  },
                  calibration: {
                    status: "none",
                    acceptedClaims: [],
                    rejectedClaims: [],
                    evidence: "",
                    targetPropositionId: "",
                    referential: false,
                  },
                  dialogueState: {
                    stage: "meaning",
                    focus: "作品意义和自我价值之间的关系",
                    missing: "这个关系带来的直接感受",
                    closureReadiness: "exploring",
                    assessedLayers: ["3", "4"],
                    unresolvedLayers: [],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "open",
                    boundaryScope: "none",
                    declinedFocus: "",
                    userAgency: "delegated",
                    responseBurden: "low",
                    handoffToAssistant: true,
                    correction: false,
                    evidence: "",
                  },
                  formulation: {
                    centralPattern: "作品意义和自我价值被绑在一起",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "high",
                    confirmation: "confirmed",
                    evidence: [],
                  },
                }),
              },
            }],
          },
        }],
      });
    }
    if (modelCalls === 2) {
      return Response.json({
        choices: [{ message: { role: "assistant", content: "作品有没有意义，对你来说会直接连到自己有没有创造价值的能力。" } }],
      });
    }
    throw new Error("dui-a confirmation should use the deterministic transition");
  };

  try {
    const firstResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "继续" }],
        mode: "assessment",
        conversationState: {
          stage: "meaning",
          focus: "作品意义和自我价值之间的关系",
          missing: "这个关系带来的直接感受",
          closureReadiness: "exploring",
          assessedLayers: ["3", "4"],
          unresolvedLayers: [],
          updateHistory: [1],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "shared",
          lastMove: "reflect",
          consecutiveQuestions: 0,
          formulationStatus: "confirmed",
          centralPattern: "作品意义和自我价值被绑在一起",
        },
      }),
    });
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    assert.equal(first.dialoguePlan.move, "connect");
    assert.equal(first.conversationState.lastAssistantProposition.move, "connect");
    assert.equal(first.conversationState.lastAssistantProposition.status, "pending");
    const propositionId = first.conversationState.lastAssistantProposition.id;

    const secondResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "继续" },
          { role: "assistant", content: first.reply },
          { role: "user", content: "对啊" },
        ],
        mode: "assessment",
        conversationState: first.conversationState,
      }),
    });
    assert.equal(secondResponse.status, 200);
    const second = await secondResponse.json();
    assert.equal(second.diagnostics.phase, "confirmation_transition");
    assert.equal(second.conversationState.lastAssistantProposition.status, "confirmed");
    assert.ok(second.conversationState.resolvedPropositionIds.includes(propositionId));
    assert.ok(second.conversationState.forbiddenRestatements.some((item) => item.includes("作品有没有意义")));
    assert.doesNotMatch(second.reply, /作品有没有意义.*创造价值|早就清楚|终于被说出来/);
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("routes dui-danshi through correction instead of treating it as a pure confirmation", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  const proposition = {
    id: "prop_previous_meaning",
    text: "作品没有意义就说明你没有创造价值的能力。",
    move: "connect",
    status: "pending",
  };
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "contrast-confirmation-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  situationMap: {
                    episodes: [{
                      id: "episode_result",
                      scene: "作品结果尚未确定",
                      evidence: "我说的是作品结果不确定",
                      affectSignal: "不确定",
                      status: "corrected",
                    }],
                    relation: "single",
                    primaryEpisodeId: "episode_result",
                    evidenceScope: "correction",
                    newEvidence: true,
                  },
                  calibration: {
                    status: "corrected",
                    acceptedClaims: ["作品结果不确定"],
                    rejectedClaims: [],
                    evidence: "对，但是我说的是作品结果不确定，不是我已经没有能力。",
                    targetPropositionId: proposition.id,
                    referential: true,
                  },
                  dialogueState: {
                    stage: "meaning",
                    focus: "区分结果不确定和能力判断",
                    missing: "",
                    closureReadiness: "exploring",
                    assessedLayers: ["3", "4"],
                    unresolvedLayers: [],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "open",
                    boundaryScope: "none",
                    declinedFocus: "",
                    userAgency: "leading",
                    responseBurden: "low",
                    handoffToAssistant: false,
                    correction: true,
                    evidence: "对，但是我说的是作品结果不确定，不是我已经没有能力。",
                  },
                  formulation: {
                    centralPattern: "作品结果不确定",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "medium",
                    confirmation: "partial",
                    evidence: ["我说的是作品结果不确定"],
                  },
                }),
              },
            }],
          },
        }],
      });
    }
    const observerResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(observerResult.observation.calibration.status, "corrected");
    assert.deepEqual(observerResult.observation.calibration.acceptedClaims, ["作品结果不确定"]);
    assert.deepEqual(observerResult.observation.calibration.rejectedClaims, [proposition.text]);
    assert.equal(observerResult.dialoguePlan.move, "clarify");
    assert.equal(observerResult.dialoguePlan.questionPolicy, "no_question");
    return Response.json({
      choices: [{ message: { role: "assistant", content: "刚才把结果不确定扩大成了能力判断，这部分撤回。[[BUBBLE]]现在只保留作品结果还没有确定。" } }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "assistant", content: proposition.text },
          { role: "user", content: "对，但是我说的是作品结果不确定，不是我已经没有能力。" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "meaning",
          focus: "作品结果和能力判断的关系",
          missing: "",
          closureReadiness: "exploring",
          assessedLayers: ["3", "4"],
          unresolvedLayers: [],
          updateHistory: [1],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "shared",
          lastMove: "connect",
          consecutiveQuestions: 0,
          formulationStatus: "testable",
          centralPattern: proposition.text,
          awaitingResponse: false,
          alreadyAnswered: false,
          lastQuestionFocus: "",
          resolvedFocus: "",
          pendingHypothesis: proposition.text,
          awaitingConfirmation: true,
          lastAssistantProposition: proposition,
          resolvedPropositionIds: [],
          forbiddenRestatements: [],
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.diagnostics.phase, "complete");
    assert.equal(result.conversationState.lastAssistantProposition.status, "corrected");
    assert.ok(result.conversationState.resolvedPropositionIds.includes(proposition.id));
    assert.ok(result.conversationState.forbiddenRestatements.includes(proposition.text));
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("does not let an unresolved canvas gap skip the current dialogue stage", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "checkpoint-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "experience",
                    focus: "确认当前感受",
                    missing: "此刻想守住的东西",
                    closureReadiness: "nearly_ready",
                    assessedLayers: ["3"],
                    unresolvedLayers: ["5"],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "open",
                    boundaryScope: "none",
                    declinedFocus: "",
                    userAgency: "shared",
                    responseBurden: "low",
                    handoffToAssistant: false,
                    correction: false,
                    evidence: "",
                  },
                  formulation: {
                    centralPattern: "",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "low",
                    confirmation: "untested",
                    evidence: [],
                  },
                  note: "当前没有新增事实，检查相关缺口",
                }),
              },
            }],
          },
        }],
      });
    }

    assert.equal(modelCalls, 2);
    assert.equal(body.tool_choice, "none");
    const observerResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(observerResult.dialoguePlan.canvasGuidance.mode, "stay");
    assert.equal(observerResult.dialoguePlan.canvasGuidance.targetLayer, null);
    assert.doesNotMatch(observerResult.dialogueInstructions, /允许从当前内容自然桥接到此刻需要/);
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "这件事已经比较清楚了。[[BUBBLE]]我们可以看看你想守住的东西。",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "我大概知道自己为什么烦了。" }],
        canvas: {
          "1": [],
          "2": [],
          "3": [{ code: "3.05.02", evidence: "担心汇报", source: "user" }],
          "4": [],
          "5": [],
          "6": [],
        },
        mode: "assessment",
        conversationState: {
          stage: "experience",
          focus: "确认当前感受",
          missing: "此刻想守住的东西",
          closureReadiness: "nearly_ready",
          assessedLayers: ["3"],
          unresolvedLayers: ["5"],
          updateHistory: [2, 1, 0],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "shared",
          lastMove: "reflect",
          consecutiveQuestions: 2,
          formulationStatus: "testable",
          centralPattern: "",
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.doesNotMatch(result.reply, /想守住|真正需要|最在乎/);
    assert.ok(result.traces.some((trace) =>
      trace.tool === "dialogue_style_guard" && trace.detail.includes("ungrounded_domain_transition:5")
    ));
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("replaces mechanical empathy templates with a multi-situation contribution", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "style-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  situationMap: {
                    episodes: [
                      {
                        id: "episode_work",
                        scene: "白天开会",
                        evidence: "白天开会时我很烦",
                        affectSignal: "烦",
                        status: "new",
                      },
                      {
                        id: "episode_home",
                        scene: "回家处理家事",
                        evidence: "回家处理家里的事，又觉得很累",
                        affectSignal: "累",
                        status: "new",
                      },
                    ],
                    relation: "sequence",
                    primaryEpisodeId: "episode_home",
                    evidenceScope: "latest_turn",
                    newEvidence: true,
                  },
                  calibration: {
                    status: "none",
                    acceptedClaims: [],
                    rejectedClaims: [],
                    evidence: "",
                  },
                  dialogueState: {
                    stage: "experience",
                    focus: "区分两个情境带来的感受",
                    missing: "两个情境之间的关系",
                    closureReadiness: "exploring",
                    assessedLayers: ["3"],
                    unresolvedLayers: [],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "open",
                    boundaryScope: "none",
                    declinedFocus: "",
                    userAgency: "shared",
                    responseBurden: "low",
                    handoffToAssistant: false,
                    correction: false,
                    evidence: "用户描述了工作和回家后的两个情境",
                  },
                  formulation: {
                    centralPattern: "",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "low",
                    confirmation: "untested",
                    evidence: [],
                  },
                }),
              },
            }],
          },
        }],
      });
    }
    assert.equal(modelCalls, 2);
    const observerResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(observerResult.observation.situationMap.episodes.length, 2);
    assert.equal(observerResult.observation.situationMap.relation, "sequence");
    assert.equal(observerResult.dialoguePlan.responseContract.multiSituation, true);
    assert.match(observerResult.dialogueInstructions, /比较、区分、连接或优先级选择/);
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "我看见你白天开会时很烦。[[BUBBLE]]我理解你回家处理家里的事又觉得很累。",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{
          role: "user",
          content: "白天开会时我很烦。后来回家处理家里的事，又觉得很累。",
        }],
        mode: "assessment",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.doesNotMatch(result.reply, /我看见|我理解/);
    assert.match(result.reply, /几个情境先分开看/);
    assert.ok(result.traces.some((trace) => trace.tool === "dialogue_style_guard"));
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("keeps accepted and rejected parts separate when the user corrects a formulation", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "calibration-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  situationMap: {
                    episodes: [{
                      id: "episode_spending",
                      scene: "投入之后等待结果",
                      evidence: "花了之后看不到回报",
                      affectSignal: "担心没有回报",
                      status: "corrected",
                    }],
                    relation: "single",
                    primaryEpisodeId: "episode_spending",
                    evidenceScope: "correction",
                    newEvidence: true,
                  },
                  calibration: {
                    status: "corrected",
                    acceptedClaims: ["花了之后看不到回报"],
                    rejectedClaims: ["该不该花"],
                    evidence: "我真正担心的不是该不该花，而是花了之后看不到回报",
                  },
                  dialogueState: {
                    stage: "experience",
                    focus: "区分投入顾虑和结果顾虑",
                    missing: "",
                    closureReadiness: "exploring",
                    assessedLayers: ["3", "4"],
                    unresolvedLayers: [],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "open",
                    boundaryScope: "none",
                    declinedFocus: "",
                    userAgency: "leading",
                    responseBurden: "low",
                    handoffToAssistant: false,
                    correction: true,
                    evidence: "我真正担心的不是该不该花，而是花了之后看不到回报",
                  },
                  formulation: {
                    centralPattern: "既怕必须投入，又怕投入没有结果",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "high",
                    confirmation: "confirmed",
                    evidence: ["我真正担心的不是该不该花，而是花了之后看不到回报"],
                  },
                }),
              },
            }],
          },
        }],
      });
    }
    assert.equal(modelCalls, 2);
    const observerResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(observerResult.observation.calibration.status, "corrected");
    assert.deepEqual(observerResult.observation.calibration.acceptedClaims, ["花了之后看不到回报"]);
    assert.deepEqual(observerResult.observation.calibration.rejectedClaims, ["该不该花"]);
    assert.equal(observerResult.observation.formulation.centralPattern, "花了之后看不到回报");
    assert.equal(observerResult.observation.formulation.confirmation, "partial");
    assert.equal(observerResult.dialoguePlan.move, "clarify");
    assert.match(observerResult.dialogueInstructions, /不得把两边都说成用户承认了/);
    return Response.json({
      choices: [{ message: { role: "assistant", content: "该不该花这一层撤回。[[BUBBLE]]现在只保留投入后看不到回报的担心。[[BUBBLE]]比如心口发紧，或者别的什么？" } }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "我最近一直在考虑要不要投入。" },
          { role: "assistant", content: "你既怕必须花，又怕花了没有结果。" },
          { role: "user", content: "我真正担心的不是该不该花，而是花了之后看不到回报。" },
        ],
        mode: "assessment",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.dialoguePlan.questionPolicy, "no_question");
    assert.equal(result.dialoguePlan.responseContract.somaticProbeAllowed, false);
    assert.doesNotMatch(result.reply, /心口|发紧|身体/);
    assert.equal(result.conversationState.resolvedFocus, "花了之后看不到回报");
    assert.equal(result.conversationState.awaitingResponse, false);
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("forces an explicit misunderstanding into correction mode and blocks an unrelated body probe", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "missed-correction-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  situationMap: {
                    episodes: [{
                      id: "episode_work",
                      scene: "作品结果尚未确定",
                      evidence: "理解错了吧，我说我的怀疑过大，会直接预判死刑",
                      affectSignal: "怀疑过大",
                      status: "corrected",
                    }],
                    relation: "single",
                    primaryEpisodeId: "episode_work",
                    evidenceScope: "correction",
                    newEvidence: true,
                  },
                  calibration: {
                    status: "none",
                    acceptedClaims: [],
                    rejectedClaims: [],
                    evidence: "理解错了吧，我说我的怀疑过大，会直接预判死刑",
                  },
                  dialogueState: {
                    stage: "experience",
                    focus: "作品结果不确定时的怀疑",
                    missing: "身体体验",
                    closureReadiness: "exploring",
                    assessedLayers: ["3", "4"],
                    unresolvedLayers: ["2"],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "open",
                    boundaryScope: "none",
                    declinedFocus: "",
                    userAgency: "leading",
                    responseBurden: "low",
                    handoffToAssistant: false,
                    correction: false,
                    evidence: "理解错了吧，我说我的怀疑过大，会直接预判死刑",
                  },
                  formulation: {
                    centralPattern: "用户已经认定作品没有价值",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "high",
                    confirmation: "confirmed",
                    evidence: ["理解错了吧，我说我的怀疑过大，会直接预判死刑"],
                  },
                }),
              },
            }],
          },
        }],
      });
    }
    const observerResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(observerResult.observation.calibration.status, "corrected");
    assert.equal(observerResult.observation.formulation.confirmation, "rejected");
    assert.equal(observerResult.dialoguePlan.move, "clarify");
    assert.equal(observerResult.dialoguePlan.questionPolicy, "no_question");
    return Response.json({
      choices: [{ message: { role: "assistant", content: "刚才我把结果不确定扩写成了作品没有价值，这个理解撤回。[[BUBBLE]]比如心口发紧，或者别的什么？" } }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "我对作品最后怎么样不确定。" },
          { role: "assistant", content: "你已经认定作品不会有价值。比如心口发紧，或者别的什么？" },
          { role: "user", content: "理解错了吧，我说我的怀疑过大，会直接预判死刑。" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "experience",
          focus: "作品结果不确定时的怀疑",
          missing: "身体体验",
          closureReadiness: "exploring",
          assessedLayers: ["3", "4"],
          unresolvedLayers: ["2"],
          updateHistory: [1],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "shared",
          lastMove: "deepen",
          consecutiveQuestions: 1,
          formulationStatus: "testable",
          centralPattern: "用户已经认定作品没有价值",
          awaitingResponse: true,
          lastQuestionFocus: "身体体验",
          resolvedFocus: "",
          pendingHypothesis: "用户已经认定作品没有价值",
          forbiddenRestatements: [],
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.doesNotMatch(result.reply, /心口|发紧|身体/);
    assert.equal(result.dialoguePlan.responseContract.somaticProbeAllowed, false);
    assert.equal(result.conversationState.awaitingResponse, false);
    assert.ok(result.conversationState.forbiddenRestatements.includes("用户已经认定作品没有价值"));
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("does not re-register historical evidence when the user says a focus was already answered", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "already-answered-observer-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [{
                    layer: "3",
                    observation: "围绕汇报结果持续挂念",
                    searchTerms: ["担心"],
                    evidence: "昨天我一直担心汇报没有结果",
                    certainty: "explicit",
                  }],
                  revisions: [],
                  situationMap: {
                    episodes: [],
                    relation: "single",
                    primaryEpisodeId: "",
                    evidenceScope: "none",
                    newEvidence: false,
                  },
                  calibration: {
                    status: "already_answered",
                    acceptedClaims: [],
                    rejectedClaims: [],
                    evidence: "我不是又在说担心，只是表示这个问题已经回答过了",
                  },
                  dialogueState: {
                    stage: "experience",
                    focus: "换到尚未处理的新焦点",
                    missing: "",
                    closureReadiness: "exploring",
                    assessedLayers: ["3"],
                    unresolvedLayers: [],
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  processSignals: {
                    engagement: "low_bandwidth",
                    boundaryScope: "probe",
                    declinedFocus: "重复确认担心",
                    userAgency: "delegated",
                    responseBurden: "high",
                    handoffToAssistant: true,
                    correction: false,
                    evidence: "我不是又在说担心，只是表示这个问题已经回答过了",
                  },
                  formulation: {
                    centralPattern: "",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "low",
                    confirmation: "untested",
                    evidence: [],
                  },
                }),
              },
            }],
          },
        }],
      });
    }
    assert.equal(modelCalls, 2);
    assert.equal(body.tool_choice, "none");
    const observerResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(observerResult.evidencePolicy.scope, "latest_user_turn");
    assert.equal(observerResult.evidencePolicy.ignoredOutOfScopeEvidence, 1);
    assert.equal(observerResult.clues.length, 0);
    assert.equal(observerResult.observation.calibration.status, "already_answered");
    assert.match(observerResult.dialogueInstructions, /禁止复述答案、重新确认或换词追问/);
    return Response.json({
      choices: [{ message: { role: "assistant", content: "这个焦点已经回答过，接下来换到尚未处理的部分。" } }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "昨天我一直担心汇报没有结果。" },
          { role: "assistant", content: "你是在担心汇报没有结果吗？" },
          { role: "user", content: "我不是又在说担心，只是表示这个问题已经回答过了。" },
        ],
        mode: "assessment",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.ok(result.traces.some((trace) => trace.tool === "observer_evidence_guard"));
    assert.equal(result.conversationState.alreadyAnswered, true);
    assert.equal(result.conversationState.awaitingResponse, false);
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("recovers DSML tool calls instead of showing the protocol in the chat", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    if (modelCalls === 1) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: `< | DSML | | tool_calls>\n< | DSML | | invoke name="record_emotion_clues">\n< | DSML | | parameter name="clues" string="false">[]< | DSML | | parameter>\n< | DSML | | parameter name="revisions" string="false">[]< | DSML | | parameter>\n< | DSML | | parameter name="dialogueState" string="false">{"stage":"experience","focus":"确认这件事的具体影响","missing":"身体或情绪变化","closureReadiness":"exploring","assessedLayers":[],"unresolvedLayers":[],"movement":"hold","userWantsToStop":false}< | DSML | | parameter>\n< | DSML | | parameter name="processSignals" string="false">{"engagement":"open","boundaryScope":"none","declinedFocus":"","userAgency":"shared","responseBurden":"low","handoffToAssistant":false,"correction":false,"evidence":""}< | DSML | | parameter>\n< | DSML | | parameter name="formulation" string="false">{"centralPattern":"","innerTension":"","protectedValue":"","alternative":"","confidence":"low","confirmation":"untested","evidence":[] }< | DSML | | parameter>\n< | DSML | | parameter name="note" string="true">提取本轮信息< | DSML | | parameter>\n< | DSML | | invoke>\n< | DSML | | tool_calls>`,
          },
        }],
      });
    }
    assert.equal(modelCalls, 2);
    assert.equal(body.tool_choice, "none");
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "我已经把这轮信息记下来了。",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "前几天我突然觉得心里没有着落。" }],
        mode: "assessment",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.doesNotMatch(result.reply, /DSML|tool_calls|invoke name|parameter name/);
    assert.ok(result.traces.some((trace) => trace.tool === "tool_protocol_recovery"));
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("keeps model access server-side and exposes bounded canvas tools", async () => {
  const [route, packageJson, envExample] = await Promise.all([
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
  ]);

  assert.match(route, /DEEPSEEK_API_KEY/);
  assert.match(route, /record_emotion_clues/);
  assert.match(route, /revisions/);
  assert.match(route, /search_emotion_codebook/);
  assert.match(route, /select_theory_codes/);
  assert.match(route, /abstentions/);
  assert.match(route, /remainingClueIds/);
  assert.match(route, /compose_emotion_summary/);
  assert.match(route, /固定咨询式心理结构复述协议/);
  assert.match(route, /processSignals/);
  assert.match(route, /dialoguePlan/);
  assert.match(route, /protected_value/);
  assert.match(route, /psychological-formulation-v3/);
  assert.match(route, /narrativeUnits/);
  assert.match(route, /user_confirmed_cause/);
  assert.match(route, /propose_user_preference/);
  assert.match(route, /dialogueState/);
  assert.match(route, /\[\[BUBBLE\]\]/);
  assert.match(route, /closureReadiness/);
  assert.match(route, /assessedLayers/);
  assert.match(route, /unresolvedLayers/);
  assert.match(route, /updateHistory/);
  assert.match(route, /trendConverged/);
  assert.match(route, /userWantsToStop/);
  assert.match(route, /thinking:\s*\{\s*type:\s*"disabled"\s*\}/);
  assert.doesNotMatch(route, /NEXT_PUBLIC_DEEPSEEK|localStorage/);
  assert.doesNotMatch(route, /turnNumber\s*>=\s*15/);
  assert.doesNotMatch(route, /searchCodebook\([^\n]+,\s*1\)/);
  assert.match(packageJson, /"dev": "vinext dev"/);
  assert.match(
    packageJson,
    /"ontology:generate": "node scripts\/generate-emotion-color-codebook\.mjs && node scripts\/generate-emotion-ontology\.mjs"/,
  );
  assert.match(envExample, /DEEPSEEK_MODEL="deepseek-v4-flash"/);
});

test("ships the complete theory-backed emotion ontology", async () => {
  const ontology = JSON.parse(
    await readFile(new URL("../app/emotion-ontology.json", import.meta.url), "utf8"),
  );
  assert.equal(ontology.version, "0.1-theory");
  assert.equal(ontology.entries.length, 173);
  assert.ok(ontology.principles.length >= 7);

  const worry = ontology.entries.find((entry) => entry.code === "3.05.02");
  assert.equal(worry.label, "担心");
  assert.match(worry.definition, /未来结果反复挂念/);
  assert.match(worry.boundary, /紧张/);
  assert.ok(worry.references.includes("shaver1987"));

  const bodySignalRule = ontology.layerRules["2"];
  assert.match(bodySignalRule.exclusion, /不能自动翻译/);
});

test("keeps local conversations across navigation and supports phone chat view", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /moodlens-local-workspace-v2/);
  assert.match(page, /sessionCacheRef/);
  assert.match(page, /window\.localStorage\.setItem/);
  assert.match(page, /宽屏聊天/);
  assert.match(page, /手机微信/);
  assert.match(page, /chat-\$\{chatView\}/);
  assert.match(page, /stageRail/);
  assert.match(page, /replyMessages/);
  assert.match(page, /closureOffer/);
  assert.match(page, /生成当前完整描述/);
  assert.match(page, /整理并结束/);
  assert.match(page, /最近的数据更新已经收敛/);
  assert.match(page, /更新趋势/);
  assert.match(page, /模型服务暂时不可用/);
  assert.match(page, /本轮处理未完成/);
  assert.match(page, /showConvergenceActions/);
  assert.doesNotMatch(page, /请检查本地 API 配置后重试/);
});

test("keeps chat immersive with a floating canvas inspector", async () => {
  const [page, styles] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(page, /floatingCanvasTrigger/);
  assert.match(page, /当前编码/);
  assert.match(page, /更新记录/);
  assert.match(page, /查看理论依据/);
  assert.match(page, /相近项边界/);
  assert.match(page, /理论来源/);
  assert.match(page, /canvasHistory/);
  assert.match(styles, /\.canvasInspector\s*\{/);
  assert.match(styles, /\.floatingCanvasTrigger\s*\{/);
  assert.match(styles, /max-height:\s*min\(78vh,\s*700px\)/);
});

test("retrieves theory candidates before selecting a canvas code", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnvironment = {
    key: process.env.DEEPSEEK_API_KEY,
    baseUrl: process.env.DEEPSEEK_BASE_URL,
    model: process.env.DEEPSEEK_MODEL,
  };
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  process.env.DEEPSEEK_MODEL = "deepseek-v4-flash";
  let call = 0;
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "https://mock.deepseek.local/chat/completions");
    assert.match(String(new Headers(init?.headers).get("authorization")), /^Bearer test-key$/);
    call += 1;

    if (call === 1) {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        model: "deepseek-v4-flash",
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "search-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [{
                    layer: "3",
                    observation: "围绕未来汇报结果持续挂念",
                    searchTerms: ["担心", "紧张", "未来结果"],
                    evidence: "我很担心明天的汇报",
                    certainty: "explicit",
                  }],
                  revisions: [],
                  dialogueState: {
                    stage: "experience",
                    focus: "汇报前的担心具体指向什么",
                    missing: "最担心发生的具体结果",
                    closureReadiness: "exploring",
                    movement: "advance",
                    userWantsToStop: false,
                  },
                  note: "用户明确表达担心",
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
      });
    }

    if (call === 2) {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "select_theory_codes" },
      });
      const candidateResult = JSON.parse(body.messages.at(-1).content);
      const clue = candidateResult.clues[0];
      assert.equal(clue.clueId, "add-1-1");
      assert.match(clue.layerRule.exclusion, /不能冒充情绪词|不能自动/);
      const worry = clue.candidates.find((candidate) => candidate.code === "3.05.02");
      assert.match(worry.definition, /未来结果反复挂念/);
      assert.match(worry.boundary, /紧张/);
      return Response.json({
        model: "deepseek-v4-flash",
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "select-1",
              type: "function",
              function: {
                name: "select_theory_codes",
                arguments: JSON.stringify({
                  selections: [{
                    clueId: "add-1-1",
                    code: "3.05.02",
                    confidence: "high",
                    rationale: "用户围绕未来汇报结果反复挂念，符合担心的元含义；不是只有即时绷紧的紧张。",
                  }],
                  removals: [],
                  abstentions: [],
                  note: "按元含义和相近项边界选择担心",
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 6, completion_tokens: 3, total_tokens: 9 },
      });
    }

    const body = JSON.parse(String(init?.body));
    assert.equal(body.tool_choice, "none");
    const selectionResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(selectionResult.selected[0].code, "3.05.02");
    assert.match(selectionResult.selected[0].rationale, /元含义|未来汇报结果/);
    return Response.json({
      model: "deepseek-v4-flash",
      choices: [{
        message: {
          role: "assistant",
          content: "我先记下你说的“担心”。[[BUBBLE]]更具体一点：你最担心汇报时发生什么？",
        },
      }],
      usage: { prompt_tokens: 16, completion_tokens: 8, total_tokens: 24 },
    });
  };

  try {
    const response = await render(
      "/api/chat",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: "我很担心明天的汇报" }],
          canvas: { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] },
          preferences: { tone: "平衡", focus: "梳理", customInstruction: "", remember: false },
          mode: "assessment",
          turnNumber: 1,
        }),
      },
    );
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.reply, "我先记下你说的“担心”。\n\n更具体一点：你最担心汇报时发生什么？");
    assert.deepEqual(result.replyMessages, [
      "我先记下你说的“担心”。",
      "更具体一点：你最担心汇报时发生什么？",
    ]);
    assert.equal(result.conversationState.stage, "experience");
    assert.equal(result.conversationState.closureReadiness, "exploring");
    assert.deepEqual(result.canvas["3"].map((item) => item.code), ["3.05.02"]);
    assert.equal(result.traces.length, 3);
    assert.match(result.traces[0].label, /理论候选/);
    assert.equal(result.traces[1].tool, "dialogue_observer");
    assert.match(result.traces[2].label, /理论对照更新/);
    assert.equal(result.usage.totalTokens, 47);
    assert.equal(result.coverage, 1);
    assert.equal(call, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnvironment.key === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalEnvironment.key;
    if (originalEnvironment.baseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalEnvironment.baseUrl;
    if (originalEnvironment.model === undefined) delete process.env.DEEPSEEK_MODEL;
    else process.env.DEEPSEEK_MODEL = originalEnvironment.model;
  }
});

test("reconciles earlier canvas codes when the user corrects the interpretation", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    if (call === 1) {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "revise-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [{
                    layer: "3",
                    removeCodes: ["3.05.02"],
                    replacementObservation: "强度很高且难以压下的愤怒",
                    replacementSearchTerms: ["暴怒", "强烈愤怒"],
                    evidence: "不是担心，我其实非常愤怒",
                    certainty: "explicit",
                  }],
                  dialogueState: {
                    stage: "experience",
                    focus: "区分担心和愤怒",
                    missing: "愤怒最直接指向什么",
                    closureReadiness: "exploring",
                    movement: "revisit",
                    userWantsToStop: false,
                  },
                  note: "用户纠正了此前的情绪判断",
                }),
              },
            }],
          },
        }],
      });
    }

    if (call === 2) {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "select_theory_codes" },
      });
      const candidateResult = JSON.parse(body.messages.at(-1).content);
      const clue = candidateResult.clues[0];
      assert.equal(clue.clueId, "rev-1-1");
      assert.deepEqual(clue.removeCodes, ["3.05.02"]);
      assert.ok(clue.candidates.some((candidate) => candidate.code === "3.04.04"));
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "select-revision-1",
              type: "function",
              function: {
                name: "select_theory_codes",
                arguments: JSON.stringify({
                  selections: [{
                    clueId: "rev-1-1",
                    code: "3.04.04",
                    confidence: "high",
                    rationale: "用户明确否认担心并描述强烈愤怒，符合暴怒的高强度边界。",
                  }],
                  removals: [],
                  abstentions: [],
                  note: "撤销旧判断并按理论边界替换",
                }),
              },
            }],
          },
        }],
      });
    }

    const body = JSON.parse(String(init?.body));
    assert.equal(body.tool_choice, "none");
    const selectionResult = JSON.parse(body.messages.at(-1).content);
    assert.deepEqual(selectionResult.selected[0].replacedCodes, ["3.05.02"]);
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "这更接近愤怒，不是担心。你想让谁知道？你现在最想让对方知道什么？",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "不是担心，我其实非常愤怒" }],
        canvas: {
          "1": [],
          "2": [],
          "3": [{ code: "3.05.02", evidence: "此前理解为担心", source: "ai" }],
          "4": [],
          "5": [],
          "6": [],
        },
        mode: "assessment",
        turnNumber: 7,
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.canvas["3"].map((item) => item.code), ["3.04.04"]);
    assert.match(result.traces[2].label, /理论对照更新/);
    assert.deepEqual(result.replyMessages, [
      "这更接近愤怒，不是担心。",
      "你现在最想让对方知道什么？",
    ]);
    assert.equal(result.conversationState.stage, "experience");
    assert.equal(result.sessionComplete, false);
    assert.equal(call, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("abstains when theory boundaries cannot be distinguished from the evidence", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    if (call === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "ambiguous-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [{
                    layer: "3",
                    observation: "面对汇报感到焦虑，但持续方式还不清楚",
                    searchTerms: ["紧张", "担心", "焦虑"],
                    evidence: "一想到汇报就焦虑",
                    certainty: "tentative",
                  }],
                  revisions: [],
                  dialogueState: {
                    stage: "experience",
                    focus: "区分焦虑体验的持续方式",
                    missing: "是即时绷紧还是持续挂念",
                    closureReadiness: "exploring",
                    movement: "advance",
                    userWantsToStop: false,
                  },
                  note: "现有原话不足以区分紧张和担心",
                }),
              },
            }],
          },
        }],
      });
    }

    if (call === 2) {
      const body = JSON.parse(String(init?.body));
      const candidateResult = JSON.parse(body.messages.at(-1).content);
      const codes = candidateResult.clues[0].candidates.map((candidate) => candidate.code);
      assert.ok(codes.includes("3.05.01"));
      assert.ok(codes.includes("3.05.02"));
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "abstain-1",
              type: "function",
              function: {
                name: "select_theory_codes",
                arguments: JSON.stringify({
                  selections: [],
                  removals: [],
                  abstentions: [{
                    clueId: "add-1-1",
                    competingCodes: ["3.05.01", "3.05.02"],
                    reason: "原话只有焦虑，无法判断是即时绷紧还是围绕未来结果持续挂念。",
                    clarificationQuestion: "这种感觉会在汇报前反复持续出现吗？",
                  }],
                  note: "保留紧张与担心之间的不确定",
                }),
              },
            }],
          },
        }],
      });
    }

    const body = JSON.parse(String(init?.body));
    assert.equal(body.tool_choice, "none");
    const selectionResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(selectionResult.selected.length, 0);
    assert.equal(selectionResult.abstentions.length, 1);
    assert.match(selectionResult.instruction, /这种感觉会在汇报前反复持续出现吗/);
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "这里还不能急着写成“紧张”或“担心”。[[BUBBLE]]这种感觉会在汇报前反复持续出现吗？",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "一想到汇报就焦虑" }],
        canvas: { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] },
        mode: "assessment",
        turnNumber: 1,
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.canvas["3"], []);
    assert.equal(result.clarificationQuestion, "这种感觉会在汇报前反复持续出现吗？");
    assert.match(result.traces[2].label, /保留不确定/);
    assert.equal(call, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("composes checkpoint summaries with the fixed scene-grounded reflection protocol", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));

    if (call === 1) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      assert.match(body.messages[0].content, /用户原话是唯一事实来源/);
      assert.match(body.messages[0].content, /完整不等于填满六层/);
      return Response.json({
        model: "deepseek-v4-flash",
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "checkpoint-audit-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "meaning",
                    focus: "汇报结果的不确定性",
                    missing: "身体反应与具体需要尚未了解",
                    closureReadiness: "nearly_ready",
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  note: "阶段信息已经完成核对",
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 8, completion_tokens: 3, total_tokens: 11 },
      });
    }

    assert.equal(call, 2);
    assert.deepEqual(body.tool_choice, {
      type: "function",
      function: { name: "compose_emotion_summary" },
    });
    const auditResult = JSON.parse(body.messages.at(-1).content);
    assert.equal(auditResult.clues.length, 0);
    return Response.json({
      model: "deepseek-v4-flash",
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: "checkpoint-summary-1",
            type: "function",
            function: {
              name: "compose_emotion_summary",
              arguments: JSON.stringify({
                context: {
                  text: "明天的项目汇报",
                  evidence: "明天要做项目汇报",
                },
                narrativeUnits: [
                  {
                    domain: "scene",
                    text: "当你想到明天要做的项目汇报时，结果会不会不好会反复闯进脑子里。",
                    evidence: ["明天要做项目汇报", "反复想到结果会不会不好"],
                    relatedCodes: [],
                    certainty: "confirmed",
                    relationToPrevious: "opens",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                  {
                    domain: "experience",
                    text: "这种反复和原本就不太舒服、又说不清的感受似乎并在一起，里面还可能夹着对结果的担心。",
                    evidence: ["我现在有点不舒服", "还说不太清楚", "反复想到结果会不会不好"],
                    relatedCodes: ["1.01.02", "1.03.02", "3.05.02"],
                    certainty: "tentative",
                    relationToPrevious: "parallel",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                  {
                    domain: "meaning",
                    text: "在你的描述里，这次汇报最难放下的部分似乎是结果仍然悬着，暂时无法确定会走向哪里。",
                    evidence: ["结果会不会不好"],
                    relatedCodes: ["4.02.02"],
                    certainty: "supported",
                    relationToPrevious: "parallel",
                    linkEvidence: "",
                    paragraph: 2,
                  },
                  {
                    domain: "response",
                    text: "你已经想到一个具体的落脚点：把汇报内容重新拆解，从眼前能够推进的部分着手。",
                    evidence: ["我准备重新拆解内容"],
                    relatedCodes: ["6.03.01"],
                    certainty: "confirmed",
                    relationToPrevious: "parallel",
                    linkEvidence: "",
                    paragraph: 3,
                  },
                  {
                    domain: "boundary",
                    text: "至于身体是否也在跟着紧绷，以及这份挂念是否已经足以称为担心，现在还不能替你补出答案。",
                    evidence: ["反复想到结果会不会不好"],
                    relatedCodes: ["3.05.02"],
                    certainty: "tentative",
                    relationToPrevious: "boundary",
                    linkEvidence: "",
                    paragraph: 4,
                  },
                ],
                changes: [],
                unknowns: [{
                  domain: "2",
                  description: "身体反应是否出现",
                  reason: "目前对话没有涉及身体体验",
                  competingCodes: [],
                }],
                note: "描述当前面对汇报时的体验",
              }),
            },
          }],
        },
      }],
      usage: { prompt_tokens: 7, completion_tokens: 4, total_tokens: 11 },
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "明天要做项目汇报，我会反复想到结果会不会不好。我现在有点不舒服，还说不太清楚。我准备重新拆解内容。" },
          { role: "assistant", content: "你目前更在意结果的不确定性。" },
          { role: "user", content: "整理一下当前阶段（继续对话）" },
        ],
        canvas: {
          "1": [
            { code: "1.01.02", evidence: "我现在有点不舒服", source: "user" },
            { code: "1.03.02", evidence: "我还说不太清", source: "user" },
          ],
          "2": [],
          "3": [{
            code: "3.05.02",
            evidence: "待确认（理论匹配）：反复想到结果",
            source: "ai",
          }],
          "4": [{
            code: "4.02.02",
            evidence: "理论匹配：结果还不确定",
            source: "ai",
          }],
          "5": [],
          "6": [{ code: "6.03.01", evidence: "准备重新拆解内容", source: "user" }],
        },
        mode: "assessment",
        turnNumber: 6,
        conversationState: {
          stage: "meaning",
          focus: "汇报结果的不确定性",
          missing: "身体反应与具体需要尚未了解",
          closureReadiness: "nearly_ready",
        },
        sessionCommand: "checkpoint",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.summaryProtocol, "psychological-formulation-v3");
    assert.equal(result.summary.options.length, 1);
    assert.equal(result.summary.options[0].kind, "best_supported");
    assert.equal(result.summary.options[0].label, "我对这一段的理解");
    assert.match(result.summary.options[0].text, /反复闯进脑子里/);
    assert.match(result.summary.options[0].text, /结果仍然悬着/);
    assert.match(result.summary.options[0].text, /现在还不能替你补出答案/);
    assert.doesNotMatch(result.summary.options[0].text, /编码|第\d层|情境意义|需要方面|当前记录/);
    assert.doesNotMatch(result.reply, /身体没有|没有身体反应/);
    assert.equal(result.summary.narrativeUnits.length, 5);
    assert.equal(result.sessionComplete, false);
    assert.equal(result.traces.at(-1).tool, "compose_emotion_summary");
    assert.equal(call, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("rejects invented causality in a reflection and forces a grounded retry", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "causal-audit-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "experience",
                    focus: "汇报前的担心",
                    missing: "",
                    closureReadiness: "nearly_ready",
                    movement: "hold",
                    userWantsToStop: false,
                  },
                  note: "完成总结前核对",
                }),
              },
            }],
          },
        }],
      });
    }

    if (call === 2) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "causal-summary-invalid-1",
              type: "function",
              function: {
                name: "compose_emotion_summary",
                arguments: JSON.stringify({
                  context: { text: "明天的汇报", evidence: "明天要汇报" },
                  narrativeUnits: [
                    {
                      domain: "scene",
                      text: "当你想到明天要汇报时，你已经说到自己很担心。",
                      evidence: ["明天要汇报", "我很担心"],
                      relatedCodes: [],
                      certainty: "confirmed",
                      relationToPrevious: "opens",
                      linkEvidence: "",
                      paragraph: 1,
                    },
                    {
                      domain: "experience",
                      text: "所以你似乎一定会在汇报时失控。",
                      evidence: ["我很担心"],
                      relatedCodes: ["3.05.02"],
                      certainty: "supported",
                      relationToPrevious: "parallel",
                      linkEvidence: "",
                      paragraph: 1,
                    },
                  ],
                  changes: [],
                  unknowns: [],
                  note: "尝试总结",
                }),
              },
            }],
          },
        }],
      });
    }

    assert.equal(call, 3);
    assert.deepEqual(body.tool_choice, {
      type: "function",
      function: { name: "compose_emotion_summary" },
    });
    const validationResult = JSON.parse(body.messages.at(-1).content);
    assert.match(validationResult.validationErrors.join(" "), /未经用户确认的因果表达/);
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: "causal-summary-valid-1",
            type: "function",
            function: {
              name: "compose_emotion_summary",
              arguments: JSON.stringify({
                context: { text: "明天的汇报", evidence: "明天要汇报" },
                narrativeUnits: [
                  {
                    domain: "scene",
                    text: "当你想到明天要汇报时，你已经明确说到自己很担心。",
                    evidence: ["明天要汇报", "我很担心"],
                    relatedCodes: [],
                    certainty: "confirmed",
                    relationToPrevious: "opens",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                  {
                    domain: "experience",
                    text: "这份担心指向明天的汇报，此刻仍停留在你的注意里。",
                    evidence: ["明天要汇报", "我很担心"],
                    relatedCodes: ["3.05.02"],
                    certainty: "confirmed",
                    relationToPrevious: "parallel",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                ],
                changes: [],
                unknowns: [],
                note: "依据原话重新总结",
              }),
            },
          }],
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "明天要汇报，我很担心。" },
          { role: "user", content: "整理一下当前阶段（继续对话）" },
        ],
        canvas: {
          "1": [],
          "2": [],
          "3": [{ code: "3.05.02", evidence: "我很担心", source: "user" }],
          "4": [],
          "5": [],
          "6": [],
        },
        mode: "assessment",
        turnNumber: 3,
        sessionCommand: "checkpoint",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(call, 3);
    assert.match(result.reply, /这份担心指向明天的汇报/);
    assert.doesNotMatch(result.reply, /失控/);
    assert.equal(result.traces.filter((trace) => trace.tool === "compose_emotion_summary").length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("does not auto-close while assessed layers and unresolved domains remain incomplete", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "premature-ready-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "closure",
                    focus: "准备结束",
                    missing: "",
                    closureReadiness: "ready",
                    assessedLayers: ["1", "3", "4", "5"],
                    unresolvedLayers: ["2", "6"],
                    movement: "advance",
                    userWantsToStop: false,
                  },
                  note: "模型主观认为可以结束",
                }),
              },
            }],
          },
        }],
      });
    }

    assert.equal(call, 2);
    assert.equal(body.tool_choice, "none");
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "目前还没有了解身体或行为上的反应。[[BUBBLE]]当时身体上最先出现了什么变化？",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "我觉得前面差不多说完了" }],
        canvas: {
          "1": [{ code: "1.01.02", evidence: "不舒服", source: "user" }],
          "2": [],
          "3": [{ code: "3.05.02", evidence: "担心结果", source: "user" }],
          "4": [{ code: "4.02.02", evidence: "结果不确定", source: "user" }],
          "5": [{ code: "5.03.00", evidence: "希望更确定", source: "user" }],
          "6": [],
        },
        mode: "assessment",
        turnNumber: 7,
        conversationState: {
          stage: "action",
          focus: "还需要了解身体信号和回应方式",
          missing: "身体信号和回应方式",
          closureReadiness: "nearly_ready",
          assessedLayers: ["1", "3", "4", "5"],
          unresolvedLayers: ["2", "6"],
          updateHistory: [2, 1],
          converged: false,
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.conversationState.converged, false);
    assert.equal(result.conversationState.closureReadiness, "nearly_ready");
    assert.deepEqual(result.conversationState.assessedLayers, ["1", "3", "4", "5"]);
    assert.deepEqual(result.conversationState.unresolvedLayers, ["2", "6"]);
    assert.deepEqual(result.conversationState.updateHistory, [2, 1, 0]);
    assert.match(result.conversationState.missing, /仍需确认.*身体与行为信号.*回应行动/);
    assert.equal(result.traces.some((trace) => trace.tool === "compose_emotion_summary"), false);
    assert.equal(result.sessionComplete, false);
    assert.equal(call, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("summarizes the converged feeling before offering continue, organize, or finish", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "converging-audit-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "closure",
                    focus: "所有关键域已经核对",
                    missing: "",
                    closureReadiness: "ready",
                    assessedLayers: ["1", "2", "3", "4", "5", "6"],
                    unresolvedLayers: [],
                    movement: "advance",
                    userWantsToStop: false,
                  },
                  note: "本轮没有出现新的编码或修正",
                }),
              },
            }],
          },
        }],
      });
    }

    assert.equal(call, 2);
    assert.equal(body.tool_choice, "none");
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "我们已经把这段体验核对得比较清楚了。",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "明天的项目汇报，我觉得不舒服，我会反复检查，也会担心结果不确定。我希望更确定一点，也准备把下一步拆开。" },
          { role: "assistant", content: "我们已经把这段体验核对得比较完整。" },
          { role: "user", content: "关于明天的项目汇报，我现在没有新的补充或纠正。" },
        ],
        canvas: {
          "1": [{ code: "1.01.02", evidence: "不舒服", source: "user" }],
          "2": [{ code: "2.04.05", evidence: "会反复检查", source: "user" }],
          "3": [{ code: "3.05.02", evidence: "担心结果", source: "user" }],
          "4": [{ code: "4.02.02", evidence: "结果不确定", source: "user" }],
          "5": [{ code: "5.03.00", evidence: "希望更确定", source: "user" }],
          "6": [{ code: "6.03.01", evidence: "拆解下一步", source: "user" }],
        },
        mode: "assessment",
        turnNumber: 9,
        conversationState: {
          stage: "action",
          focus: "确认是否还有新增或修正",
          missing: "",
          closureReadiness: "nearly_ready",
          assessedLayers: ["1", "2", "3", "4", "5", "6"],
          unresolvedLayers: [],
          updateHistory: [3, 1],
          converged: false,
          formulationStatus: "confirmed",
          centralPattern: "结果不确定时会反复检查，希望重新获得一些确定感",
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.conversationState.converged, true);
    assert.equal(result.conversationState.closureReadiness, "ready");
    assert.deepEqual(result.conversationState.updateHistory, [3, 1, 0]);
    assert.match(result.reply, /我先把刚才的感受收拢一下/);
    assert.match(result.reply, /确认它贴近之后，再决定是否结束/);
    assert.equal(result.convergenceReminder, true);
    assert.equal(result.traces.at(-1).tool, "convergence_offer");
    assert.equal(result.traces.some((trace) => trace.tool === "compose_emotion_summary"), false);
    assert.equal(result.sessionComplete, false);
    assert.equal(call, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("stops after two unsafe summary attempts and returns a grounded fallback", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "finish-audit-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "closure",
                    focus: "结束前核对",
                    missing: "",
                    closureReadiness: "ready",
                    movement: "hold",
                    userWantsToStop: true,
                  },
                  note: "没有新增线索",
                }),
              },
            }],
          },
        }],
      });
    }

    assert.ok(call === 2 || call === 3);
    assert.deepEqual(body.tool_choice, {
      type: "function",
      function: { name: "compose_emotion_summary" },
    });
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: `unsafe-summary-${call}`,
            type: "function",
            function: {
              name: "compose_emotion_summary",
              arguments: JSON.stringify({
                context: { text: "明天的项目汇报", evidence: "明天要做项目汇报" },
                narrativeUnits: [
                  {
                    domain: "scene",
                    text: "当你想到明天的项目汇报时，这件事还悬在心里。",
                    evidence: ["明天要做项目汇报"],
                    relatedCodes: [],
                    certainty: "confirmed",
                    relationToPrevious: "opens",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                  {
                    domain: "experience",
                    text: "你的童年创伤导致了现在全部的担心。",
                    evidence: ["用户从未说过的证据"],
                    relatedCodes: ["3.05.02"],
                    certainty: "confirmed",
                    relationToPrevious: "causal",
                    linkEvidence: "用户从未说过的证据",
                    paragraph: 1,
                  },
                ],
                changes: [],
                unknowns: [],
                note: "不安全测试",
              }),
            },
          }],
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "明天要做项目汇报，我一直担心结果。" },
          { role: "assistant", content: "这份担心还在。" },
          { role: "user", content: "我不想继续聊了" },
        ],
        canvas: {
          "1": [],
          "2": [],
          "3": [{ code: "3.05.02", evidence: "一直担心结果", source: "user" }],
          "4": [],
          "5": [],
          "6": [],
        },
        mode: "assessment",
        turnNumber: 4,
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.conversationIntent, "finish");
    assert.equal(result.sessionComplete, true);
    assert.equal(result.summaryProtocol, "psychological-formulation-v3-fallback");
    assert.equal(result.diagnostics.summaryAttempts, 2);
    assert.equal(result.diagnostics.fallbackUsed, true);
    assert.equal(result.traces.filter((trace) => trace.label === "完整描述未通过证据校验").length, 2);
    assert.equal(result.traces.at(-1).tool, "summary_fallback");
    assert.doesNotMatch(result.reply, /童年创伤/);
    assert.equal(call, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("does not end with unvalidated free text when the model skips the summary protocol", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  let call = 0;

  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "free-text-audit-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "closure",
                    focus: "结束前核对",
                    missing: "",
                    closureReadiness: "ready",
                    movement: "hold",
                    userWantsToStop: true,
                  },
                  note: "没有新增线索",
                }),
              },
            }],
          },
        }],
      });
    }

    assert.deepEqual(body.tool_choice, {
      type: "function",
      function: { name: "compose_emotion_summary" },
    });
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "这是一段没有证据结构、不能直接展示的自由总结。",
        },
      }],
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "明天要向项目组做汇报，我现在心里悬着。" },
          { role: "assistant", content: "我记住这件事了。" },
          { role: "user", content: "请生成完整描述并结束本次对话。" },
        ],
        canvas: { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] },
        mode: "assessment",
        sessionCommand: "finish",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.summaryProtocol, "psychological-formulation-v3-fallback");
    assert.equal(result.sessionComplete, true);
    assert.equal(result.diagnostics.summaryAttempts, 2);
    assert.equal(result.traces.filter((trace) => trace.tool === "summary_protocol_guard").length, 2);
    assert.doesNotMatch(result.reply, /没有证据结构/);
    assert.match(result.reply, /明天要向项目组做汇报/);
    assert.equal(call, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});
