import emotionOntology from "@/app/emotion-ontology.json";

export const theoryLayerIds = ["1", "2", "3", "4", "5", "6"] as const;
export type TheoryLayerId = (typeof theoryLayerIds)[number];

export type TheoryEntry = {
  code: string;
  label: string;
  layer: string;
  groupCode: string;
  parentCode: string | null;
  coreMeaning: string;
  boundary: string;
  definition: string;
  hex: string;
  metaphor: string;
  source: string;
  references: string[];
};

export type TheoryLayerRule = {
  label: string;
  question: string;
  inclusion: string;
  exclusion: string;
  selectionRule: string;
  references: string[];
};

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a32-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

const layerRules = emotionOntology.layerRules as Record<TheoryLayerId, TheoryLayerRule>;
const entries = emotionOntology.entries as TheoryEntry[];
const principles = emotionOntology.principles as string[];
const compositionRules = {
  recordShape: {
    event: "free_text",
    layerCardinality: {
      "1": "0..1 per secondary group",
      "2": "0..N",
      "3": "0..3 concrete emotions, family code only when not yet distinguishable",
      "4": "0..3 parallel meanings",
      "5": "0..3, user-prioritized",
      "6": "0..N with execution status",
    },
  },
  relationTypes: [
    { type: "belongs_to", meaning: "same-tree parent/child relation; never severity or time" },
    { type: "co_occurrence", meaning: "multiple experiences can be present together; not causality" },
    { type: "awareness_cue", meaning: "one layer suggests where to look; does not fill the target layer" },
    { type: "subjective_appraisal", meaning: "user-confirmed interpretation link; not a fixed cause" },
    { type: "response_match", meaning: "a need and a chosen response may be linked; not a consultant command" },
  ],
  crossLayerRule: "1, 2, 3, 4, 5 and 6 are distinct domains that may connect in one record; no domain substitutes for another.",
} as const;
const analysisModel = {
  kind: "radial_evidence_graph" as const,
  statement: "六层共同解析同一次经验。任意一层都可以成为证据锚点，并向另外五层展开联系核对。",
  rules: [
    "六层作为同时存在的观察域运行；时间顺序、处理步骤和互斥分类不属于该模型。",
    "从当前已有证据的一层出发，分别检查它与其余五层的联系；不按固定起点推进。",
    "跨层联系用于组织理解，不允许从锚点自动生成另一层的具体内容。",
    "具体联系只有在用户原话表达、明确确认或后续补充后才能记为有证据。",
    "未知、拒答、否认和修正都是有效状态，不以填满六层为完成条件。",
    "一个表达可以同时关联多层；每一层仍按自己的定义、纳入条件、排除条件和选择规则判断。",
  ],
} as const;
const theoryContent = { version: emotionOntology.version, principles, analysisModel, compositionRules, layerRules, entries };

export const emotionTheoryManual = {
  schemaVersion: 1,
  version: emotionOntology.version,
  contentHash: stableHash(JSON.stringify(theoryContent)),
  sources: [
    "knowledge/ontology/manuals/emotion_layers_model_v0.1.md",
    "knowledge/ontology/manuals/emotion_layers_codebook_v0.1.md",
    "knowledge/ontology/manuals/emotion_layers_composition_rules_v0.1.md",
  ],
  analysisModel,
  compositionRules,
  principles,
  layerRules,
  entries,
  references: emotionOntology.references as Record<string, string>,
} as const;

export const emotionTheoryEntryByCode = new Map(entries.map((entry) => [entry.code, entry]));

export function otherTheoryLayers(anchor: TheoryLayerId) {
  return theoryLayerIds.filter((layer) => layer !== anchor);
}

export function emotionTheoryFoundationPrompt() {
  return [
    `六层理论版本=${emotionTheoryManual.version}`,
    `理论内容哈希=${emotionTheoryManual.contentHash}`,
    `理论结构=${emotionTheoryManual.analysisModel.kind}`,
    emotionTheoryManual.analysisModel.statement,
    ...emotionTheoryManual.analysisModel.rules.map((rule) => `- ${rule}`),
    `组合规则=${JSON.stringify(emotionTheoryManual.compositionRules)}`,
    "六层定义与边界：",
    ...theoryLayerIds.map((layer) => {
      const rule = emotionTheoryManual.layerRules[layer];
      return [
        `${layer} ${rule.label}`,
        `定义问题=${rule.question}`,
        `纳入=${rule.inclusion}`,
        `排除=${rule.exclusion}`,
        `选择=${rule.selectionRule}`,
      ].join("｜");
    }),
  ].join("\n");
}
