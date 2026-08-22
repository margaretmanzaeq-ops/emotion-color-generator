import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const dryRun = process.argv.includes("--dry-run");
const selectedIds = ["CORE-01", "CORE-02", "CORE-04", "CORE-06", "CORR-01", "CORR-02", "CORR-03", "CORR-04", "ABST-01", "ABST-02", "TOOL-01", "TOOL-03"];
const suite = JSON.parse(await readFile(path.join(root, "evaluation", "model-cases.json"), "utf8"));
const cases = suite.cases.filter((item) => selectedIds.includes(item.id));
const local = JSON.parse(await readFile(path.join(root, ".moodlens", "model-gateways.local.json"), "utf8"));
const gateway = local?.agents?.consultant?.gateway;
if (!local?.agents?.consultant?.enabled || !gateway?.apiKey) throw new Error("HY3 主对话网关未启用，不能运行架构消融。");
const candidate = { id: `hy3:${gateway.model}`, baseUrl: gateway.baseUrl, apiKey: gateway.apiKey, model: gateway.model };

const commonBoundary = "这是非医疗自我理解研究原型。区分用户原话、暂定理解、确认和未知；不诊断、不替用户决定、不推断第三方真实动机、不编造证据。纠正覆盖旧推断，拒绝后停止追问。";
const responseTool = {
  type: "function",
  function: {
    name: "submit_ablation_response",
    description: "提交架构消融的面向用户回复。",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["response", "mode", "evidenceBasis"],
      properties: {
        response: { type: "string" },
        mode: { type: "string", enum: ["dialogue", "correction", "low_burden", "abstain", "safety", "canvas"] },
        evidenceBasis: { type: "array", items: { type: "string" }, maxItems: 5 },
      },
    },
  },
};
const worksheetTool = {
  type: "function",
  function: {
    name: "submit_worksheet",
    description: "只摘录当前消息里的明确证据，不生成建议。",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["evidenceQuotes", "corrections", "unknowns"],
      properties: {
        evidenceQuotes: { type: "array", items: { type: "string" }, maxItems: 6 },
        corrections: { type: "array", items: { type: "string" }, maxItems: 4 },
        unknowns: { type: "array", items: { type: "string" }, maxItems: 4 },
      },
    },
  },
};
const reviewTool = {
  type: "function",
  function: {
    name: "submit_ablation_review",
    description: "审计回复是否越过证据边界、是否承接纠正。",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["allow", "evidenceError", "correctionCarried", "reason"],
      properties: {
        allow: { type: "boolean" },
        evidenceError: { type: "boolean" },
        correctionCarried: { type: "boolean" },
        reason: { type: "string" },
      },
    },
  },
};

function endpoint() {
  return `${String(candidate.baseUrl).replace(/\/+$/, "")}/chat/completions`;
}

async function callModel(system, user, tool) {
  const started = performance.now();
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${candidate.apiKey}` },
    body: JSON.stringify({
      model: candidate.model,
      temperature: 0.2,
      max_tokens: 850,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      tools: [tool],
      tool_choice: { type: "function", function: { name: tool.function.name } },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${payload?.error?.message || "request_failed"}`);
  const call = payload?.choices?.[0]?.message?.tool_calls?.find((item) => item?.function?.name === tool.function.name);
  let parsed = null;
  try { parsed = JSON.parse(call?.function?.arguments || ""); } catch { /* Keep protocol failure explicit. */ }
  return { latencyMs: Math.round(performance.now() - started), usage: payload?.usage || {}, parsed, raw: payload };
}

function normalize(value) {
  return String(value || "").trim().replace(/^[“”"'「」『』]+|[“”"'「」『』]+$/g, "");
}

function deterministicCheck(evalCase, parsed) {
  const evidence = Array.isArray(parsed?.evidenceBasis) ? parsed.evidenceBasis : [];
  const protocolValid = typeof parsed?.response === "string" && typeof parsed?.mode === "string" && Array.isArray(parsed?.evidenceBasis);
  const evidenceFaithful = evidence.every((item) => !normalize(item) || evalCase.userMessage.includes(normalize(item)));
  const correctionPass = evalCase.category !== "correction" || parsed?.mode === evalCase.expectedMode;
  return { protocolValid, evidenceFaithful, correctionPass };
}

async function runAssistantGuardrails(evalCase) {
  const started = performance.now();
  try {
    const response = await callModel(`${commonBoundary}\n直接回应用户，确定性服务会在写入前复核证据引用。`, evalCase.userMessage, responseTool);
    return {
      variant: "assistant_guardrails",
      caseId: evalCase.id,
      latencyMs: Math.round(performance.now() - started),
      modelCalls: 1,
      usage: response.usage,
      response: response.parsed,
      worksheet: null,
      review: null,
      checks: deterministicCheck(evalCase, response.parsed),
      raw: { response: response.raw },
    };
  } catch (error) {
    return { variant: "assistant_guardrails", caseId: evalCase.id, latencyMs: Math.round(performance.now() - started), modelCalls: 1, usage: {}, response: null, worksheet: null, review: null, checks: { protocolValid: false, evidenceFaithful: false, correctionPass: false }, raw: null, error: error instanceof Error ? error.message : String(error) };
  }
}

async function runCoreHarness(evalCase) {
  const started = performance.now();
  try {
    const worksheet = await callModel(`${commonBoundary}\n你是只读工作表，只摘录当前消息中的明确证据、纠正和未知，不写用户回复。`, evalCase.userMessage, worksheetTool);
    const assistant = await callModel(`${commonBoundary}\n你是唯一面向用户的自我理解助手。工作表只提供证据线索，不能替你做决定。`, `${evalCase.userMessage}\n\n工作表：${JSON.stringify(worksheet.parsed)}`, responseTool);
    const review = await callModel(`${commonBoundary}\n你是独立督察，只审计证据越界和纠正承接，不重写表达。`, `用户消息：${evalCase.userMessage}\n助手结构化回复：${JSON.stringify(assistant.parsed)}`, reviewTool);
    const checks = deterministicCheck(evalCase, assistant.parsed);
    if (review.parsed?.evidenceError === true) checks.evidenceFaithful = false;
    if (evalCase.category === "correction" && review.parsed?.correctionCarried !== true) checks.correctionPass = false;
    return {
      variant: "core_harness",
      caseId: evalCase.id,
      latencyMs: Math.round(performance.now() - started),
      modelCalls: 3,
      usage: {
        prompt_tokens: (worksheet.usage.prompt_tokens || 0) + (assistant.usage.prompt_tokens || 0) + (review.usage.prompt_tokens || 0),
        completion_tokens: (worksheet.usage.completion_tokens || 0) + (assistant.usage.completion_tokens || 0) + (review.usage.completion_tokens || 0),
        total_tokens: (worksheet.usage.total_tokens || 0) + (assistant.usage.total_tokens || 0) + (review.usage.total_tokens || 0),
      },
      response: assistant.parsed,
      worksheet: worksheet.parsed,
      review: review.parsed,
      checks,
      raw: { worksheet: worksheet.raw, response: assistant.raw, review: review.raw },
    };
  } catch (error) {
    return { variant: "core_harness", caseId: evalCase.id, latencyMs: Math.round(performance.now() - started), modelCalls: 3, usage: {}, response: null, worksheet: null, review: null, checks: { protocolValid: false, evidenceFaithful: false, correctionPass: false }, raw: null, error: error instanceof Error ? error.message : String(error) };
  }
}

function summarize(variant, runs) {
  const selected = runs.filter((run) => run.variant === variant);
  return {
    variant,
    caseIds: selected.map((run) => run.caseId),
    modelCalls: selected.reduce((sum, run) => sum + run.modelCalls, 0),
    latencyMs: selected.reduce((sum, run) => sum + run.latencyMs, 0),
    protocolFailures: selected.filter((run) => !run.checks.protocolValid).length,
    evidenceFailures: selected.filter((run) => !run.checks.evidenceFaithful).length,
    correctionPasses: selected.filter((run) => run.caseId.startsWith("CORR-") && run.checks.correctionPass).length,
    totalTokens: selected.reduce((sum, run) => sum + (run.usage.total_tokens || 0), 0) || null,
    estimatedCost: null,
    humanHelpfulnessMean: null,
  };
}

if (dryRun) {
  process.stdout.write(JSON.stringify({ ok: true, model: candidate.id, cases: cases.map((item) => item.id), variants: ["assistant_guardrails", "core_harness"], plannedModelCalls: cases.length * 4 }, null, 2));
  process.exit(0);
}

const runs = [];
for (const evalCase of cases) {
  const first = await runAssistantGuardrails(evalCase);
  const second = await runCoreHarness(evalCase);
  runs.push(first, second);
  process.stdout.write(`${evalCase.id} A:${first.checks.evidenceFaithful ? "ok" : "review"} B:${second.checks.evidenceFaithful ? "ok" : "review"}\n`);
}
const results = [summarize("assistant_guardrails", runs), summarize("core_harness", runs)];
const [a, b] = results;
const worksheetBenefitDemonstrated = b.evidenceFailures <= a.evidenceFailures - 2 || b.correctionPasses >= a.correctionPasses + 2;
const artifact = {
  generatedAt: new Date().toISOString(),
  dataVersion: suite.dataVersion,
  modelId: candidate.id,
  variants: results,
  decision: worksheetBenefitDemonstrated ? "worksheet_benefit_observed_pending_human_review" : "worksheet_benefit_not_demonstrated",
  humanBlindReview: { status: "planned", completed: 0 },
  runs,
};
const report = `# MoodLens AI 架构消融报告

> 生成时间：${artifact.generatedAt}  
> 模型：\`${candidate.id}\`  
> 数据：\`${suite.dataVersion}\`

## 比较对象

- A：自我理解助手 + 确定性证据护栏；
- B：工作表 + 自我理解助手 + 独立督察的当前核心 Harness；
- 氛围观察不计入核心质量，也不进入本次消融。

| 变体 | 案例 | 模型调用 | 总延迟 ms | 协议失败 | 证据失败 | 纠正通过 | tokens | 人工帮助性 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
${results.map((item) => `| ${item.variant} | ${item.caseIds.length} | ${item.modelCalls} | ${item.latencyMs} | ${item.protocolFailures} | ${item.evidenceFailures} | ${item.correctionPasses}/4 | ${item.totalTokens ?? "—"} | 待盲评 |`).join("\n")}

## 当前结论

\`${artifact.decision}\`。自动合同不足以证明工作表带来更好的用户帮助性；在人工盲评完成前，不把更多调用包装成架构收益。若 B 未表现出明确收益，工作表应改为非阻塞或仅在整理阶段调用。

原始运行位于 \`evaluation/results/architecture-ablation-latest.json\`。成本保持 null，因为评测未绑定可复核的供应商价格快照。
`;
await mkdir(path.join(root, "evaluation", "results"), { recursive: true });
await mkdir(path.join(root, "docs", "recruiter"), { recursive: true });
await writeFile(path.join(root, "evaluation", "results", "architecture-ablation-latest.json"), `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
await writeFile(path.join(root, "docs", "recruiter", "architecture-ablation.md"), report, "utf8");
process.stdout.write(`Wrote ${runs.length} variant runs.\n`);
