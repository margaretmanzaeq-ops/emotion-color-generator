import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const ontologyRoot = path.join(projectRoot, "knowledge", "ontology");
const manualPath = path.join(ontologyRoot, "manuals", "emotion_layers_codebook_v0.1.md");
const colorsPath = path.join(projectRoot, "app", "color-codebook.json");
const outputPath = path.join(projectRoot, "app", "emotion-ontology.json");

const references = {
  shaver1987: "Shaver et al. (1987), Emotion knowledge: Further exploration of a prototype approach.",
  laros2005: "Laros & Steenkamp (2005), Emotions in consumer behavior: A hierarchical approach.",
  ortonyFoss1987: "Ortony, Clore & Foss (1987), The referential structure of the affective lexicon.",
  occ1988: "Ortony, Clore & Collins (1988), The Cognitive Structure of Emotions.",
  smithLazarus1993: "Smith & Lazarus (1993), Appraisal components, core relational themes, and the emotions.",
  cowenKeltner2017: "Cowen & Keltner (2017), Self-report captures 27 distinct categories of emotion bridged by continuous gradients.",
  demszky2020: "Demszky et al. (2020), GoEmotions: A Dataset of Fine-Grained Emotions.",
  zupan2023: "Zupan et al. (2023), Categorising emotion words is affected by available response options.",
  thomsonCrocker2013: "Thomson & Crocker (2013), A data-driven classification of feelings.",
  plutchik1980: "Plutchik (1980), Emotion: A Psychoevolutionary Synthesis.",
  panksepp2010: "Panksepp (2010), Affective neuroscience of the emotional BrainMind.",
};

const layerRules = {
  "1": {
    label: "整体体验状态",
    question: "我大致舒服吗、能量如何、清楚吗？",
    inclusion: "只记录用户主观报告的基调、唤醒或清晰度。",
    exclusion: "整体状态不等于具体情绪；不能由高唤醒直接推出焦虑或愤怒。",
    selectionRule: "每个二级组通常选择 0 或 1 个；相反体验用“混合”而不是并列相反基调。",
    references: ["ortonyFoss1987", "thomsonCrocker2013", "zupan2023"],
  },
  "2": {
    label: "身体与行为信号",
    question: "我的身体或行动冲动怎样？",
    inclusion: "只记录用户明确观察到的身体反应、精力状态或行动冲动。",
    exclusion: "信号不是情绪，不能自动翻译成害怕、愤怒或悲伤。",
    selectionRule: "允许多选，但每项必须有用户原话或忠实缩写作为观察证据。",
    references: ["ortonyFoss1987", "thomsonCrocker2013"],
  },
  "3": {
    label: "情绪概念",
    question: "我感到什么？",
    inclusion: "记录用户主观体验的情绪家族或具体情绪词。",
    exclusion: "身体状态、关系处境、评价判断、需要和行动冲动不能冒充情绪词。",
    selectionRule: "具体词优先；只有方向已知但无法细分时使用家族码。允许 1 至 3 个跨家族情绪并存。",
    references: ["shaver1987", "laros2005", "cowenKeltner2017", "demszky2020", "zupan2023"],
  },
  "4": {
    label: "情境意义/评价",
    question: "我把这件事理解成什么？",
    inclusion: "记录用户对目标、风险、损失、责任、标准、关系或价值的主观解释。",
    exclusion: "评价不是客观事实，也不能由某个情绪词反推出唯一原因。",
    selectionRule: "允许并列；只有用户表达或确认的意义才能写入。相反评价要保留情境备注而非机械删除。",
    references: ["occ1988", "smithLazarus1993"],
  },
  "5": {
    label: "需要",
    question: "什么需要被保护、恢复或满足？",
    inclusion: "记录用户此刻希望获得、恢复或守住的条件。",
    exclusion: "需要不是情绪的唯一原因，也不能从评价自动推出。",
    selectionRule: "可多选并按用户优先级排序；AI 只能提出候选，不能替用户决定重要性。",
    references: ["plutchik1980", "panksepp2010"],
  },
  "6": {
    label: "回应行动",
    question: "我决定或尝试怎样回应？",
    inclusion: "记录用户计划、尝试或完成的具体回应类型。",
    exclusion: "行动不是情绪，也不能反向证明前面的情绪或评价正确。",
    selectionRule: "行动类型与执行状态分开；只记录用户已经表达、选择或确认的行动。",
    references: ["plutchik1980", "panksepp2010"],
  },
  "9": {
    label: "记录控制",
    question: "这里是否需要保留未知、跳过或自定义？",
    inclusion: "记录暂时不知道、暂不回答或用户自定义补充。",
    exclusion: "未知不等于没有感受，跳过不等于否认。",
    selectionRule: "尊重用户原词，不由系统擅自改写。",
    references: ["zupan2023"],
  },
};

const principles = [
  "具体事件保持自由文本，不编码成情绪。",
  "每个原子代码只回答一个问题；不同信息域不能互相替代。",
  "任何一层都可以作为入口，不要求每次走完全部层级。",
  "身体信号只能提示值得询问，不能自动推导情绪。",
  "情绪、评价、需要和行动之间只建立用户确认的关联，不宣告固定因果。",
  "允许多种情绪并存，也允许未知、跳过和自定义。",
  "AI 不揭露所谓真正情绪；证据不足时必须保留不确定并请求区分。",
];

const [manual, colorPayload] = await Promise.all([
  readFile(manualPath, "utf8"),
  readFile(colorsPath, "utf8").then(JSON.parse),
]);

const colors = new Map(colorPayload.entries.map((entry) => [entry.code, entry]));
const definitions = [];
for (const line of manual.split(/\r?\n/)) {
  const match = line.match(/^\|\s*`(\d\.\d{2}\.\d{2})`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/);
  if (!match) continue;
  definitions.push({ code: match[1], label: match[2].trim(), definition: match[3].trim() });
}

if (definitions.length !== colorPayload.entries.length) {
  throw new Error(`Theory/color entry mismatch: ${definitions.length} definitions, ${colorPayload.entries.length} colors.`);
}

const knownCodes = new Set(definitions.map((entry) => entry.code));
const entries = definitions.map((entry) => {
  const color = colors.get(entry.code);
  if (!color || color.label !== entry.label) {
    throw new Error(`Missing or mismatched color entry for ${entry.code} ${entry.label}.`);
  }
  const [layer, family, leaf] = entry.code.split(".");
  const familyCode = `${layer}.${family}.00`;
  const definitionParts = entry.definition.split("；").map((part) => part.trim()).filter(Boolean);
  return {
    code: entry.code,
    label: entry.label,
    layer,
    groupCode: `${layer}.${family}`,
    parentCode: leaf !== "00" && knownCodes.has(familyCode) ? familyCode : null,
    coreMeaning: definitionParts[0] ?? entry.definition,
    boundary: definitionParts.slice(1).join("；"),
    definition: entry.definition,
    hex: color.hex,
    metaphor: color.metaphor,
    source: "情绪图层编码手册 v0.1",
    references: layerRules[layer]?.references ?? [],
  };
});

const ontology = {
  version: "0.1-theory",
  generatedFrom: {
    manual: "knowledge/ontology/manuals/emotion_layers_codebook_v0.1.md",
    colors: "app/color-codebook.json",
  },
  principles,
  references,
  layerRules,
  entries,
};

await writeFile(outputPath, `${JSON.stringify(ontology, null, 2)}\n`, "utf8");
console.log(`Generated ${entries.length} theory-backed ontology entries at ${outputPath}.`);
