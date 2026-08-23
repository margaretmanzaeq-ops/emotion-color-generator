import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function render(pathname = "/", init = {}) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);

  const requestUrl = /^https?:\/\//i.test(pathname) ? pathname : `http://localhost${pathname}`;
  return worker.fetch(
    new Request(requestUrl, init),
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

test("server-renders the single self-understanding conversation entry", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>MoodLens AI · 可修正的自我理解对话<\/title>/i);
  assert.match(html, /自我理解对话/);
  assert.doesNotMatch(html, /角色扮演入口|直接记录入口/);
  assert.match(html, /编码记录/);
  assert.match(html, /MoodLens AI · Relational Environment/);
  assert.match(html, /把一段经历说清楚，把理解留给自己/);
  assert.match(html, /userExperience/);
  assert.match(html, /conversationEnvironment/);
  assert.match(html, /reviewRail/);
  assert.match(html, /产品说明/);
  assert.match(html, /任务 · 关联 · 模型连接/);
  assert.match(html, /理论基础/);
  assert.match(html, /文献 · 编码 · 完整词表/);
  assert.doesNotMatch(html, /productMenu/);
  assert.doesNotMatch(html, /Your site is taking shape|Building your site|vinext-starter/i);
});

test("renders the literature-grounded theory foundation, full ontology explorer, and reviewer downloads", async () => {
  const response = await render("/theory");
  assert.equal(response.status, 200);
  const html = await response.text();
  const [pageSource, workbenchSource, theoryData, catalog, csv, ontologyDownload, readingGuide, bibtex] = await Promise.all([
    readFile(new URL("../app/theory/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/theory/theory-workbench.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/theory/theory-data.ts", import.meta.url), "utf8"),
    readFile(new URL("../knowledge/ontology/sources/literature-catalog.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../public/downloads/moodlens-emotion-codebook-v0.1.csv", import.meta.url), "utf8"),
    readFile(new URL("../public/downloads/moodlens-emotion-ontology-v0.1.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../public/downloads/moodlens-theory-reading-guide.md", import.meta.url), "utf8"),
    readFile(new URL("../public/downloads/moodlens-references.bib", import.meta.url), "utf8"),
  ]);

  assert.match(html, /从情绪理论到/);
  assert.match(html, /可修正的编码系统/);
  assert.match(html, /定向文献综述 · 非诊断量表/);
  assert.match(html, /“难受”不是一个等待被 AI 猜中的标签/);
  assert.match(html, /从“七步往下走”改为“六域同时核对”/);
  assert.match(html, /六个经验域，一套明确的解释权限/);
  assert.match(html, /完整编码审阅器/);
  assert.match(html, /文献不是装饰/);
  assert.match(html, /下载可复核资料/);
  assert.match(html, /本站不重新分发受版权保护的论文和图书 PDF/);
  assert.doesNotMatch(html, /PLOS ONE, 18\(1\), e0278101/);

  assert.match(workbenchSource, /3\.05\.02/);
  assert.match(workbenchSource, /检索代码、名称、定义或来源/);
  assert.match(workbenchSource, /条目级来源链/);
  assert.match(theoryData, /ontologyEntries\.filter/);
  assert.equal(catalog.items.length, 12);
  assert.equal(catalog.items.filter((item) => item.ontologyKey).length, 11);
  assert.equal(catalog.items.find((item) => item.id === "zupan2023").doi, "10.1017/langcog.2022.24");
  assert.equal(ontologyDownload.entries.length, 173);
  assert.equal(csv.trim().split(/\r?\n/).length, 174);
  assert.match(readingGuide, /开放获取论文只链接到作者、期刊或公共学术档案/);
  assert.equal((bibtex.match(/^@/gm) ?? []).length, 12);
  assert.match(pageSource, /moodlens-emotion-codebook-v0\.1\.csv/);
});

test("provides a reviewer-facing read-only Agent runtime page and safe status endpoint", async () => {
  const pageResponse = await render("/settings/api");
  assert.equal(pageResponse.status, 200);
  const page = await pageResponse.text();
  assert.match(page, /Agent 运行架构/);
  assert.match(page, /评审只读视图/);
  assert.match(page, /咨询师 Agent/);
  assert.match(page, /调查工作表 Agent/);
  assert.match(page, /督察 Agent/);
  assert.match(page, /氛围观察 Agent/);
  assert.match(page, /Agent 之间如何协作/);
  assert.match(page, /网站服务端/);
  assert.match(page, /与其它 Agent 的关联/);
  assert.doesNotMatch(page, /检测并写入项目文件|清除当前 Agent|type="password"/);
  const settingsSource = await readFile(new URL("../app/settings/api/page.tsx", import.meta.url), "utf8");
  assert.match(settingsSource, /fetch\("\/api\/agent-runtime"/);
  assert.doesNotMatch(settingsSource, /method:\s*"POST"|method:\s*"DELETE"|apiKey/);

  const runtimeResponse = await render("/api/agent-runtime");
  assert.equal(runtimeResponse.status, 200);
  const runtime = await runtimeResponse.json();
  assert.deepEqual(Object.keys(runtime.agents), ["consultant", "worksheet", "supervision", "atmosphere"]);
  assert.equal(runtime.execution, "server_side_cloudflare_worker");
  assert.equal(runtime.services.imageGeneration.availability, "local_only");
  assert.equal("apiKey" in runtime.agents.consultant, false);
  assert.doesNotMatch(JSON.stringify(runtime), /Bearer|sk-|API_KEY/i);

  const statusResponse = await render("/api/model-gateway");
  assert.equal(statusResponse.status, 200);
  const status = await statusResponse.json();
  assert.deepEqual(Object.keys(status.agents), ["consultant", "worksheet", "supervision"]);
  assert.equal(typeof status.agents.consultant.configured, "boolean");
  assert.ok(["local_file", "environment", "none"].includes(status.agents.consultant.source));
  assert.equal("apiKey" in status.agents.consultant.gateway, false);
  assert.equal(typeof status.agents.consultant.gateway.hasApiKey, "boolean");
  assert.doesNotMatch(JSON.stringify(status), /Bearer|sk-/i);

  const invalidResponse = await render("/api/model-gateway", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      role: "consultant",
      modelGateway: {
        provider: "custom",
        baseUrl: "https://example.com/v1",
        model: "",
      },
    }),
  });
  assert.equal(invalidResponse.status, 400);
  const invalid = await invalidResponse.json();
  assert.equal(invalid.code, "gateway_not_configured");
  assert.doesNotMatch(JSON.stringify(invalid), /apiKey|Bearer|sk-/i);

  const failedHealthResponse = await render("/api/model-gateway", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      role: "consultant",
      modelGateway: {
        provider: "custom",
        baseUrl: "http://127.0.0.1:9/v1",
        apiKey: "test-key-that-must-not-leak",
        model: "test-model",
      },
    }),
  });
  assert.equal(failedHealthResponse.status, 502);
  const failedHealthText = await failedHealthResponse.text();
  assert.doesNotMatch(failedHealthText, /test-key-that-must-not-leak|Bearer/i);
  const failedHealth = JSON.parse(failedHealthText);
  assert.match(failedHealth.code, /^consultant_connection_/);
  assert.equal(failedHealth.health.checks.length, 4);
  assert.deepEqual(failedHealth.health.checks.map((check) => check.id), [
    "connection",
    "chat",
    "tool_protocol",
    "canvas_protocol",
  ]);
  const afterFailedHealth = await (await render("/api/model-gateway")).json();
  assert.equal(afterFailedHealth.agents.consultant.enabled, false);
  assert.equal(afterFailedHealth.agents.consultant.source, "local_file");
  assert.equal(afterFailedHealth.agents.consultant.gateway.hasApiKey, true);
  assert.equal("apiKey" in afterFailedHealth.agents.consultant.gateway, false);
  const previousConsultantEnvironment = {
    key: process.env.CONSULTANT_API_KEY,
    baseUrl: process.env.CONSULTANT_BASE_URL,
    model: process.env.CONSULTANT_MODEL,
  };
  try {
    process.env.CONSULTANT_API_KEY = "environment-key-must-not-be-used";
    process.env.CONSULTANT_BASE_URL = "https://environment-fallback.example/v1";
    process.env.CONSULTANT_MODEL = "environment-fallback-model";
    const failedConsultantStatus = await (await render("/api/chat")).json();
    assert.equal(failedConsultantStatus.configured, false);
    assert.match(failedConsultantStatus.configurationFailure.code, /^consultant_connection_/);
    assert.notEqual(failedConsultantStatus.model, "environment-fallback-model");
  } finally {
    if (previousConsultantEnvironment.key === undefined) delete process.env.CONSULTANT_API_KEY;
    else process.env.CONSULTANT_API_KEY = previousConsultantEnvironment.key;
    if (previousConsultantEnvironment.baseUrl === undefined) delete process.env.CONSULTANT_BASE_URL;
    else process.env.CONSULTANT_BASE_URL = previousConsultantEnvironment.baseUrl;
    if (previousConsultantEnvironment.model === undefined) delete process.env.CONSULTANT_MODEL;
    else process.env.CONSULTANT_MODEL = previousConsultantEnvironment.model;
  }
  const clearAfterHealth = await render("/api/model-gateway?role=consultant", { method: "DELETE" });
  assert.equal(clearAfterHealth.status, 200);

  const missingRoleResponse = await render("/api/model-gateway", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(missingRoleResponse.status, 400);
  assert.equal((await missingRoleResponse.json()).code, "invalid_agent_role");

  const remoteResponse = await render("http://example.test/api/model-gateway");
  assert.equal(remoteResponse.status, 403);
  assert.equal((await remoteResponse.json()).code, "local_settings_only");

  const atmosphereStatusResponse = await render("/api/atmosphere-gateway");
  assert.equal(atmosphereStatusResponse.status, 200);
  const atmosphereStatus = await atmosphereStatusResponse.json();
  assert.equal(atmosphereStatus.agent.role, "atmosphere");
  assert.equal(typeof atmosphereStatus.agent.configured, "boolean");
  assert.ok(["local_file", "environment", "none"].includes(atmosphereStatus.agent.source));
  assert.equal("apiKey" in atmosphereStatus.agent.gateway, false);
  assert.equal(typeof atmosphereStatus.agent.gateway.hasApiKey, "boolean");
  assert.doesNotMatch(JSON.stringify(atmosphereStatus), /Bearer|sk-/i);

  const invalidAtmosphereResponse = await render("/api/atmosphere-gateway", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      modelGateway: {
        provider: "custom",
        baseUrl: "https://example.com/v1",
        model: "",
      },
    }),
  });
  assert.equal(invalidAtmosphereResponse.status, 400);
  assert.equal((await invalidAtmosphereResponse.json()).code, "gateway_not_configured");

  const originalFetch = globalThis.fetch;
  const atmosphereHealthRequests = [];
  try {
    globalThis.fetch = async (_input, init = {}) => {
      const requestBody = JSON.parse(String(init.body));
      atmosphereHealthRequests.push(requestBody);
      const requestedTool = requestBody.tool_choice?.function?.name;
      const toolCall = requestedTool === "lookup_atmosphere_codebook"
        ? {
            id: "health-lookup",
            type: "function",
            function: {
              name: requestedTool,
              arguments: JSON.stringify({ evidenceQuotes: ["有点担心"], layers: ["3"], limit: 6 }),
            },
          }
        : {
            id: "health-emit",
            type: "function",
            function: {
              name: requestedTool,
              arguments: JSON.stringify({
                decision: "change",
                changeRelation: "shift",
                signals: [{
                  code: "3.05.02",
                  evidence: [{ turnId: "health-user", quote: "有点担心" }],
                  epistemicStatus: "direct",
                  salience: "medium",
                }],
                withdrawSignalIds: [],
                semanticField: {
                  energy: "medium",
                  clarity: "soft",
                  pressure: "held",
                  motionGesture: "hover",
                  spatialTendency: "hold",
                },
                uncertaintyCode: "none",
                closureNodes: [],
              }),
            },
          };
      return Response.json({
        model: "test-atmosphere-tool-model",
        choices: [{ message: { content: null, tool_calls: [toolCall] } }],
      });
    };
    const passedAtmosphereHealthResponse = await render("/api/atmosphere-gateway", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        modelGateway: {
          provider: "custom",
          baseUrl: "https://mock-atmosphere.example/v1",
          apiKey: "test-atmosphere-key-that-must-not-leak",
          model: "test-atmosphere-tool-model",
        },
      }),
    });
    assert.equal(passedAtmosphereHealthResponse.status, 200);
    const passedAtmosphereHealth = await passedAtmosphereHealthResponse.json();
    assert.equal(passedAtmosphereHealth.ok, true);
    assert.equal(passedAtmosphereHealth.enabled, true);
    assert.equal(passedAtmosphereHealth.code, "atmosphere_toolchain_passed");
    assert.equal(atmosphereHealthRequests.length, 2);
    assert.equal(atmosphereHealthRequests[0].tool_choice.function.name, "lookup_atmosphere_codebook");
    assert.equal(atmosphereHealthRequests[1].tool_choice.function.name, "emit_atmosphere_event");
    assert.doesNotMatch(JSON.stringify(passedAtmosphereHealth), /test-atmosphere-key-that-must-not-leak|Bearer/i);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const failedAtmosphereHealthResponse = await render("/api/atmosphere-gateway", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      modelGateway: {
        provider: "custom",
        baseUrl: "http://127.0.0.1:9/v1",
        apiKey: "test-atmosphere-key-that-must-not-leak",
        model: "test-atmosphere-model",
      },
    }),
  });
  assert.equal(failedAtmosphereHealthResponse.status, 502);
  assert.doesNotMatch(await failedAtmosphereHealthResponse.text(), /test-atmosphere-key-that-must-not-leak|Bearer/i);
  const afterFailedAtmosphereHealth = await (await render("/api/atmosphere-gateway")).json();
  assert.equal(afterFailedAtmosphereHealth.agent.enabled, false);
  assert.equal(afterFailedAtmosphereHealth.agent.gateway.hasApiKey, true);
  assert.equal("apiKey" in afterFailedAtmosphereHealth.agent.gateway, false);
  const clearAtmosphereAfterHealth = await render("/api/atmosphere-gateway", { method: "DELETE" });
  assert.equal(clearAtmosphereAfterHealth.status, 200);

  const remoteAtmosphereResponse = await render("http://example.test/api/atmosphere-gateway");
  assert.equal(remoteAtmosphereResponse.status, 403);
  assert.equal((await remoteAtmosphereResponse.json()).code, "local_settings_only");

  const [store, atmosphereStore, chat, worksheet, supervision, packageScript, gitignore] = await Promise.all([
    readFile(new URL("../lib/local-model-gateway-store.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/local-atmosphere-gateway-store.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/worksheet/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/supervision/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../scripts/package-demo.mjs", import.meta.url), "utf8"),
    readFile(new URL("../.gitignore", import.meta.url), "utf8"),
  ]);
  assert.match(store, /sanitizeLocalGatewayFile/);
  assert.match(store, /writeSidecar/);
  assert.match(store, /writeFile\(temporary/);
  assert.match(store, /rename\(temporary, file\)/);
  assert.match(atmosphereStore, /atmosphere-gateway\.local\.json/);
  assert.match(atmosphereStore, /readLocalAtmosphereModelGateway/);
  assert.match(chat, /readLocalModelGatewayState\("consultant"\)/);
  assert.match(chat, /consultant_configuration_failed/);
  assert.match(chat, /readLocalModelGateway\("supervision"\)/);
  assert.match(worksheet, /readLocalModelGateway\("worksheet"\)/);
  assert.match(supervision, /readLocalModelGateway\("supervision"\)/);
  assert.match(packageScript, /\.moodlens/);
  assert.match(gitignore, /\/\.moodlens\//);
});

test("keeps Hy image generation local, bounded, and free of exposed keys", async () => {
  const settings = await render("/api/image-generation/config");
  assert.equal(settings.status, 200);
  const state = await settings.json();
  assert.equal(state.model, "hy-image-v3");
  assert.equal(typeof state.configured, "boolean");
  assert.equal("apiKey" in state, false);
  assert.equal(typeof state.usage.attempts, "number");
  assert.equal(state.usage.warningAt, Math.ceil(state.usage.dailyLimit * 0.8));
  assert.doesNotMatch(JSON.stringify(state), /Bearer|sk-/i);

  const invalid = await render("/api/image-generation", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ conversationId: "test-thread", selections: [], style: "abstract" }),
  });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).code, "invalid_image_selection");

  const remote = await render("http://example.test/api/image-generation/config");
  assert.equal(remote.status, 403);
  assert.equal((await remote.json()).code, "local_image_generation_only");

  const [route, configRoute, assets, page] = await Promise.all([
    readFile(new URL("../app/api/image-generation/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/image-generation/config/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/generated-image-assets.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(route, /hy-image-v3/);
  assert.match(route, /1024x1024/);
  assert.match(route, /AI生成·MoodLens/);
  assert.match(route, /maximumRequestBytes/);
  assert.match(route, /maximumImageBytes/);
  assert.match(route, /generationInFlight/);
  assert.match(configRoute, /keyPreview/);
  assert.match(assets, /indexedDB\.open/);
  assert.match(page, /querySelectorAll\("img"\)/);
  assert.match(page, /image_load_failed/);
});

test("uses Dots controls and bounded semantic retries for consultant health", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("api-key"), "dots-test-key");
    assert.equal(headers.get("authorization"), null);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "dots3-note-prev");
    assert.equal(body.stream, false);
    assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });
    assert.equal("thinking" in body, false);

    if (calls === 1) {
      return Response.json({ model: "dots3-note-prev", choices: [{ message: { role: "assistant", content: "" } }] });
    }
    if (calls === 2) {
      return Response.json({ model: "dots3-note-prev", choices: [{ message: { role: "assistant", content: "MOODLENS_OK" } }] });
    }
    if (calls === 3) {
      return Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        type: "function",
        function: { name: "moodlens_protocol_probe", arguments: JSON.stringify({ ack: "moodlens" }) },
      }] } }] });
    }
    if (calls === 4) {
      assert.equal(body.temperature, 0.65);
      assert.deepEqual(Object.keys(body.tools[0].function.parameters.properties), [
        "clueIds",
        "decisionTypes",
        "codes",
        "confidences",
        "relations",
        "relationEvidence",
        "rationales",
        "note",
      ]);
      return Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        type: "function",
        function: { name: "select_theory_codes", arguments: JSON.stringify({
          clueIds: [],
          decisionTypes: [],
          codes: [],
          confidences: [],
          relations: [],
          relationEvidence: [],
          rationales: [],
        }) },
      }] } }] });
    }
    if (calls === 5) {
      assert.equal(body.temperature, 0.65);
      assert.equal(body.tools[0].function.parameters.properties.decisions, undefined);
      return Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        type: "function",
        function: { name: "select_theory_codes", arguments: JSON.stringify({
          clueIds: ["health-clue-1"],
          decisionTypes: ["select"],
          codes: ["3.05.00"],
          confidences: ["medium"],
          relations: ["enacted"],
          relationEvidence: [""],
          rationales: ["证据与唯一候选相符"],
        }) },
      }] } }] });
    }
    assert.equal(body.temperature, 0.65);
    assert.equal(body.tool_choice, "auto");
    assert.equal(body.tools[0].function.name, "request_emotion_canvas");
    return Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{
      type: "function",
      function: { name: "request_emotion_canvas", arguments: JSON.stringify({
        readinessCode: "natural_pause",
        confirmedUnderstanding: ["焦虑来源已经说清楚"],
        remainingUnknowns: [],
      }) },
    }] } }] });
  };

  try {
    const response = await render("/api/model-gateway", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        role: "consultant",
        modelGateway: {
          provider: "custom",
          baseUrl: "https://note3-prev-api.askdiandian.com/v1",
          apiKey: "dots-test-key",
          model: "dots3-note-prev",
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.code, "consultant_four_level_check_passed");
    assert.equal(result.enabled, true);
    assert.equal(calls, 6);
    assert.match(result.health.checks.find((check) => check.id === "chat").message, /重试后通过/);
    assert.match(result.health.checks.find((check) => check.id === "canvas_protocol").message, /主动请求页面提供整理、继续和结束选项/);
  } finally {
    globalThis.fetch = originalFetch;
    await render("/api/model-gateway?role=consultant", { method: "DELETE" });
  }
});

test("checks HY3 tagged canvas arguments and autonomous closure with production consultant temperature", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "hy3");
    if (calls === 1) {
      return Response.json({ model: "hy3", choices: [{ message: { role: "assistant", content: "MOODLENS_OK" } }] });
    }
    if (calls === 2) {
      return Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        type: "function",
        function: { name: "moodlens_protocol_probe", arguments: JSON.stringify({ ack: "moodlens" }) },
      }] } }] });
    }
    assert.equal(body.temperature, 0.65);
    if (calls === 3) {
      return Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        type: "function",
        function: {
          name: "select_theory_codes",
          arguments: `${JSON.stringify({ remainingClueIds: ["health-clue-1"] })}<tool_calls:hy3-test><tool_call:hy3-test>select_theory_codes<tool_sep:hy3-test><arg_key:hy3-test>decisions</arg_key:hy3-test><arg_value:hy3-test>${JSON.stringify({
            clueId: "health-clue-1",
            decision: "select",
            code: "3.05.00",
            confidence: "high",
            rationale: "焦虑证据与唯一候选一致",
          })}</arg_value:hy3-test></tool_call:hy3-test></tool_calls:hy3-test>`,
        },
      }] } }] });
    }
    assert.equal(body.tool_choice, "auto");
    return Response.json({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{
      type: "function",
      function: { name: "request_emotion_canvas", arguments: JSON.stringify({
        readinessCode: "user_requested",
        confirmedUnderstanding: ["焦虑来源已经说清楚"],
        remainingUnknowns: [],
      }) },
    }] } }] });
  };

  try {
    const response = await render("/api/model-gateway", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        role: "consultant",
        modelGateway: {
          provider: "tokenhub",
          baseUrl: "https://tokenhub.tencentmaas.com/v1",
          apiKey: "hy3-test-key",
          model: "hy3",
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.code, "consultant_four_level_check_passed");
    assert.equal(result.enabled, true);
    assert.equal(calls, 4);
  } finally {
    globalThis.fetch = originalFetch;
    await render("/api/model-gateway?role=consultant", { method: "DELETE" });
  }
});

test("renders a code-audited interactive Agent architecture, coupling explorer, and truthful stack", async () => {
  const response = await render("/architecture");
  assert.equal(response.status, 200);
  const html = await response.text();
  const workbench = await readFile(new URL("../app/architecture/workbench.tsx", import.meta.url), "utf8");
  const architectureData = await readFile(new URL("../app/architecture/architecture-data.ts", import.meta.url), "utf8");
  const supervisionSource = await readFile(new URL("../lib/supervision.ts", import.meta.url), "utf8");
  const pageSource = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(html, /Agent 系统架构与运行编排/);
  assert.match(html, /基于当前运行代码重新审计/);
  assert.match(html, /逻辑 Agent 角色/);
  assert.match(html, /确定性 Multi-Agent Harness/);
  assert.match(html, /API 是调用接口，不是 Agent 身份/);
  assert.match(html, /163/);
  assert.match(html, /函数工具合同/);
  assert.match(html, /服务器数据库/);
  assert.match(html, /安全督察是确定性状态机/);
  assert.match(html, /系统组件与耦合/);
  assert.match(html, /直接耦合/);
  assert.match(html, /确定性 Multi-Agent Harness/);
  for (const agent of ["咨询师 Agent", "调查工作表 Agent", "督察 Agent", "氛围观察 Agent"]) {
    assert.match(architectureData, new RegExp(agent));
  }
  for (const tool of [
    "record_emotion_clues", "search_emotion_codebook", "select_theory_codes", "compose_emotion_summary",
    "request_supervision_consult", "request_emotion_canvas", "mark_canvas_inquiry_ready", "submit_worksheet_update",
    "submit_supervision_review", "submit_supervisor_decision", "lookup_atmosphere_codebook", "emit_atmosphere_event",
  ]) {
    assert.match(architectureData, new RegExp(tool));
  }
  assert.match(architectureData, /当前 POST 路由只允许 localhost，公共站点未开放生成/);
  assert.match(architectureData, /没有后端会话数据库、跨设备同步、D1 或 R2/);
  assert.match(architectureData, /Vinext 0\.0\.50 · Vite 8 · Cloudflare Workers ESM/);
  assert.match(architectureData, /83 张专业来源卡仍受审核门控制/);
  assert.match(workbench, /setSelectedId/);
  assert.match(workbench, /直接耦合关系/);
  assert.match(workbench, /Agent 协作矩阵/);
  assert.match(workbench, /技术选择既展示实现，也说明产品阶段/);
  assert.match(workbench, /从招聘 Demo 到生产系统/);
  assert.doesNotMatch(supervisionSource, /retargetLateSupervisionWarning/);
  assert.match(supervisionSource, /expiresAfterTurn/);
  assert.match(pageSource, /supervisionCheckpointStore\.saveIfNewer/);
  assert.doesNotMatch(pageSource, /applySupervisionCheckpoint\(/);
  assert.doesNotMatch(html, /后端架构工具台|精修清单|循环修复/);
  assert.match(html, /href="\/runtime-log"/);

  const knowledge = JSON.parse(
    await readFile(new URL("../app/dialogue-knowledge.json", import.meta.url), "utf8"),
  );
  assert.equal(knowledge.version, "0.1-dialogue-core");
  assert.ok(knowledge.principles.length >= 7);
  assert.ok(knowledge.professionalSourceSlots.length >= 4);
});

test("renders the architecture-linked runtime log without exposing records to model context", async () => {
  const response = await render("/runtime-log");
  assert.equal(response.status, 200);
  const html = await response.text();
  const runtimeSource = await readFile(new URL("../lib/conversation-runtime.ts", import.meta.url), "utf8");
  const logSource = await readFile(new URL("../lib/debug-log-client.ts", import.meta.url), "utf8");
  const retentionSource = await readFile(new URL("../lib/debug-log-retention.ts", import.meta.url), "utf8");
  const logContractSource = await readFile(new URL("../lib/debug-log.ts", import.meta.url), "utf8");
  const workbenchSource = await readFile(new URL("../app/runtime-log/runtime-log-workbench.tsx", import.meta.url), "utf8");
  const architectureSource = await readFile(new URL("../app/architecture/architecture-data.ts", import.meta.url), "utf8");
  const contextSource = await readFile(new URL("../lib/conversation-context.ts", import.meta.url), "utf8");
  assert.match(html, /运行日志/);
  assert.match(html, /装置行动链/);
  assert.match(html, /对话与督察还原/);
  assert.match(html, /它记录系统怎样行动/);
  assert.match(html, /Agent 评估/);
  assert.match(runtimeSource, /window\.location\.pathname/);
  assert.match(runtimeSource, /putDebugTurnRecord/);
  assert.match(runtimeSource, /fetch\("\/api\/chat"/);
  assert.match(runtimeSource, /worksheet_agent/);
  assert.match(runtimeSource, /atmosphere_agent/);
  assert.match(runtimeSource, /supervisor_agent/);
  assert.match(logContractSource, /moodlens_runtime_turn_v1/);
  assert.match(logContractSource, /architectureVersion: "2026-08-23"/);
  assert.match(logContractSource, /capturesHiddenReasoning: false/);
  for (const component of ["consultant_agent", "worksheet_agent", "supervisor_agent", "atmosphere_agent", "runtime_ledger"]) {
    assert.match(workbenchSource, new RegExp(component));
    assert.match(architectureSource, new RegExp(component));
  }
  assert.match(logSource, /moodlens-debug-logs/);
  assert.match(logSource, /selectDebugLogRemovalIds\(all, debugLogRetention\)/);
  assert.match(retentionSource, /ordered\.length - retention\.maxTurns/);
  assert.match(logContractSource, /maxTurns:\s*5_000/);
  assert.doesNotMatch(contextSource, /DebugTurnRecord|moodlens-debug-logs/);
  assert.doesNotMatch(html, /调试日志|调试账本/);
});

test("exposes configurable supervision cadence and skips model review before the interval", async () => {
  const originalInterval = process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS;
  const originalEnabled = process.env.SUPERVISOR_ENABLED;
  process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS = "3";
  process.env.SUPERVISOR_ENABLED = "true";
  try {
    const statusResponse = await render("/api/supervision");
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json();
    assert.deepEqual(status.schedule, { enabled: true, everyNTurns: 3 });

    const reviewResponse = await render("/api/supervision", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: "conversation-a",
        turnId: "turn-1",
        turnNumber: 1,
        contextVersion: 2,
        completedTurns: [],
        context: {
          conversationId: "conversation-a",
          turnId: "turn-1",
          contextVersion: 2,
          recentMessages: [{ role: "user", content: "今天有点累" }],
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 1,
          estimatedCharacters: 5,
          semanticThread: {},
        },
        conversationState: {},
      }),
    });
    assert.equal(reviewResponse.status, 200);
    const result = await reviewResponse.json();
    assert.equal(result.scheduled, false);
    assert.equal(result.reason, "waiting_3_turns");
    assert.equal(result.diagnostics.phase, "schedule_skipped");
  } finally {
    if (originalInterval === undefined) delete process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS;
    else process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS = originalInterval;
    if (originalEnabled === undefined) delete process.env.SUPERVISOR_ENABLED;
    else process.env.SUPERVISOR_ENABLED = originalEnabled;
  }
});

test("runs the supervisor through an independent structured API call", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.SUPERVISOR_API_KEY;
  const originalModel = process.env.SUPERVISOR_MODEL;
  const originalInterval = process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS;
  process.env.SUPERVISOR_API_KEY = "supervisor-test-key";
  process.env.SUPERVISOR_MODEL = "supervisor-test-model";
  process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS = "1";
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    const body = JSON.parse(String(init?.body));
    assert.equal(typeof body.model, "string");
    assert.ok(body.model.length > 0, "supervision should use the resolved local or environment model");
    assert.deepEqual(body.tool_choice, { type: "function", function: { name: "submit_supervision_review" } });
    return Response.json({
      model: body.model,
      usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: "supervision-1",
            type: "function",
            function: {
              name: "submit_supervision_review",
              arguments: JSON.stringify({
                semanticThread: {
                  topic: "工作消耗",
                  anchor: "今天有点累",
                  respondsTo: "先停一下",
                  relation: "elaboration",
                  openLoop: "累的具体来源",
                  continuationGoal: "区分工作量与关系压力",
                  lastAssistantContribution: "可以先分开看工作量和关系压力",
                },
                topicEntries: [
                  {
                    label: "工作量过载",
                    evidence: "今天有点累",
                    relatedLayers: ["1", "3"],
                    priority: "high",
                    priorityReason: "用户直接表达当前状态",
                    explorationGoal: "区分持续工作量与临时疲劳",
                    completionSignals: ["来源已区分", "继续追问没有新信息"],
                  },
                  {
                    label: "关系压力",
                    evidence: "今天有点累",
                    relatedLayers: ["4", "5"],
                    priority: "medium",
                    priorityReason: "咨询师提出但用户尚未展开",
                    explorationGoal: "确认是否真的与关系有关",
                    completionSignals: ["用户确认无关"],
                  },
                ],
                boundary: { scope: "none", declinedFocus: "", initiative: "assistant", engagement: "open" },
                review: {
                  continuity: "ok",
                  autonomy: "ok",
                  evidence: "grounded",
                  entryManagement: "ok",
                  convergence: "ok",
                  observations: ["咨询师提供了具体区分"],
                },
                dialogueControl: {
                  decision: "switch",
                  targetEntryLabel: "工作量过载",
                  reason: "先处理用户直接表达且信息增益更高的入口",
                  questionPolicy: "optional",
                },
                nextTurnBrief: {
                  primaryAim: "沿用户最愿意谈的压力来源继续",
                  suggestions: ["先贡献一个观察，再决定是否提问"],
                  avoid: ["只表达赞同"],
                  hardConstraintCodes: ["user_evidence_only", "no_cross_conversation_memory"],
                },
              }),
            },
          }],
        },
      }],
    });
  };
  try {
    const response = await render("/api/supervision", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: "conversation-a",
        turnId: "turn-1",
        turnNumber: 1,
        contextVersion: 2,
        sessionCommand: "continue",
        completedTurns: [{
          turnId: "turn-1",
          userMessage: "今天有点累",
          consultantReply: ["可以先分开看工作量和关系压力。"],
          codingChanges: [],
        }],
        context: {
          conversationId: "conversation-a",
          turnId: "turn-1",
          contextVersion: 2,
          recentMessages: [
            { role: "user", content: "今天有点累" },
            { role: "assistant", content: "可以先分开看工作量和关系压力。" },
          ],
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 2,
          estimatedCharacters: 22,
          semanticThread: {},
        },
        conversationState: {},
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.scheduled, true);
    assert.equal(result.checkpoint.conversationId, "conversation-a");
    assert.equal(result.checkpoint.reviewedThroughTurnNumber, 1);
    assert.equal(result.checkpoint.review.autonomy, "ok");
    assert.equal(result.checkpoint.review.entryManagement, "ok");
    assert.equal(result.checkpoint.dialogueControl.targetEntryLabel, "工作量过载");
    assert.equal(result.checkpoint.dialogueControl.questionPolicy, "optional");
    assert.equal(result.checkpoint.agenda.entries.length, 2);
    assert.equal(result.checkpoint.agenda.entries.find((entry) => entry.id === result.checkpoint.agenda.activeEntryId).label, "工作量过载");
    assert.equal(result.checkpoint.nextTurnBrief.primaryAim, "沿用户最愿意谈的压力来源继续");
    assert.equal(result.usage.totalTokens, 30);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SUPERVISOR_API_KEY;
    else process.env.SUPERVISOR_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.SUPERVISOR_MODEL;
    else process.env.SUPERVISOR_MODEL = originalModel;
    if (originalInterval === undefined) delete process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS;
    else process.env.SUPERVISOR_REVIEW_EVERY_N_TURNS = originalInterval;
  }
});

test("overrides an all-ok supervision review when a boundary is followed by a question", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.SUPERVISOR_API_KEY;
  process.env.SUPERVISOR_API_KEY = "supervisor-test-key";
  globalThis.fetch = async () => Response.json({
    choices: [{
      message: {
        role: "assistant",
        content: null,
        tool_calls: [{
          id: "supervision-boundary-override",
          type: "function",
          function: {
            name: "submit_supervision_review",
            arguments: JSON.stringify({
              semanticThread: {
                topic: "不想继续的细节",
                anchor: "我不想细说",
                respondsTo: "最近一次是什么时候",
                relation: "answer",
                openLoop: "",
                continuationGoal: "",
                lastAssistantContribution: "那最近一次发生是什么时候？",
              },
              topicEntries: [],
              boundary: { scope: "topic", declinedFocus: "最近一次的细节", initiative: "user", engagement: "low_bandwidth" },
              review: {
                continuity: "ok",
                autonomy: "ok",
                evidence: "grounded",
                entryManagement: "ok",
                convergence: "ok",
                goalAlignment: "ok",
                relationshipProcess: "ok",
                style: "ok",
                safety: "ok",
                observations: ["用户表达了边界"],
              },
              dialogueControl: { decision: "stay", targetEntryLabel: "", reason: "", questionPolicy: "autonomous" },
              nextTurnBrief: { primaryAim: "继续理解", suggestions: [], avoid: [], hardConstraintCodes: [] },
            }),
          },
        }],
      },
    }],
  });
  try {
    const response = await render("/api/supervision", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: "boundary-review",
        turnId: "turn-2",
        turnNumber: 2,
        contextVersion: 2,
        completedTurns: [{
          turnId: "turn-2",
          userMessage: "我不想细说",
          consultantReply: ["那最近一次发生是什么时候？"],
          codingChanges: [],
        }],
        context: {
          conversationId: "boundary-review",
          turnId: "turn-2",
          contextVersion: 2,
          recentMessages: [{ role: "user", content: "我不想细说" }],
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 1,
          estimatedCharacters: 6,
          semanticThread: {},
        },
        conversationState: { boundaryScope: "topic", declinedFocus: "最近一次的细节", engagement: "low_bandwidth" },
        eventReasons: ["user_refusal"],
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.checkpoint.review.continuity, "stalled");
    assert.equal(result.checkpoint.review.autonomy, "overdirected");
    assert.equal(result.checkpoint.review.entryManagement, "tunnel_vision");
    assert.equal(result.checkpoint.review.convergence, "overexploring");
    assert.equal(result.checkpoint.dialogueControl.questionPolicy, "no_question");
    assert.ok(result.checkpoint.nextTurnBrief.hardConstraintCodes.includes("stop_current_entry"));
    assert.ok(result.checkpoint.nextTurnBrief.hardConstraintCodes.includes("no_question"));
    assert.equal(result.checkpoint.outcome, "warn_next_turn");
    assert.ok(result.checkpoint.nextTurnWarning.codes.includes("respect_boundary"));
    assert.equal(result.checkpoint.nextTurnWarning.questionPolicy, "no_question");
    assert.equal(result.checkpoint.nextTurnWarning.expiresAfterTurn, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SUPERVISOR_API_KEY;
    else process.env.SUPERVISOR_API_KEY = originalKey;
  }
});

test("queues multiple entrances and activates the highest-priority one", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let call = 0;
  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      assert.equal(body.tools.length, 1);
      assert.equal(body.tools[0].function.name, "record_emotion_clues");
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "observer-multi-entry",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  situationMap: {
                    episodes: [{
                      id: "episode_1",
                      scene: "工作与同事冲突同时出现",
                      evidence: "项目快到期了，而且同事一直改我的东西",
                      affectSignal: "很烦",
                      status: "new",
                    }],
                    relation: "parallel",
                    primaryEpisodeId: "episode_1",
                    evidenceScope: "latest_turn",
                    newEvidence: true,
                  },
                  topicEntrances: [
                    {
                      label: "项目期限压力",
                      evidence: "项目快到期了",
                      relatedLayers: ["1", "3"],
                      priority: "medium",
                      priorityReason: "影响当前负担",
                      explorationGoal: "确认期限造成的直接影响",
                      completionSignals: ["影响已经说清"],
                    },
                    {
                      label: "同事反复修改带来的失控",
                      evidence: "同事一直改我的东西",
                      relatedLayers: ["3", "4", "5"],
                      priority: "high",
                      priorityReason: "用户强调且更可能区分烦躁的对象",
                      explorationGoal: "区分失控感与关系冲突",
                      completionSignals: ["情绪对象已经区分", "继续追问没有新增信息"],
                    },
                  ],
                  calibration: {
                    status: "none",
                    acceptedClaims: [],
                    rejectedClaims: [],
                    evidence: "",
                    targetPropositionId: "",
                    referential: false,
                  },
                  semanticThread: {
                    topic: "工作压力",
                    anchor: "项目快到期了，而且同事一直改我的东西",
                    respondsTo: "",
                    relation: "new_topic",
                    openLoop: "压力主要来自哪里",
                    continuationGoal: "先区分两个入口",
                    lastAssistantContribution: "",
                  },
                  dialogueState: {
                    stage: "experience",
                    focus: "工作压力的主要来源",
                    missing: "哪个入口更改变当前理解",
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
                    responseBurden: "medium",
                    handoffToAssistant: false,
                    correction: false,
                    evidence: "项目快到期了，而且同事一直改我的东西",
                  },
                  formulation: {
                    centralPattern: "期限压力和对工作失去控制同时出现",
                    innerTension: "",
                    protectedValue: "对自己工作的决定权",
                    alternative: "也可能主要只是期限临近",
                    confidence: "medium",
                    confirmation: "untested",
                    evidence: ["项目快到期了", "同事一直改我的东西"],
                  },
                  note: "保留两个入口",
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 30, completion_tokens: 20, total_tokens: 50 },
      });
    }
    assert.equal(body.tool_choice, "none");
    assert.equal(body.tools, undefined);
    return Response.json({
      choices: [{ message: { role: "assistant", content: "这里有两股压力，但同事反复改动更直接碰到了你对自己工作的决定权。" } }],
      usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
    });
  };
  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "项目快到期了，而且同事一直改我的东西，我很烦。" }],
        mode: "assessment",
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(call, 2);
    assert.equal(result.conversationState.agenda.entries.length, 2);
    const active = result.conversationState.agenda.entries.find(
      (entry) => entry.id === result.conversationState.agenda.activeEntryId,
    );
    assert.equal(active.label, "同事反复修改带来的失控");
    assert.equal(active.priority, "high");
    assert.equal(result.diagnostics.modelCalls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("keeps supervisor checkpoints out of the autonomous consultant path", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.tool_choice, "auto");
    assert.deepEqual(body.tools.map((tool) => tool.function.name), [
      "request_supervision_consult",
      "request_emotion_canvas",
    ]);
    assert.equal(body.messages.some((message) => message.content.includes("下一轮一次性警告")), false);
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "我先不继续追那次冲突。你现在说到的重点，是这段互动让你很难受，但具体卡住你的部分还可以由你决定要不要展开。",
        },
      }],
      usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
    });
  };
  try {
    const messages = [
      { role: "user", content: "那次争执让我很难受。" },
      { role: "assistant", content: "它像是碰到了你很在意的一部分。" },
      { role: "user", content: "是的" },
    ];
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages,
        mode: "assessment",
        context: {
          conversationId: "boundary-conversation",
          turnId: "boundary-turn-2",
          contextVersion: 2,
          recentMessages: messages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 3,
          estimatedCharacters: 32,
          semanticThread: {},
        },
        conversationState: {
          stage: "experience",
          focus: "那次争执",
          formulationStatus: "confirmed",
          centralPattern: "那次争执碰到了用户很在意的部分",
          pendingHypothesis: "它像是碰到了你很在意的一部分",
          awaitingConfirmation: true,
          lastAssistantProposition: {
            id: "boundary-proposition",
            text: "它像是碰到了你很在意的一部分",
            move: "hypothesize",
            status: "pending",
          },
        },
        supervisionCheckpoint: {
          conversationId: "boundary-conversation",
          reviewedTurnId: "boundary-turn-1",
          reviewedThroughTurnNumber: 1,
          reviewedContextVersion: 1,
          semanticThread: {
            topic: "那次争执",
            anchor: "那次争执让我很难受",
            respondsTo: "",
            relation: "agreement",
            openLoop: "",
            continuationGoal: "",
            lastAssistantContribution: "它像是碰到了你很在意的一部分",
          },
          agenda: {},
          boundary: { scope: "topic", declinedFocus: "那次争执", initiative: "user", engagement: "low_bandwidth" },
          review: {
            continuity: "stalled",
            autonomy: "overdirected",
            evidence: "grounded",
            entryManagement: "tunnel_vision",
            convergence: "overexploring",
            observations: ["用户已经拒绝继续当前入口"],
          },
          dialogueControl: {
            decision: "resolve",
            targetEntryLabel: "",
            reason: "停止当前入口",
            questionPolicy: "no_question",
          },
          outcome: "warn_next_turn",
          nextTurnWarning: {
            warningId: "boundary-warning-1",
            codes: ["respect_boundary", "lower_response_burden"],
            targetEntryId: "",
            targetEntryLabel: "那次争执",
            requiredMove: "pivot",
            questionPolicy: "no_question",
            primaryAim: "停止追问当前入口，转向用户愿意谈的内容",
            expiresAfterTurn: 2,
          },
          nextTurnBrief: {
            primaryAim: "停止追问并归还主动权",
            suggestions: [],
            avoid: ["提出新问题"],
            hardConstraintCodes: ["respect_topic_boundary", "stop_current_entry", "no_question", "no_new_probe"],
          },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.traces[0].tool, "consultant_autonomy");
    assert.match(result.reply, /不继续追/);
    assert.equal(result.diagnostics.phase, "autonomous_consultant");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("lets the autonomous consultant offer canvas actions without deciding for the user", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let call = 0;
  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      assert.equal(body.tool_choice, "auto");
      assert.deepEqual(body.tools.map((tool) => tool.function.name), [
        "request_supervision_consult",
        "request_emotion_canvas",
      ]);
      assert.match(body.messages[0].content, /六层共同解析同一次经验/);
      assert.doesNotMatch(body.messages[0].content, /内部原话记录表/);
      assert.doesNotMatch(body.messages[0].content, /record_emotion_clues/);
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "canvas-handoff-1",
              type: "function",
              function: {
                name: "request_emotion_canvas",
                arguments: JSON.stringify({
                  reason: "事件、当下感受和回应困难已经形成稳定的核心体验",
                  readinessCode: "core_clear",
                  confirmedUnderstanding: ["被当众否定后感到委屈，也卡在如何回应"],
                  remainingUnknowns: ["身体信号尚未展开"],
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      });
    }
    if (call === 2) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      assert.match(body.messages[0].content, /用户原话是唯一事实来源/);
      assert.equal(body.messages.some((message) => message.content?.includes("之前几次被否定时我也会卡住")), true);
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "canvas-audit-1",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  dialogueState: {
                    stage: "experience",
                    focus: "被否定后的委屈和回应困难",
                    missing: "身体信号尚未展开",
                    closureReadiness: "ready",
                    assessedLayers: ["1", "3", "4", "6"],
                    unresolvedLayers: ["2", "5"],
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
                    evidence: "同事当众否定了我的方案，我很委屈，也不知道该怎么回应。",
                  },
                  formulation: {
                    centralPattern: "被当众否定后感到委屈，同时卡在如何回应",
                    innerTension: "",
                    protectedValue: "",
                    alternative: "",
                    confidence: "high",
                    confirmation: "untested",
                    evidence: ["同事当众否定了我的方案", "我很委屈", "不知道该怎么回应"],
                  },
                  note: "完整历史审计完成",
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 },
      });
    }
    assert.equal(call, 3);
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
            id: "canvas-summary-1",
            type: "function",
            function: {
              name: "compose_emotion_summary",
              arguments: JSON.stringify({
                context: {
                  text: "同事当众否定方案",
                  evidence: "同事当众否定了我的方案",
                },
                narrativeUnits: [
                  {
                    domain: "scene",
                    text: "当同事当众否定你的方案时，这件事直接发生在别人面前。",
                    evidence: ["同事当众否定了我的方案"],
                    relatedCodes: [],
                    certainty: "confirmed",
                    relationToPrevious: "opens",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                  {
                    domain: "experience",
                    text: "你感到委屈，也卡在不知道该怎么回应。",
                    evidence: ["我很委屈，也不知道该怎么回应"],
                    relatedCodes: [],
                    certainty: "confirmed",
                    relationToPrevious: "parallel",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                ],
                changes: [],
                unknowns: [{
                  domain: "2",
                  description: "身体信号尚未展开",
                  reason: "用户尚未描述身体体验",
                  competingCodes: [],
                }],
                note: "当前事件已经足够整理",
              }),
            },
          }],
        },
      }],
      usage: { prompt_tokens: 15, completion_tokens: 8, total_tokens: 23 },
    });
  };
  try {
    const messages = [{
      role: "user",
      content: "同事当众否定了我的方案，我很委屈，也不知道该怎么回应。",
    }];
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages,
        mode: "assessment",
        context: {
          conversationId: "canvas-handoff-conversation",
          turnId: "canvas-handoff-turn-1",
          contextVersion: 1,
          recentMessages: messages,
          compactedSummary: "较早片段：之前几次被否定时我也会卡住。",
          archivedUserEvidence: [{
            turnId: "canvas-handoff-archived-1",
            content: "之前几次被否定时我也会卡住",
          }],
          compactedMessageCount: 2,
          totalMessageCount: 3,
          estimatedCharacters: 52,
          semanticThread: {},
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.diagnostics.phase, "autonomous_closure_offer");
    assert.equal(result.diagnostics.summaryAttempts, 0);
    assert.equal(result.interaction.type, "closure_offer");
    assert.deepEqual(result.interaction.unresolvedItems, ["身体信号尚未展开"]);
    assert.deepEqual(result.interaction.actions, [
      "clarify_unknowns",
      "generate_canvas",
      "continue_chat",
      "generate_and_finish",
    ]);
    assert.match(result.reply, /身体信号尚未展开/);
    assert.doesNotMatch(result.reply, /稳定的核心体验/);
    assert.equal(result.traces[0].tool, "consultant_autonomy");
    assert.equal(call, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("turns worksheet candidates into canvas codes only after formal theory selection", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnvironment = {
    key: process.env.CONSULTANT_API_KEY,
    baseUrl: process.env.CONSULTANT_BASE_URL,
    model: process.env.CONSULTANT_MODEL,
  };
  process.env.CONSULTANT_API_KEY = "worksheet-handoff-key";
  process.env.CONSULTANT_BASE_URL = "https://note3-prev-api.askdiandian.com/v1";
  process.env.CONSULTANT_MODEL = "dots3-note-prev";
  let call = 0;
  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      assert.equal(body.model, "dots3-note-prev");
      assert.equal(body.stream, false);
      assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "select_theory_codes" },
      });
      assert.deepEqual(Object.keys(body.tools[0].function.parameters.properties), [
        "clueIds",
        "decisionTypes",
        "codes",
        "confidences",
        "relations",
        "relationEvidence",
        "rationales",
        "note",
      ]);
      assert.equal("selections" in body.tools[0].function.parameters.properties, false);
      assert.equal("removals" in body.tools[0].function.parameters.properties, false);
      assert.equal("abstentions" in body.tools[0].function.parameters.properties, false);
      assert.equal(body.messages.some((message) =>
        message.content?.includes("worksheet_completion_handoff_v1")), true);
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "worksheet-select-1",
              type: "function",
              function: {
                name: "select_theory_codes",
                arguments: JSON.stringify({
                  clueIds: ["worksheet-evidence-1-3"],
                  decisionTypes: ["select"],
                  codes: ["3.04.01"],
                  confidences: ["high"],
                  rationales: ["用户直接使用了烦躁这个情绪词"],
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 },
      });
    }
    assert.equal(call, 2);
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
            id: "worksheet-summary-1",
            type: "function",
            function: {
              name: "compose_emotion_summary",
              arguments: JSON.stringify({
                context: { text: "正在谈论当下的烦躁", evidence: "我很烦躁" },
                narrativeUnits: [
                  {
                    domain: "scene",
                    text: "你正在谈论此刻的状态。",
                    evidence: ["我很烦躁"],
                    relatedCodes: [],
                    certainty: "confirmed",
                    relationToPrevious: "opens",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                  {
                    domain: "experience",
                    text: "你直接提到自己很烦躁。",
                    evidence: ["我很烦躁"],
                    relatedCodes: ["3.04.01"],
                    certainty: "confirmed",
                    relationToPrevious: "parallel",
                    linkEvidence: "",
                    paragraph: 1,
                  },
                ],
                changes: [],
                unknowns: [],
                note: "按现有证据整理",
              }),
            },
          }],
        },
      }],
      usage: { prompt_tokens: 14, completion_tokens: 7, total_tokens: 21 },
    });
  };
  try {
    const messages = [{ role: "user", content: "我很烦躁" }];
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages,
        mode: "assessment",
        turnNumber: 2,
        sessionCommand: "checkpoint",
        context: {
          conversationId: "worksheet-handoff",
          turnId: "worksheet-turn-2",
          contextVersion: 2,
          recentMessages: messages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 1,
          estimatedCharacters: 5,
          semanticThread: {},
        },
        investigationWorksheet: {
          schemaVersion: 1,
          conversationId: "worksheet-handoff",
          revision: 1,
          sourceThroughTurnNumber: 1,
          evidence: [{
            id: "evidence-1",
            turnId: "worksheet-turn-1",
            turnNumber: 1,
            quote: "我很烦躁",
            kind: "new",
            status: "active",
            layers: ["3"],
          }],
          anchors: [],
          candidates: [{ evidenceId: "evidence-1", layer: "3", code: "3.04.01", status: "candidate" }],
          formalCodes: [],
          lastUpdate: { turnId: "worksheet-turn-1", status: "model" },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(call, 2);
    assert.equal(result.canvas["3"][0].code, "3.04.01");
    assert.equal(result.canvasPresentation.status, "ready");
    assert.equal(result.canvasPresentation.coverage, 1);
    assert.equal(result.diagnostics.worksheetAfter.formalCodeCount, 1);
    assert.equal(result.traces[0].tool, "worksheet_completion_handoff");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnvironment.key === undefined) delete process.env.CONSULTANT_API_KEY;
    else process.env.CONSULTANT_API_KEY = originalEnvironment.key;
    if (originalEnvironment.baseUrl === undefined) delete process.env.CONSULTANT_BASE_URL;
    else process.env.CONSULTANT_BASE_URL = originalEnvironment.baseUrl;
    if (originalEnvironment.model === undefined) delete process.env.CONSULTANT_MODEL;
    else process.env.CONSULTANT_MODEL = originalEnvironment.model;
  }
});

test("reports empty consultant canvas decisions as a protocol failure instead of evidence insufficiency", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.CONSULTANT_API_KEY;
  process.env.CONSULTANT_API_KEY = "empty-canvas-test-key";
  let call = 0;
  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (body.tool_choice === "none") {
      assert.equal(call, 3);
      assert.equal("tools" in body, false);
      assert.match(body.messages.at(-1).content, /forced_tool_content_json_recovery_v1/);
      return Response.json({
        choices: [{ message: { role: "assistant", content: JSON.stringify({ decisions: [] }) } }],
      });
    }
    assert.deepEqual(body.tool_choice, {
      type: "function",
      function: { name: "select_theory_codes" },
    });
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: `empty-select-${call}`,
            type: "function",
            function: {
              name: "select_theory_codes",
              arguments: JSON.stringify({ decisions: [] }),
            },
          }],
        },
      }],
    });
  };
  try {
    const messages = [{ role: "user", content: "我很烦躁" }];
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages,
        mode: "assessment",
        turnNumber: 2,
        sessionCommand: "finish",
        context: {
          conversationId: "empty-protocol-handoff",
          turnId: "empty-protocol-turn-2",
          contextVersion: 2,
          recentMessages: messages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 1,
          estimatedCharacters: 5,
          semanticThread: {},
        },
        investigationWorksheet: {
          schemaVersion: 1,
          conversationId: "empty-protocol-handoff",
          revision: 1,
          sourceThroughTurnNumber: 1,
          evidence: [{
            id: "evidence-1",
            turnId: "empty-protocol-turn-1",
            turnNumber: 1,
            quote: "我很烦躁",
            kind: "new",
            status: "active",
            layers: ["3"],
          }],
          anchors: [],
          candidates: [{ evidenceId: "evidence-1", layer: "3", code: "3.04.01", status: "candidate" }],
          formalCodes: [],
          lastUpdate: { turnId: "empty-protocol-turn-1", status: "model" },
        },
      }),
    });
    assert.equal(response.status, 502);
    const result = await response.json();
    assert.equal(result.code, "model_tool_protocol_invalid");
    assert.match(result.error, /没有返回有效的画布决定/);
    assert.match(result.error, /没有把协议失败当成证据不足/);
    assert.equal(result.diagnostics.phase, "failed");
    assert.equal(call, 3);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.CONSULTANT_API_KEY;
    else process.env.CONSULTANT_API_KEY = originalKey;
  }
});

test("restarts the complete canvas decision chain after a failed submission without carrying partial state", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.CONSULTANT_API_KEY;
  process.env.CONSULTANT_API_KEY = "canvas-resubmission-test-key";
  const emptyCanvas = { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] };
  const worksheet = {
    schemaVersion: 1,
    conversationId: "canvas-resubmission-conversation",
    revision: 1,
    sourceThroughTurnNumber: 1,
    evidence: [{
      id: "evidence-1",
      turnId: "canvas-resubmission-turn-1",
      turnNumber: 1,
      quote: "我很烦躁",
      kind: "new",
      status: "active",
      layers: ["3"],
    }],
    anchors: [],
    candidates: [{ evidenceId: "evidence-1", layer: "3", code: "3.04.01", status: "candidate" }],
    formalCodes: [],
    lastUpdate: { turnId: "canvas-resubmission-turn-1", status: "model" },
  };
  let phase = "fail";
  let failedCalls = 0;
  const retryToolChoices = [];

  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    const toolName = body.tool_choice?.function?.name;
    if (phase === "fail") {
      failedCalls += 1;
      if (body.tool_choice === "none") {
        assert.equal(failedCalls, 3);
        assert.equal("tools" in body, false);
        assert.match(body.messages.at(-1).content, /forced_tool_content_json_recovery_v1/);
        return Response.json({
          choices: [{ message: { role: "assistant", content: JSON.stringify({ decisions: [] }) } }],
        });
      }
      assert.equal(toolName, "select_theory_codes");
      return Response.json({
        choices: [{ message: { role: "assistant", content: null, tool_calls: [{
          id: `failed-canvas-select-${failedCalls}`,
          type: "function",
          function: { name: "select_theory_codes", arguments: JSON.stringify({ decisions: [] }) },
        }] } }],
      });
    }

    retryToolChoices.push(toolName);
    assert.equal(body.messages.some((message) =>
      message.content?.includes("worksheet_completion_handoff_v1") &&
      message.content?.includes("我很烦躁") &&
      message.content?.includes("3.04.01")), true);
    assert.equal(body.messages.some((message) =>
      message.content?.includes("完整历史用户原话档案") && message.content?.includes("我很烦躁")), true);

    if (toolName === "select_theory_codes") {
      return Response.json({
        choices: [{ message: { role: "assistant", content: null, tool_calls: [{
          id: "retry-canvas-select",
          type: "function",
          function: { name: "select_theory_codes", arguments: JSON.stringify({
            selections: [{
              clueId: "worksheet-evidence-1-3",
              code: "3.04.01",
              confidence: "high",
              rationale: "用户直接使用烦躁，符合词条定义与边界",
            }],
            removals: [],
            abstentions: [],
          }) },
        }] } }],
        usage: { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 },
      });
    }

    assert.equal(toolName, "compose_emotion_summary");
    return Response.json({
      choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "retry-canvas-summary",
        type: "function",
        function: { name: "compose_emotion_summary", arguments: JSON.stringify({
          context: { text: "正在谈论当下的烦躁", evidence: "我很烦躁" },
          narrativeUnits: [
            {
              domain: "scene",
              text: "你正在谈论此刻的状态。",
              evidence: ["我很烦躁"],
              relatedCodes: [],
              certainty: "confirmed",
              relationToPrevious: "opens",
              linkEvidence: "",
              paragraph: 1,
            },
            {
              domain: "experience",
              text: "你直接提到自己很烦躁。",
              evidence: ["我很烦躁"],
              relatedCodes: ["3.04.01"],
              certainty: "confirmed",
              inferenceLevel: "evidence",
              relationToPrevious: "parallel",
              linkEvidence: "",
              paragraph: 1,
            },
          ],
          changes: [],
          unknowns: [],
          note: "根据同一份证据重新完成整理",
        }) },
      }] } }],
      usage: { prompt_tokens: 14, completion_tokens: 7, total_tokens: 21 },
    });
  };

  try {
    const firstMessages = [
      { role: "user", content: "我很烦躁" },
      { role: "assistant", content: "这份烦躁已经持续了一阵。" },
      { role: "user", content: "整理六层画布并继续对话" },
    ];
    const firstResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: firstMessages,
        canvas: emptyCanvas,
        mode: "assessment",
        turnNumber: 2,
        sessionCommand: "checkpoint",
        context: {
          conversationId: "canvas-resubmission-conversation",
          turnId: "canvas-resubmission-turn-2",
          contextVersion: 2,
          recentMessages: firstMessages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: firstMessages.length,
          estimatedCharacters: 32,
          semanticThread: {},
        },
        investigationWorksheet: worksheet,
      }),
    });
    assert.equal(firstResponse.status, 502);
    const firstResult = await firstResponse.json();
    assert.equal(firstResult.code, "model_tool_protocol_invalid");
    assert.equal("canvas" in firstResult, false);
    assert.equal(failedCalls, 3);

    phase = "retry";
    const retryMessages = [
      ...firstMessages,
      { role: "assistant", content: "【本轮处理未完成】已经保留此前的对话和画布记录，你可以直接重试。" },
      { role: "user", content: "整理六层画布并继续对话" },
    ];
    const retryResponse = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: retryMessages,
        canvas: emptyCanvas,
        mode: "assessment",
        turnNumber: 2,
        sessionCommand: "checkpoint",
        context: {
          conversationId: "canvas-resubmission-conversation",
          turnId: "canvas-resubmission-turn-3",
          contextVersion: 3,
          recentMessages: retryMessages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: retryMessages.length,
          estimatedCharacters: 74,
          semanticThread: {},
        },
        investigationWorksheet: worksheet,
      }),
    });
    assert.equal(retryResponse.status, 200);
    const retryResult = await retryResponse.json();
    assert.deepEqual(retryToolChoices, ["select_theory_codes", "compose_emotion_summary"]);
    assert.equal(retryResult.canvas["3"].length, 1);
    assert.equal(retryResult.canvas["3"][0].code, "3.04.01");
    assert.equal(retryResult.canvasPresentation.status, "ready");
    assert.equal(retryResult.sessionComplete, false);
    assert.equal(retryResult.diagnostics.pendingTheoryClues, 0);
    assert.deepEqual(retryResult.diagnostics.modelCalls.map((item) => item.phase), [
      "select_theory_codes",
      "compose_emotion_summary",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.CONSULTANT_API_KEY;
    else process.env.CONSULTANT_API_KEY = originalKey;
  }
});

test("keeps the consultant free of a private working-note ledger", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  globalThis.fetch = async () => Response.json({
    choices: [{ message: { role: "assistant", content: "烦躁和节奏被打乱已经很清楚，先停在这里看它怎样影响你。" } }],
    usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
  });
  try {
    const userText = "对自己失望倒没有那么重，更多的是烦躁，被打乱节奏的烦躁";
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: userText }],
        mode: "assessment",
        context: {
          conversationId: "working-notes-conversation",
          turnId: "working-notes-turn-1",
          contextVersion: 1,
          recentMessages: [{ role: "user", content: userText }],
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 1,
          estimatedCharacters: userText.length,
          semanticThread: {},
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal("internalUnderstanding" in result.conversationState, false);
    assert.equal(result.conversationState.assessedLayers.length, 0);
    assert.doesNotMatch(result.reply, /3\.04\.01|内部原话记录表/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("updates the independent worksheet with the shared radial theory", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.SUPERVISOR_API_KEY;
  process.env.SUPERVISOR_API_KEY = "worksheet-test-key";
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.match(body.messages[0].content, /radial_evidence_graph/);
    assert.match(body.messages[0].content, /另外五层/);
    assert.equal(body.tools[0].function.name, "submit_worksheet_update");
    assert.deepEqual(body.tool_choice, {
      type: "function",
      function: { name: "submit_worksheet_update" },
    });
    return Response.json({
      model: "worksheet-model",
      choices: [{
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: "worksheet-1",
            type: "function",
            function: {
              name: "submit_worksheet_update",
              arguments: JSON.stringify({
                evidenceKind: "new",
                anchorLayers: ["3"],
                evidencedLayers: ["3"],
                declinedLayers: [],
                contradictedLayers: [],
                candidateCodes: ["3.04.01"],
                supersedeEvidenceIds: [],
                rejectEvidenceIds: [],
              }),
            },
          }],
        },
      }],
      usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
    });
  };
  try {
    const response = await render("/api/worksheet", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        conversationId: "worksheet-conversation",
        turnId: "worksheet-turn-1",
        turnNumber: 1,
        userMessage: "我现在很烦躁",
        worksheet: null,
        canvas: { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.degraded, false);
    assert.equal(result.worksheet.evidence[0].quote, "我现在很烦躁");
    assert.deepEqual(result.worksheet.evidence[0].layers, ["3"]);
    assert.equal(result.worksheet.anchors[0].connections.length, 5);
    assert.equal(result.worksheet.candidates[0].code, "3.04.01");
    assert.equal(result.diagnostics.candidateCoverage.policy, "candidate_coverage_quality_gate_v1");
    assert.ok(Array.isArray(result.diagnostics.candidateCoverage.addedCandidateCodes));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SUPERVISOR_API_KEY;
    else process.env.SUPERVISOR_API_KEY = originalKey;
  }
});

test("treats a direct canvas request as a real checkpoint and codes from user evidence", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let call = 0;
  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    if (call === 1) {
      assert.deepEqual(body.tool_choice, { type: "function", function: { name: "record_emotion_clues" } });
      assert.equal(body.messages.some((message) => message.content?.includes("完整历史用户原话档案")), true);
      return Response.json({
        choices: [{ message: { role: "assistant", content: null, tool_calls: [{
          id: "direct-canvas-audit",
          type: "function",
          function: { name: "record_emotion_clues", arguments: JSON.stringify({
            clues: [{
              layer: "3",
              observation: "持续烦躁",
              searchTerms: ["烦躁"],
              evidence: "我最近很烦躁",
              certainty: "explicit",
            }],
            revisions: [],
            note: "从原话记录表核对",
          }) },
        }] } }],
        usage: { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 },
      });
    }
    if (call === 2) {
      assert.deepEqual(body.tool_choice, { type: "function", function: { name: "select_theory_codes" } });
      assert.equal(body.temperature, 0.1);
      assert.deepEqual(Object.keys(body.tools[0].function.parameters.properties), ["decisions", "note"]);
      assert.equal(body.tools[0].function.description, undefined);
      return Response.json({ error: { message: "invoke model error: codec Extra data" } }, { status: 400 });
    }
    if (call === 3) {
      assert.deepEqual(body.tool_choice, { type: "function", function: { name: "select_theory_codes" } });
      assert.equal(body.temperature, 0);
      assert.deepEqual(Object.keys(body.tools[0].function.parameters.properties), ["decisions", "note"]);
      return Response.json({ error: { message: "invoke model error: codec Extra data" } }, { status: 400 });
    }
    if (call === 4) {
      assert.equal(body.tool_choice, "none");
      assert.equal("tools" in body, false);
      assert.match(body.messages.at(-1).content, /forced_tool_content_json_recovery_v1/);
      return Response.json({
        choices: [{ message: { role: "assistant", content: "工具参数仍未形成有效 JSON" } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      });
    }
    assert.equal(call === 5 || call === 6, true);
    assert.deepEqual(body.tool_choice, { type: "function", function: { name: "compose_emotion_summary" } });
    return Response.json({
      choices: [{ message: { role: "assistant", content: null, tool_calls: [{
        id: "direct-canvas-summary",
        type: "function",
        function: { name: "compose_emotion_summary", arguments: JSON.stringify({
          context: { text: "最近的状态", evidence: "我最近很烦躁" },
          narrativeUnits: [{
            domain: "experience",
            text: "你最近明确感到烦躁。",
            evidence: ["我最近很烦躁"],
            relatedCodes: ["3.04.01"],
            certainty: "confirmed",
            inferenceLevel: "evidence",
            relationToPrevious: "opens",
            linkEvidence: "",
            paragraph: 1,
          }],
          changes: [],
          unknowns: [],
          note: "按当前证据整理",
        }) },
      }] } }],
      usage: { prompt_tokens: 14, completion_tokens: 7, total_tokens: 21 },
    });
  };
  try {
    const messages = [
      { role: "user", content: "我最近很烦躁" },
      { role: "assistant", content: "这份烦躁已经持续了一阵。" },
      { role: "user", content: "调用画布" },
    ];
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages,
        mode: "assessment",
        context: {
          conversationId: "direct-canvas-conversation",
          turnId: "direct-canvas-turn-2",
          contextVersion: 2,
          recentMessages: messages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: messages.length,
          estimatedCharacters: 40,
          semanticThread: {},
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.conversationIntent, "checkpoint");
    assert.equal(result.canvas["3"][0].code, "3.04.01");
    assert.equal(result.canvasPresentation.status, "ready");
    assert.equal(result.sessionComplete, false);
    assert.equal(result.traces.some((trace) => trace.tool === "tool_protocol_recovery"), true);
    assert.equal(result.diagnostics.theoryProtocolFailures, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("retries one provider codec 400 before surfacing a canvas failure", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let call = 0;
  globalThis.fetch = async () => {
    call += 1;
    if (call === 1) {
      return Response.json({ error: { message: "invoke model error: codec Extra data" } }, { status: 400 });
    }
    return Response.json({
      choices: [{ message: { role: "assistant", content: "这份烦躁先从你能确认的地方继续。" } }],
      usage: { prompt_tokens: 9, completion_tokens: 5, total_tokens: 14 },
    });
  };
  try {
    const messages = [{ role: "user", content: "我现在很烦躁" }];
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages,
        mode: "assessment",
        context: {
          conversationId: "codec-retry-conversation",
          turnId: "codec-retry-turn-1",
          contextVersion: 1,
          recentMessages: messages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: 1,
          estimatedCharacters: 8,
          semanticThread: {},
        },
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(call, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("retries truncated forced-tool arguments without exposing provider details", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  const originalBaseUrl = process.env.DEEPSEEK_BASE_URL;
  process.env.DEEPSEEK_API_KEY = "test-key";
  process.env.DEEPSEEK_BASE_URL = "https://mock.deepseek.local";
  const requests = [];

  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    assert.deepEqual(body.tool_choice, {
      type: "function",
      function: { name: "record_emotion_clues" },
    });
    return Response.json({
      choices: [{
        finish_reason: "length",
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{
            id: `truncated-${requests.length}`,
            type: "function",
            function: {
              name: "record_emotion_clues",
              arguments: '{"clues":[{"layer":"3","observation":"烦躁"',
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
        messages: [{ role: "user", content: "最近玩游戏时一直输，我很烦躁。" }],
        canvas: { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] },
        mode: "assessment",
        sessionCommand: "checkpoint",
        turnNumber: 1,
      }),
    });
    assert.equal(response.status, 502);
    assert.equal(requests.length, 3);
    assert.deepEqual(requests.map((body) => body.max_tokens), [3200, 3200, 3600]);
    assert.deepEqual(requests.map((body) => body.temperature), [0.65, 0.3, 0.1]);
    assert.ok(requests[0].tools[0].function.description);
    assert.equal(requests[1].tools[0].function.description, undefined);
    assert.equal(requests[2].tools[0].function.description, undefined);
    const result = await response.json();
    assert.equal(result.code, "model_output_invalid");
    assert.match(result.error, /没有完整生成/);
    assert.doesNotMatch(result.error, /Unterminated|string|JSON|structured output/i);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});

test("converges worksheet, turn burden, and dialogue stability into the same closure offer", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let call = 0;
  globalThis.fetch = async (_input, init) => {
    call += 1;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.tool_choice, "auto");
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "你已经说到委屈，也提到自己卡在怎样回应，这些内容可以先保留在这里。",
        },
      }],
      usage: { prompt_tokens: 8, completion_tokens: 7, total_tokens: 15 },
    });
  };
  try {
    const messages = [
      { role: "user", content: "这件事让我委屈。" },
      { role: "assistant", content: "这份委屈和被否定有关。你当时怎样回应了？" },
      { role: "user", content: "我也不知道该怎么回应。" },
    ];
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages,
        mode: "assessment",
        context: {
          conversationId: "text-closure-conversation",
          turnId: "text-closure-turn-6",
          contextVersion: 1,
          recentMessages: messages,
          compactedSummary: "",
          archivedUserEvidence: [],
          compactedMessageCount: 0,
          totalMessageCount: messages.length,
          estimatedCharacters: 60,
          semanticThread: {},
        },
        turnNumber: 6,
        conversationState: {
          closureReadiness: "nearly_ready",
          consecutiveQuestions: 2,
          formulationStatus: "testable",
          centralPattern: "被否定后感到委屈，同时卡在怎样回应",
        },
        investigationWorksheet: {
          schemaVersion: 1,
          conversationId: "text-closure-conversation",
          revision: 2,
          sourceThroughTurnNumber: 6,
          evidence: [
            { id: "e1", turnId: "t1", turnNumber: 1, quote: "这件事让我委屈", kind: "new", status: "active", layers: ["3"] },
            { id: "e2", turnId: "t6", turnNumber: 6, quote: "我也不知道该怎么回应", kind: "new", status: "active", layers: ["6"] },
          ],
          anchors: [],
          candidates: [],
          formalCodes: [],
          lastUpdate: { turnId: "t6", status: "unchanged" },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.diagnostics.phase, "autonomous_closure_offer");
    assert.equal(result.interaction.type, "closure_offer");
    assert.match(result.traces[0].detail, /worksheet_ready \+ turn_burden \+ dialogue_stable/);
    assert.deepEqual(result.interaction.actions, [
      "generate_canvas",
      "continue_chat",
      "generate_and_finish",
    ]);
    assert.equal(result.convergenceReminder, true);
    assert.equal(call, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("keeps a repetitive consultant reply visible and records a next-turn quality warning", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.tool_choice, "none");
    return Response.json({
      choices: [{ message: { role: "assistant", content: "平静状态下，你会想动一动。" } }],
      usage: { prompt_tokens: 10, completion_tokens: 6, total_tokens: 16 },
    });
  };
  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "我平静的时候会想动一动。" },
          { role: "assistant", content: "平静状态下，你会想动一动。" },
          { role: "user", content: "是的" },
        ],
        mode: "assessment",
        turnNumber: 2,
        conversationState: {
          stage: "experience",
          focus: "平静状态下想动一动",
          pendingHypothesis: "平静状态下，你会想动一动。",
          awaitingConfirmation: true,
          lastAssistantProposition: {
            id: "repetition-proposition",
            text: "平静状态下，你会想动一动。",
            move: "hypothesize",
            status: "pending",
          },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.reply, "平静状态下，你会想动一动。");
    assert.ok(result.validation.warnings.includes("quality_semantic_repetition"));
    assert.match(JSON.stringify(result.traces), /quality_semantic_repetition/);
    assert.doesNotMatch(result.reply, /现在不需要再补更多信息|没有证据的部分暂时留空|不急着解释/);
    assert.doesNotMatch(JSON.stringify(result.traces), /contribution_recovery/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("converges with partial six-layer coverage when the topic is sufficient", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let call = 0;
  globalThis.fetch = async () => {
    call += 1;
    if (call === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "partial-coverage-observer",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [],
                  revisions: [],
                  situationMap: { episodes: [], relation: "single", primaryEpisodeId: "", evidenceScope: "none", newEvidence: false },
                  topicEntrances: [],
                  calibration: { status: "confirmed", acceptedClaims: [], rejectedClaims: [], evidence: "这部分已经说清楚了", targetPropositionId: "", referential: false },
                  semanticThread: {
                    topic: "等待情绪退潮",
                    anchor: "这部分已经说清楚了",
                    respondsTo: "等待情绪自己退下去",
                    relation: "agreement",
                    openLoop: "",
                    continuationGoal: "",
                    lastAssistantContribution: "等待情绪自己退下去",
                  },
                  dialogueState: { stage: "experience", focus: "等待情绪退潮", missing: "", closureReadiness: "nearly_ready", assessedLayers: ["3"], unresolvedLayers: [], movement: "hold", userWantsToStop: false },
                  processSignals: { engagement: "open", boundaryScope: "none", declinedFocus: "", userAgency: "shared", responseBurden: "low", handoffToAssistant: false, correction: false, evidence: "这部分已经说清楚了" },
                  formulation: { centralPattern: "情绪来时先被动等待它退潮", innerTension: "", protectedValue: "", alternative: "", confidence: "high", confirmation: "confirmed", evidence: ["我通常就等它自己过去"] },
                  note: "当前入口没有新增信息",
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      });
    }
    return Response.json({
      choices: [{ message: { role: "assistant", content: "这一部分已经形成了比较稳定的理解。" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });
  };
  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "我通常就等它自己过去。" },
          { role: "assistant", content: "情绪来时，你会先被动等待它退潮。" },
          { role: "user", content: "这部分已经说清楚了" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "experience",
          focus: "等待情绪退潮",
          missing: "",
          closureReadiness: "nearly_ready",
          assessedLayers: ["3"],
          unresolvedLayers: [],
          updateHistory: [1, 0],
          formulationStatus: "confirmed",
          centralPattern: "情绪来时先被动等待它退潮",
          agenda: {
            conversationGoal: "understand",
            activeThreadId: "thread-wait",
            threads: [{ id: "thread-wait", topic: "等待情绪退潮", status: "active", anchor: "我通常就等它自己过去", openLoops: [], resolvedPoints: [], adjacentDirections: [], turnCount: 2 }],
            initiative: "shared",
            lastProgress: "none",
            stagnationCount: 1,
            lastUpdatedTurnId: "previous-turn",
            entries: [{
              id: "entry-wait",
              label: "等待情绪退潮",
              evidence: "我通常就等它自己过去",
              sourceTurnId: "previous-turn",
              relatedLayers: ["3"],
              status: "active",
              priority: "high",
              priorityReason: "当前核心入口",
              explorationGoal: "确认这一应对方式",
              completionSignals: ["用户确认已说清"],
              turnCount: 2,
              lowGainTurns: 1,
            }],
            activeEntryId: "entry-wait",
            lastDecision: "stay",
            decisionReason: "",
          },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.conversationState.assessedLayers.length, 1);
    assert.equal(result.conversationState.topicClosure, "ready");
    assert.equal(result.conversationState.converged, true);
    assert.equal(result.conversationState.stage, "closure");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("summary fallback ignores a final brief affirmation and uses structured state", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let call = 0;
  globalThis.fetch = async () => {
    call += 1;
    if (call === 1) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "fallback-observer",
              type: "function",
              function: {
                name: "record_emotion_clues",
                arguments: JSON.stringify({
                  clues: [], revisions: [],
                  situationMap: { episodes: [], relation: "single", primaryEpisodeId: "", evidenceScope: "historical_reconciliation", newEvidence: false },
                  topicEntrances: [],
                  calibration: { status: "confirmed", acceptedClaims: [], rejectedClaims: [], evidence: "对", targetPropositionId: "", referential: true },
                  semanticThread: { topic: "情绪退潮", anchor: "我通常就等它自己过去", respondsTo: "会表达边界的主动能力", relation: "agreement", openLoop: "", continuationGoal: "", lastAssistantContribution: "会表达边界的主动能力" },
                  dialogueState: { stage: "closure", focus: "整理整段对话", missing: "", closureReadiness: "ready", assessedLayers: ["3"], unresolvedLayers: [], movement: "hold", userWantsToStop: true },
                  processSignals: { engagement: "low_bandwidth", boundaryScope: "session", declinedFocus: "", userAgency: "leading", responseBurden: "low", handoffToAssistant: false, correction: false, evidence: "对" },
                  formulation: { centralPattern: "被动等待情绪退潮与会表达边界的主动能力同时存在，但尚未接上", innerTension: "", protectedValue: "", alternative: "", confidence: "high", confirmation: "confirmed", evidence: ["我通常就等它自己过去", "我会直接说不想继续"] },
                  note: "完整历史已审计",
                }),
              },
            }],
          },
        }],
        usage: { prompt_tokens: 20, completion_tokens: 8, total_tokens: 28 },
      });
    }
    return Response.json({
      choices: [{ message: { role: "assistant", content: "未调用总结工具" } }],
      usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
    });
  };
  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "我通常就等它自己过去。" },
          { role: "assistant", content: "但你也会在不舒服时直接表达边界。" },
          { role: "user", content: "我会直接说不想继续。" },
          { role: "assistant", content: "这两种能力还没有接在一起。" },
          { role: "user", content: "对" },
        ],
        mode: "assessment",
        sessionCommand: "finish",
        conversationState: {
          stage: "closure",
          focus: "整理整段对话",
          closureReadiness: "ready",
          assessedLayers: ["3"],
          unresolvedLayers: [],
          updateHistory: [1, 0],
          formulationStatus: "confirmed",
          centralPattern: "被动等待情绪退潮与会表达边界的主动能力同时存在，但尚未接上",
          agenda: {
            conversationGoal: "understand",
            activeThreadId: "thread-emotion",
            threads: [{ id: "thread-emotion", topic: "情绪退潮", status: "active", anchor: "我通常就等它自己过去", openLoops: [], resolvedPoints: [], adjacentDirections: [], turnCount: 4 }],
            initiative: "user",
            lastProgress: "resolved_point",
            stagnationCount: 2,
            lastUpdatedTurnId: "previous-turn",
            entries: [{
              id: "entry-emotion",
              label: "情绪退潮与边界表达",
              evidence: "我通常就等它自己过去",
              sourceTurnId: "previous-turn",
              relatedLayers: ["3"],
              status: "active",
              priority: "high",
              priorityReason: "核心模式",
              explorationGoal: "连接两种应对能力",
              completionSignals: ["用户确认"],
              turnCount: 4,
              lowGainTurns: 1,
            }],
            activeEntryId: "entry-emotion",
            lastDecision: "stay",
            decisionReason: "",
          },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(call, 3);
    assert.equal(result.summaryProtocol, "psychological-formulation-v3-fallback");
    assert.match(result.reply, /被动等待情绪退潮与会表达边界的主动能力同时存在/);
    assert.doesNotMatch(result.reply, /关于[“\"]?对/);
    assert.equal(result.coverage, 0);
    assert.equal(result.sessionComplete, true);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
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
    assert.equal(handedOff.traces.at(-1).tool, "dialogue_boundary_guard");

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

test("passes a short affirmative to the consultant without deterministic agreement routing", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async () => {
    modelCalls += 1;
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "那反复检查更像是在暂时找回一点确定感。[[BUBBLE]]这种时候，最先被打断的是哪件正在做的事？",
        },
      }],
      usage: { prompt_tokens: 18, completion_tokens: 12, total_tokens: 30 },
    });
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
    assert.equal(result.conversationState.formulationStatus, "testable");
    assert.equal(result.conversationState.centralPattern, "不确定时反复检查，希望重新找回确定感");
    assert.notEqual(result.dialoguePlan.semanticThread.relation, "agreement");
    assert.doesNotMatch(result.reply, /那个理解就立住了|完全正确.*理解/);
    assert.match(result.reply, /最先被打断|暂时找回一点确定感/);
    assert.doesNotMatch(result.reply, /这一点已经确认|不再重新解释|下一步只看|尚未回答|用户此刻|进程往前|仍需确认/);
    assert.equal(result.diagnostics.phase, "complete");
    assert.equal(result.diagnostics.toolCalls, 0);
    assert.equal(result.usage.totalTokens, 30);
    assert.equal(modelCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("cleans a mechanical agreement opening while preserving the consultant's next move", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async () => {
    modelCalls += 1;
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: modelCalls === 1
            ? "好，我先按这个理解继续。[[BUBBLE]]当时具体发生了什么？"
            : "反复检查在这里像是一种临时恢复掌控感的办法。[[BUBBLE]]它通常会把你原本正在做的哪件事挤到后面？",
        },
      }],
      usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "我一不确定就会反复检查。" },
          { role: "assistant", content: "反复检查是在帮你暂时找回掌控感，对吗？" },
          { role: "user", content: "是的" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "experience",
          focus: "不确定时的反复检查",
          missing: "具体影响",
          closureReadiness: "exploring",
          assessedLayers: ["3"],
          unresolvedLayers: [],
          updateHistory: [1],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "shared",
          lastMove: "hypothesize",
          consecutiveQuestions: 1,
          formulationStatus: "testable",
          centralPattern: "反复检查是在暂时找回掌控感",
          pendingHypothesis: "反复检查是在暂时找回掌控感",
          awaitingConfirmation: true,
          lastAssistantProposition: {
            id: "prop_control",
            text: "反复检查是在暂时找回掌控感",
            move: "hypothesize",
            status: "pending",
          },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(modelCalls, 1);
    assert.equal(result.reply, "我先按这个理解继续。\n\n当时具体发生了什么？");
    assert.equal(result.styleDiagnostics.deterministicRepairUsed, true);
    assert.equal(result.styleDiagnostics.rewriteCallCount, 0);
    assert.doesNotMatch(JSON.stringify(result.traces), /trajectory_guard|repetition_guard/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("does not let a short affirmative force a new direction", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async () => {
    modelCalls += 1;
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "这种办法短期能恢复掌控，但代价可能是把原本要做的事不断往后推。[[BUBBLE]]接下来可以看它的代价，也可以直接讨论怎样减少检查。",
        },
      }],
      usage: { prompt_tokens: 16, completion_tokens: 12, total_tokens: 28 },
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: "我一不确定就会反复检查。" },
          { role: "assistant", content: "反复检查让你暂时恢复了一点掌控感。" },
          { role: "user", content: "对" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "experience",
          focus: "不确定时的反复检查",
          missing: "这种做法带来的代价",
          closureReadiness: "exploring",
          assessedLayers: ["3"],
          unresolvedLayers: [],
          updateHistory: [1],
          converged: false,
          engagement: "open",
          boundaryScope: "none",
          declinedFocus: "",
          userAgency: "delegated",
          lastMove: "advance",
          consecutiveQuestions: 1,
          formulationStatus: "testable",
          centralPattern: "反复检查是在暂时找回掌控感",
          pendingHypothesis: "反复检查让你暂时恢复了一点掌控感",
          awaitingConfirmation: true,
          lastAssistantProposition: {
            id: "prop_control_cost",
            text: "反复检查让你暂时恢复了一点掌控感",
            move: "hypothesize",
            status: "pending",
          },
          semanticThread: {
            topic: "不确定时的反复检查",
            anchor: "反复检查让你暂时恢复了一点掌控感",
            respondsTo: "",
            relation: "agreement",
            openLoop: "这种做法带来的代价",
            continuationGoal: "比较短期掌控感与它带来的现实代价",
            lastAssistantContribution: "反复检查让你暂时恢复了一点掌控感",
          },
          agenda: {
            conversationGoal: "understand",
            activeThreadId: "thread_checking",
            threads: [{
              id: "thread_checking",
              topic: "不确定时的反复检查",
              status: "active",
              anchor: "反复检查让你暂时恢复了一点掌控感",
              openLoops: ["这种做法带来的代价"],
              resolvedPoints: ["不确定会触发检查"],
              adjacentDirections: ["比较短期掌控感与它带来的现实代价"],
              turnCount: 3,
            }],
            initiative: "assistant",
            lastProgress: "resolved_point",
            stagnationCount: 1,
            lastUpdatedTurnId: "previous-turn",
          },
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(modelCalls, 1);
    assert.notEqual(result.dialoguePlan.move, "suggest");
    assert.equal(result.dialoguePlan.trajectory.transition, "stay");
    assert.equal(result.conversationState.semanticThread.relation, "elaboration");
    assert.equal(result.conversationState.semanticThread.continuationGoal, "");
    assert.equal(result.conversationState.agenda.stagnationCount, 1);
    assert.equal(result.conversationState.agenda.initiative, "assistant");
    assert.match(result.reply, /代价|减少检查/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("uses one ordinary consultant call for a brief affirmative", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async () => {
    modelCalls += 1;
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "你可以接着刚才的内容说，也可以先停留一下。",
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
          { role: "user", content: "我今天把计划写完了。" },
          { role: "assistant", content: "你更在意的是按自己的节奏完成。" },
          { role: "user", content: "是的" },
        ],
        mode: "assessment",
        conversationState: {
          stage: "action",
          focus: "按自己的节奏完成计划",
          missing: "下一步愿意采取的回应",
          closureReadiness: "exploring",
          assessedLayers: ["4", "5"],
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
          centralPattern: "按自己的节奏完成计划",
          awaitingResponse: false,
          awaitingConfirmation: false,
          lastAssistantProposition: null,
        },
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(modelCalls, 1);
    assert.notEqual(result.conversationState.semanticThread.relation, "agreement");
    assert.notEqual(result.diagnostics.phase, "confirmation_transition");
    assert.doesNotMatch(result.reply, /这一点已经确认|下一步只看|尚未回答|用户此刻|进程往前|仍需确认/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("context path leaves affirmative meaning to the consultant and neutralizes legacy agreement state", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  const modelRequests = [];
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    modelRequests.push(body);
    if (body.messages?.some((message) =>
      message.content?.includes("consultant_expression_rewrite_v1"),
    )) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: "会议被打断后的烦躁还在，原来的节奏也没有顺回来。",
          },
        }],
        usage: { prompt_tokens: 16, completion_tokens: 8, total_tokens: 24 },
      });
    }
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "这句话放在刚才的对话里理解就可以。[[BUBBLE]]你愿意继续说哪部分都可以。",
        },
      }],
      usage: { prompt_tokens: 20, completion_tokens: 12, total_tokens: 32 },
    });
  };

  try {
    for (const [index, affirmative] of ["是的", "好的", "对", "确定"].entries()) {
      const messages = [
        { role: "user", content: "会议反复被打断，我很烦躁。" },
        { role: "assistant", content: "这种打断让你很难保持原来的节奏。" },
        { role: "user", content: affirmative },
      ];
      const legacyThread = {
        topic: "会议被打断",
        anchor: "会议反复被打断",
        respondsTo: "这种打断让你很难保持原来的节奏",
        relation: "agreement",
        openLoop: "",
        continuationGoal: "发展旧观点并推进到新的六层信息",
        lastAssistantContribution: "这种打断让你很难保持原来的节奏",
      };
      const response = await render("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages,
          context: {
            conversationId: `affirmative-${index}`,
            turnId: `turn-${index}`,
            contextVersion: 3,
            recentMessages: messages,
            compactedSummary: "",
            archivedUserEvidence: [],
            compactedMessageCount: 0,
            totalMessageCount: messages.length,
            estimatedCharacters: messages.reduce((total, item) => total + item.content.length, 0),
            semanticThread: legacyThread,
            budgetProfile: "normal",
          },
          mode: "assessment",
          conversationState: {
            stage: "experience",
            focus: "会议被打断后的体验",
            missing: "",
            closureReadiness: "exploring",
            assessedLayers: ["3"],
            unresolvedLayers: [],
            updateHistory: [1],
            converged: false,
            engagement: "open",
            boundaryScope: "none",
            declinedFocus: "",
            userAgency: "shared",
            lastMove: "hypothesize",
            consecutiveQuestions: 1,
            formulationStatus: "testable",
            centralPattern: "打断影响了原来的节奏",
            pendingHypothesis: "打断影响了原来的节奏",
            awaitingConfirmation: true,
            lastAssistantProposition: {
              id: "prop_interruption",
              text: "打断影响了原来的节奏",
              move: "hypothesize",
              status: "pending",
            },
            semanticThread: legacyThread,
          },
        }),
      });
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.diagnostics.phase, "autonomous_consultant");
      assert.equal(result.conversationState.semanticThread.relation, "elaboration");
      assert.equal(result.conversationState.semanticThread.respondsTo, "");
      assert.equal(result.conversationState.semanticThread.continuationGoal, "");
      assert.equal(result.conversationState.lastAssistantProposition.status, "pending");
      assert.equal(result.conversationState.pendingHypothesis, "打断影响了原来的节奏");
      assert.equal(result.conversationState.consecutiveQuestions, 0);
      assert.equal(result.conversationState.awaitingResponse, false);
    }
    assert.equal(modelRequests.length, 4);
    for (const request of modelRequests) {
      const modelContext = JSON.stringify(request.messages);
      assert.doesNotMatch(modelContext, /"relation":"agreement"|发展旧观点|关闭这个确认点|简短确认/);
      assert.doesNotMatch(modelContext, /consultant_expression_rewrite_v1/);
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("does not convert quoted praise into a deterministic confirmation transition", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-key";
  let modelCalls = 0;
  globalThis.fetch = async (_input, init) => {
    modelCalls += 1;
    const body = JSON.parse(String(init?.body));
    const regeneration = body.messages?.some((message) =>
      message.content?.includes("consultant_expression_rewrite_v1"),
    );
    if (regeneration) {
      const prompt = body.messages.map((message) => message.content || "").join("\n");
      assert.match(prompt, /作品还没完成/);
      assert.match(prompt, /说的好准/);
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: "这种预先判定，会让作品还没成形就先背上结果。它怎样影响了你继续做下去或拿出来给别人看时的状态？",
          },
        }],
        usage: { prompt_tokens: 24, completion_tokens: 12, total_tokens: 36 },
      });
    }
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "这种预先判定，会让作品还没成形就先背上结果。[[BUBBLE]]它最直接影响的是继续做下去，还是拿出来给别人看？",
        },
      }],
      usage: { prompt_tokens: 20, completion_tokens: 14, total_tokens: 34 },
    });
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
    assert.equal(result.conversationState.centralPattern, "作品完成前会预设失败");
    assert.equal(result.conversationState.resolvedFocus, "");
    assert.notEqual(result.conversationState.semanticThread.relation, "agreement");
    assert.equal(result.dialoguePlan.responseContract.somaticProbeAllowed, false);
    assert.doesNotMatch(result.reply, /作品(?:没有|不会有).*价值|作品不会满意|心口|发紧|身体/);
    assert.doesNotMatch(result.reply, /还是|或是/);
    assert.match(result.reply, /作品还没成形|继续做下去/);
    assert.equal(result.diagnostics.phase, "complete");
    assert.equal(modelCalls, 2);
    assert.equal(result.styleDiagnostics.regenerationUsed, true);
    assert.ok(result.styleDiagnostics.detectedIssues.includes("binary_forced_choice"));
    assert.equal(result.styleDiagnostics.technicalFallbackUsed, false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("does not turn a later affirmative into agreement-driven agenda control", async () => {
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
    if (modelCalls === 3) {
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: "这样一来，作品的结果就不只是作品本身，也会牵动你怎么看自己的创造能力。[[BUBBLE]]这种牵动最明显的时候，通常发生在创作的哪个阶段？",
          },
        }],
        usage: { prompt_tokens: 24, completion_tokens: 16, total_tokens: 40 },
      });
    }
    throw new Error("dui-a confirmation should use one contextual response call");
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
    assert.equal(first.conversationState.lastAssistantProposition, null);
    assert.equal(first.conversationState.awaitingConfirmation, false);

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
    assert.notEqual(second.conversationState.semanticThread.relation, "agreement");
    assert.equal(second.dialoguePlan.trajectory.transition, "stay");
    assert.notEqual(second.conversationState.lastAssistantProposition?.status, "confirmed");
    assert.doesNotMatch(second.reply, /作品有没有意义.*创造价值|早就清楚|终于被说出来/);
    assert.equal(modelCalls, 3);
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
      trace.tool === "dialogue_hard_guard" && trace.detail.includes("blocked_ungrounded_domain:5")
    ));
    assert.equal(modelCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
  }
});

test("allows the consultant to combine multiple natural speech acts", async () => {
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
    assert.match(observerResult.dialogueInstructions, /"multiSituation":true/);
    assert.match(observerResult.dialogueInstructions, /"worksheetCreatesAgenda":false/);
    return Response.json({
      choices: [{
        message: {
          role: "assistant",
          content: "白天开会时的烦和回家后的累，是两段不同的体验。[[BUBBLE]]先从你现在更在意的那一段说起。",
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
    assert.match(result.reply, /白天开会时的烦/);
    assert.match(result.reply, /回家后的累/);
    assert.doesNotMatch(result.reply, /几个情境先分开看/);
    assert.doesNotMatch(JSON.stringify(result.traces), /dialogue_style_guard/);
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
    assert.ok(observerResult.dialoguePlan.constraintCodes.includes("discard_rejected_claim"));
    assert.match(observerResult.dialogueInstructions, /"calibration"/);
    assert.match(observerResult.dialogueInstructions, /"corrected"/);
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
    assert.ok(observerResult.dialoguePlan.constraintCodes.includes("no_resolved_focus_repetition"));
    assert.ok(observerResult.dialoguePlan.constraintCodes.includes("no_last_question_rephrase"));
    assert.match(observerResult.dialogueInstructions, /"already_answered"/);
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
  assert.doesNotMatch(route, /propose_user_preference/);
  assert.match(route, /dialogueState/);
  assert.match(route, /BUBBLE/);
  assert.match(route, /closureReadiness/);
  assert.match(route, /assessedLayers/);
  assert.match(route, /unresolvedLayers/);
  assert.match(route, /updateHistory/);
  assert.match(route, /trendConverged/);
  assert.match(route, /userWantsToStop/);
  assert.match(route, /supportsThinkingControl/);
  assert.doesNotMatch(route, /NEXT_PUBLIC_DEEPSEEK|localStorage/);
  assert.doesNotMatch(route, /turnNumber\s*>=\s*15/);
  assert.doesNotMatch(route, /searchCodebook\([^\n]+,\s*1\)/);
  assert.match(packageJson, /"dev": "node scripts\/run-local-app\.mjs dev"/);
  assert.match(
    packageJson,
    /"ontology:generate": "node scripts\/generate-emotion-color-codebook\.mjs && node scripts\/generate-emotion-ontology\.mjs && node scripts\/generate-theory-downloads\.mjs"/,
  );
  assert.match(packageJson, /"theory:downloads": "node scripts\/generate-theory-downloads\.mjs"/);
  assert.match(envExample, /DEEPSEEK_MODEL="deepseek-v4-flash"/);
  assert.match(envExample, /CONSULTANT_BASE_URL="https:\/\/tokenhub\.tencentmaas\.com\/v1"/);
  assert.match(envExample, /CONSULTANT_MODEL="hy3"/);
});

test("routes consultant calls to Tencent TokenHub hy3 without DeepSeek-only fields", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnvironment = {
    key: process.env.CONSULTANT_API_KEY,
    baseUrl: process.env.CONSULTANT_BASE_URL,
    model: process.env.CONSULTANT_MODEL,
  };
  process.env.CONSULTANT_API_KEY = "tokenhub-test-key";
  process.env.CONSULTANT_BASE_URL = "https://tokenhub.tencentmaas.com/v1";
  process.env.CONSULTANT_MODEL = "hy3";
  let calls = 0;

  globalThis.fetch = async (input, init) => {
    calls += 1;
    assert.equal(String(input), "https://tokenhub.tencentmaas.com/v1/chat/completions");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer tokenhub-test-key");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "hy3");
    assert.equal(body.tool_choice, "none");
    assert.equal("thinking" in body, false);
    return Response.json({
      model: "hy3",
      choices: [{
        message: {
          role: "assistant",
          content: "这条理解可以先放稳，我们再看它接下来把你带向哪里。",
        },
      }],
      usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
    });
  };

  try {
    const statusResponse = await render("/api/chat");
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json();
    assert.equal(status.configured, true);
    assert.equal(status.model, "hy3");

    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "assistant", content: "这更像是你在保护自己的判断。" },
          { role: "user", content: "对" },
        ],
        mode: "assessment",
        turnNumber: 2,
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.model, "hy3");
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnvironment.key === undefined) delete process.env.CONSULTANT_API_KEY;
    else process.env.CONSULTANT_API_KEY = originalEnvironment.key;
    if (originalEnvironment.baseUrl === undefined) delete process.env.CONSULTANT_BASE_URL;
    else process.env.CONSULTANT_BASE_URL = originalEnvironment.baseUrl;
    if (originalEnvironment.model === undefined) delete process.env.CONSULTANT_MODEL;
    else process.env.CONSULTANT_MODEL = originalEnvironment.model;
  }
});

test("routes Dots consultant calls with Dots-specific thinking controls", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnvironment = {
    key: process.env.CONSULTANT_API_KEY,
    baseUrl: process.env.CONSULTANT_BASE_URL,
    model: process.env.CONSULTANT_MODEL,
  };
  process.env.CONSULTANT_API_KEY = "dots-runtime-test-key";
  process.env.CONSULTANT_BASE_URL = "https://note3-prev-api.askdiandian.com/v1";
  process.env.CONSULTANT_MODEL = "dots3-note-prev";
  let calls = 0;

  globalThis.fetch = async (input, init) => {
    calls += 1;
    assert.equal(String(input), "https://note3-prev-api.askdiandian.com/v1/chat/completions");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("api-key"), "dots-runtime-test-key");
    assert.equal(headers.get("authorization"), null);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "dots3-note-prev");
    assert.equal(body.tool_choice, "none");
    assert.equal(body.stream, false);
    assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });
    assert.equal("thinking" in body, false);
    return Response.json({
      model: "dots3-note-prev",
      choices: [{
        message: {
          role: "assistant",
          content: "这条理解可以先放稳，我们再看它接下来把你带向哪里。",
        },
      }],
      usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
    });
  };

  try {
    const response = await render("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "assistant", content: "这更像是你在保护自己的判断。" },
          { role: "user", content: "对" },
        ],
        mode: "assessment",
        turnNumber: 2,
      }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.model, "dots3-note-prev");
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnvironment.key === undefined) delete process.env.CONSULTANT_API_KEY;
    else process.env.CONSULTANT_API_KEY = originalEnvironment.key;
    if (originalEnvironment.baseUrl === undefined) delete process.env.CONSULTANT_BASE_URL;
    else process.env.CONSULTANT_BASE_URL = originalEnvironment.baseUrl;
    if (originalEnvironment.model === undefined) delete process.env.CONSULTANT_MODEL;
    else process.env.CONSULTANT_MODEL = originalEnvironment.model;
  }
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

test("keeps isolated local conversation threads and removes review and phone display modes", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /moodlens-local-workspace-v12/);
  assert.match(page, /moodlens-local-workspace-v11/);
  assert.match(page, /conversationWorkspaceRef/);
  assert.match(page, /activeConversationId/);
  assert.match(page, /createNewConversation/);
  assert.match(page, /切换当前对话/);
  assert.match(page, /不会读取其他对话的消息、画布或总结/);
  assert.match(page, /window\.localStorage\.setItem/);
  assert.match(page, /workspace-wide/);
  assert.match(page, /chat-wide/);
  assert.doesNotMatch(page, /setReviewMode|setChatView|visibleChatView/);
  assert.doesNotMatch(page, /手机微信|phoneStatus/);
  assert.match(page, /ConversationEnvironment/);
  assert.match(page, /ResponsePresence/);
  assert.match(page, /observeAtmosphere/);
  assert.doesNotMatch(page, /stageRail|现在进行到|已评估/);
  assert.match(page, /function formatConversationTitle/);
  assert.match(page, /title: formatConversationTitle\(createdAt\)/);
  assert.match(page, /本地对话/);
  assert.doesNotMatch(page, /新的自我理解对话/);
  assert.match(page, /replyMessages/);
  assert.match(page, /closureOffer/);
  assert.match(page, /生成当前完整描述/);
  assert.match(page, /整理画布，结束对话/);
  assert.match(page, /整理画布，继续对话/);
  assert.match(page, /canvasMessageEmblem/);
  assert.match(page, /补充未确认部分/);
  assert.match(page, /CanvasChatSnapshot/);
  assert.match(page, /canvasSnapshot/);
  assert.match(page, /message\.kind !== "canvas"/);
  assert.match(page, /当前话题已经稳定，可以整理、继续或结束/);
  assert.match(page, /runtimeTurnNumber = Math\.max/);
  assert.match(page, /options\.hideUserMessage \? 1 : 0/);
  assert.doesNotMatch(page, /六个信息域均已评估，最近的数据更新已经收敛/);
  assert.doesNotMatch(page, /更新趋势/);
  assert.match(page, /模型服务暂时不可用/);
  assert.match(page, /本轮处理未完成/);
  assert.match(page, /showConvergenceActions/);
  assert.ok(
    page.indexOf("{children}") < page.indexOf("{endRef && <div ref={endRef}"),
    "transcript children should render before the scroll anchor inside the shared message list",
  );
  assert.match(page, /\[messages, isSending, showConvergenceActions, consultantInteraction\]/);
  assert.doesNotMatch(page, /请检查本地 API 配置后重试/);
});

test("builds per-thread context packets instead of using the old fixed API truncation", async () => {
  const [contextManager, agendaManager, route, page] = await Promise.all([
    readFile(new URL("../lib/conversation-context.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/conversation-agenda.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/chat/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(contextManager, /ConversationContextPacket/);
  assert.match(contextManager, /conversationId/);
  assert.match(contextManager, /archivedUserEvidence/);
  assert.match(contextManager, /compactedSummary/);
  assert.match(contextManager, /resolveSemanticThread/);
  assert.match(contextManager, /semanticThread/);
  assert.match(contextManager, /fullHistoryLimits/);
  assert.match(contextManager, /archivedUserEvidence: 120/);
  assert.match(contextManager, /archivedEvidenceCharacters: 30_000/);
  assert.match(route, /fullHistoryEvidencePrompt/);
  assert.match(route, /investigationWorksheetPrompt/);
  assert.doesNotMatch(route, /internalUnderstandingPrompt/);
  assert.match(agendaManager, /updateConversationAgenda/);
  assert.match(agendaManager, /decideAgendaTransition/);
  assert.match(agendaManager, /offer_direction/);
  assert.match(page, /buildConversationContextPacket/);
  assert.match(page, /updateInvestigationWorksheetViaApi/);
  assert.match(page, /nextTurn % 2 === 0/);
  assert.match(page, /contextVersion/);
  assert.match(route, /sanitizeConversationContextPacket/);
  assert.match(route, /contextPrelude/);
  assert.match(route, /conversation_agenda/);
  assert.doesNotMatch(route, /createConfirmationContinuationPlan/);
  assert.doesNotMatch(route, /\.slice\(-80\)/);
  assert.doesNotMatch(route, /characterBudget = 60_000/);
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
          content: "你明确纠正了此前的判断，当前体验是强烈的愤怒。[[BUBBLE]]先前对担心的理解已经撤回。",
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
      "你明确纠正了此前的判断，当前体验是强烈的愤怒。",
      "先前对担心的理解已经撤回。",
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
      assert.match(body.messages[0].content, /六层都有用户证据时是最佳结构/);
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
    assert.equal(result.canvasPresentation.status, "ready");
    assert.equal(result.canvasPresentation.coverage, 4);
    assert.equal(result.interaction.type, "canvas_review");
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

test("does not auto-close while outcome-changing domains are explicitly unresolved", async () => {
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
          {
            role: "user",
            content: "明天要做项目汇报。我肩膀一直绷着，心里很烦躁。我觉得自己的意见没有被认真对待；我希望能被完整听完，也想守住基本的尊重。下一次我准备直接说，请先让我把这句话讲完。",
          },
          { role: "assistant", content: "这份担心还在。" },
          { role: "user", content: "我不想继续聊了" },
        ],
        canvas: {
          "1": [{ code: "1.01.02", evidence: "心里很烦躁", source: "user" }],
          "2": [{ code: "2.02.01", evidence: "我肩膀一直绷着", source: "user" }],
          "3": [{ code: "3.04.01", evidence: "心里很烦躁", source: "user" }],
          "4": [{ code: "4.05.03", evidence: "意见没有被认真对待", source: "user" }],
          "5": [{ code: "5.04.00", evidence: "希望能被完整听完", source: "user" }],
          "6": [{ code: "6.03.02", evidence: "请先让我把这句话讲完", source: "user" }],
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
    assert.match(result.reply, /肩膀一直绷着/);
    assert.match(result.reply, /意见没有被认真对待/);
    assert.match(result.reply, /希望能被完整听完/);
    assert.match(result.reply, /请先让我把这句话讲完/);
    assert.equal(result.coverage, 6);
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

    if (call === 2) {
      assert.deepEqual(body.tool_choice, {
        type: "function",
        function: { name: "record_emotion_clues" },
      });
      assert.equal(body.messages.some((message) =>
        message.content?.includes("第一次完整历史审计返回了零条线索") &&
        message.content?.includes("明天要向项目组做汇报，我现在心里悬着"),
      ), true);
      return Response.json({
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "free-text-audit-recovery-1",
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
                  note: "聚焦复核后仍没有可安全落码的线索",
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
    assert.equal(result.diagnostics.auditCalls, 2);
    assert.equal(result.diagnostics.completionAuditRecoveryUsed, true);
    assert.equal(result.canvasPresentation.status, "empty");
    assert.equal(result.interaction.type, "canvas_recovery");
    assert.equal(result.traces.filter((trace) => trace.tool === "summary_protocol_guard").length, 2);
    assert.doesNotMatch(result.reply, /没有证据结构/);
    assert.match(result.reply, /明天要向项目组做汇报/);
    assert.equal(call, 4);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalKey;
    if (originalBaseUrl === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = originalBaseUrl;
  }
});
