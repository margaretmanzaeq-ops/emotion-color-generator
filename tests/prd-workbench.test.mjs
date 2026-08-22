import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const template = await readFile(new URL("../app/prd/prd-template.ts", import.meta.url), "utf8");
const workbench = await readFile(new URL("../app/prd/prd-workbench.tsx", import.meta.url), "utf8");
const page = await readFile(new URL("../app/prd/page.tsx", import.meta.url), "utf8");
const completedPrd = JSON.parse(await readFile(new URL("../public/templates/moodlens-ai-agent-prd-v1.json", import.meta.url), "utf8"));

test("ships a dedicated AI Agent PRD route and complete expert review structure", () => {
  assert.match(page, /当前产品 PRD/);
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

test("keeps drafts local and supports portable PRD export and import", () => {
  assert.match(workbench, /window\.localStorage/);
  assert.match(workbench, /exportMarkdown/);
  assert.match(workbench, /exportJson/);
  assert.match(workbench, /importJson/);
  assert.match(template, /functionalRequirements/);
  assert.match(workbench, /completedSections/);
  assert.match(workbench, /loadMoodlensDraft/);
  assert.match(workbench, /当前完整 PRD 快照 · 默认只读/);
  assert.match(workbench, /进入编辑模式/);
  assert.equal(completedPrd.schemaVersion, 2);
  assert.equal(Object.keys(completedPrd.values).length, 102);
  assert.equal(Object.keys(completedPrd.rows).length, 11);
  assert.match(completedPrd.values.mvpScope, /一个中文核心入口/);
  assert.match(completedPrd.values.outOfScope, /不做角色扮演模式/);
});
