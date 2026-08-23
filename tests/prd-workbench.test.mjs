import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const template = await readFile(new URL("../app/prd/prd-template.ts", import.meta.url), "utf8");
const page = await readFile(new URL("../app/prd/page.tsx", import.meta.url), "utf8");
const completedPrd = JSON.parse(await readFile(new URL("../public/templates/moodlens-ai-agent-prd-v1.json", import.meta.url), "utf8"));

test("ships a dedicated reviewer-facing Agent PRD and complete expert review structure", () => {
  assert.match(page, /Agent 产品需求与验证合同/);
  assert.match(page, /评审阅览稿/);
  assert.match(page, /四个逻辑角色/);
  assert.match(page, /closure_offer/);
  assert.match(page, /select_theory_codes/);
  assert.match(page, /163/);
  for (const section of [
    "Agent 产品合同",
    "能力地图与工具合同",
    "调度、状态机与多 Agent 协作",
    "上下文、记忆与知识",
    "安全、隐私与合规",
    "AI 评测体系与实验设计",
    "总体验收与决策记录",
  ]) {
    assert.match(template, new RegExp(section));
  }
  assert.match(template, /NIST AI RMF/);
  assert.match(template, /OWASP LLM Top 10/);
  assert.match(template, /Google PAIR/);
});

test("publishes a read-only review copy without drafting controls and keeps a portable structured appendix", () => {
  assert.doesNotMatch(page, /window\.localStorage|useState|useEffect/);
  assert.doesNotMatch(page, /进入编辑模式|导入 JSON|清空草稿|恢复项目 PRD/);
  assert.match(page, /页面为发布快照，不接受在线编辑/);
  assert.match(page, /下载结构化附件/);
  assert.match(page, /调查工作表 Agent/);
  assert.match(page, /氛围观察 Agent/);
  assert.match(page, /Multi-Agent Harness/);
  assert.match(page, /83 张卡片/);
  assert.match(template, /functionalRequirements/);
  assert.equal(completedPrd.schemaVersion, 2);
  assert.equal(Object.keys(completedPrd.values).length, 102);
  assert.equal(Object.keys(completedPrd.rows).length, 11);
  assert.match(completedPrd.values.mvpScope, /四个逻辑 Agent 角色/);
  assert.match(completedPrd.values.providerFallback, /内容 JSON 兼容通道/);
  assert.match(completedPrd.values.outOfScope, /不做角色扮演模式/);
});
