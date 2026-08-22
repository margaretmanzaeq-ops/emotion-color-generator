import { readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const checks = [];

async function textAt(relativePath) {
  return readFile(path.join(root, relativePath), "utf8");
}

function record(id, ok, detail) {
  checks.push({ id, ok, detail });
}

const demoPage = await textAt("app/demo/page.tsx");
const architecture = await textAt("app/architecture/workbench.tsx");
const styles = await textAt("app/globals.css");
const prd = await textAt("app/prd/prd-workbench.tsx");
const demoCase = await textAt("lib/demo-case.ts");
const metadata = await textAt("app/layout.tsx");
const releaseScript = await textAt("scripts/package-demo.mjs");
const knowledge = JSON.parse(await textAt("app/dialogue-knowledge.json"));
const suite = JSON.parse(await textAt("evaluation/model-cases.json"));
const evaluation = JSON.parse(await textAt("app/evaluation-summary.json"));

record("recruiter_first_screen", demoPage.includes("One-minute brief") && demoPage.includes("目标用户") && demoPage.includes("为什么用 AI"), "招聘官首屏含目标用户、核心结果、AI 必要性与成熟度");
record("deterministic_demo_disclosure", demoPage.includes("人工策划、脱敏的确定性回放") && demoPage.includes("不冒充在线模型结果"), "固定 Demo 明示不是在线模型结果");
record("evidence_ledger", demoPage.includes("自动化测试不等于用户效果") && demoPage.includes("双候选均未过质量门"), "代码测试、模型结果和用户结果分开呈现");
record("five_node_layout", /grid-template-columns:[^;]*minmax\([^;]*minmax\([^;]*minmax\([^;]*minmax\([^;]*minmax\(/.test(styles) && architecture.includes("05 · SUPERVISOR"), "架构流包含五个节点和四个箭头列");
record("professional_review_truth", architecture.includes("83") && architecture.includes("运行时 0") && knowledge.compilation?.cardCount === 83 && knowledge.compilation?.approvedRuleCount === 0, "83 张来源卡待审核，运行时规则为 0");
record("prd_snapshot_default", prd.includes("当前完整 PRD 快照 · 默认只读") && prd.includes("进入编辑模式"), "PRD 默认载入完整只读快照");
record("six_layer_trace", demoCase.includes("6 层、6 条可修正记录") && !demoCase.includes("5 层、6 条可修正记录"), "固定工具轨迹为六层、六条");
record("positioning_metadata", metadata.includes("可修正的自我理解对话") && !metadata.includes("情绪解释系统"), "Metadata 与自我理解研究原型定位一致");
record("model_suite", suite.cases?.length === 24 && suite.cases.filter((item) => item.critical).length === 8, "24 例全量 + 8 个关键重复案例");
record("model_results", evaluation.scorecards?.length === 2 && evaluation.scorecards.every((item) => item.completedRuns === 24), "两个候选均有 24 例主筛选结果");
record("release_exclusions", [".env.local", ".moodlens", "private-sources"].every((value) => releaseScript.includes(value)), "发布脚本明确排除本机密钥与私有材料");

const png = await readFile(path.join(root, "public", "og.png"));
const pngSignature = png.subarray(1, 4).toString("ascii") === "PNG";
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
record("social_card", pngSignature && width === 1728 && height === 910, `OG 图 ${width}x${height}`);

const failed = checks.filter((item) => !item.ok);
process.stdout.write(`${JSON.stringify({ ok: failed.length === 0, checks }, null, 2)}\n`);
if (failed.length) process.exitCode = 1;
