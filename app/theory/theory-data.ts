import ontology from "@/app/emotion-ontology.json";
import literatureCatalog from "@/knowledge/ontology/sources/literature-catalog.json";

export type OntologyEntry = {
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

export type LiteratureItem = (typeof literatureCatalog.items)[number];

export const ontologyEntries = ontology.entries as OntologyEntry[];
export const ontologyReferences = ontology.references as Record<string, string>;
export const literatureItems = literatureCatalog.items as LiteratureItem[];

export const layerProfiles = [
  {
    id: "1",
    label: "整体体验状态",
    shortLabel: "整体状态",
    question: "我大致舒服吗、能量如何、清楚吗？",
    purpose: "为还说不清具体情绪的时刻保留一个低负担入口。",
    inclusion: "用户主观报告的基调、唤醒或清晰度。",
    exclusion: "整体状态不等于具体情绪；高唤醒不能自动解释成焦虑或愤怒。",
    selection: "三个二级组通常各选 0 或 1 项；冲突体验用“混合”或保留说明。",
    accent: "#8d754e",
  },
  {
    id: "2",
    label: "身体与行为信号",
    shortLabel: "身体信号",
    question: "我的身体或行动冲动怎样？",
    purpose: "记录能够直接觉察到的身体变化与行动冲动，不抢先解释。",
    inclusion: "身体反应、精力状态、行动冲动及外显反应。",
    exclusion: "心跳快、想躲开、沉默都不是某种情绪的同义词。",
    selection: "允许多选；每项都需要用户原话或忠实缩写作为证据。",
    accent: "#8a685d",
  },
  {
    id: "3",
    label: "情绪概念",
    shortLabel: "情绪概念",
    question: "我感到什么？",
    purpose: "以家族和具体词两级结构，帮助用户从模糊方向走向更准确的命名。",
    inclusion: "用户主观体验中的情绪家族或具体情绪词。",
    exclusion: "身体状态、关系处境、评价、需要和行动不能冒充情绪词。",
    selection: "具体词优先；尚不能细分时使用家族码；允许 1–3 个跨家族情绪并存。",
    accent: "#486f70",
  },
  {
    id: "4",
    label: "情境意义 / 评价",
    shortLabel: "意义评价",
    question: "我把这件事理解成什么？",
    purpose: "把目标、风险、损失、责任、标准、关系和价值作为可核对的主观意义。",
    inclusion: "用户已经表达或确认的情境解释。",
    exclusion: "评价不是客观事实，也不能从情绪词反推出唯一原因。",
    selection: "可以并列；相反评价保留对象与情境，不由系统机械删去。",
    accent: "#65749a",
  },
  {
    id: "5",
    label: "需要",
    shortLabel: "需要",
    question: "什么需要被保护、恢复或满足？",
    purpose: "把体验转成用户可以判断优先级的照顾方向。",
    inclusion: "用户此刻希望获得、恢复或守住的条件。",
    exclusion: "需要不是情绪的唯一原因，不能从评价自动生成。",
    selection: "可多选并由用户排序；AI 只能提出候选，不能替用户决定重要性。",
    accent: "#5f7b68",
  },
  {
    id: "6",
    label: "回应行动",
    shortLabel: "回应行动",
    question: "我决定或尝试怎样回应？",
    purpose: "记录可以观察和复盘的行动类型，并把计划与完成状态分开。",
    inclusion: "用户已经表达、选择或确认的回应。",
    exclusion: "行动不能反向证明前面的情绪或评价正确。",
    selection: "行动代码与计划、尝试、完成、未执行等状态分别保存。",
    accent: "#a16e4f",
  },
] as const;

export const controlProfile = {
  id: "9",
  label: "记录控制",
  shortLabel: "记录控制",
  question: "这里是否需要保留未知、跳过或自定义？",
  purpose: "让“不知道”“不想回答”和现有词表之外的表达成为合法结果。",
  inclusion: "暂时不知道、暂不回答、自定义补充。",
  exclusion: "未知不等于没有感受，跳过不等于否认。",
  selection: "尊重用户原词，不由系统替换成最接近的既有代码。",
  accent: "#7b817e",
} as const;

export const allProfiles = [...layerProfiles, controlProfile];

export const theoryStrands = [
  {
    number: "01",
    title: "原型与层级：情绪词怎样从宽到细",
    sources: "Shaver et al. · Storm & Storm · Laros & Steenkamp",
    finding: "人们的情绪知识不是一张平铺词表。宽泛类别、基本家族和具体词之间可以形成层级，但不同研究给出的树并不完全相同。",
    decision: "保留“家族码 + 具体词”两级结构；代码数字只表示位置，不表示严重度、时间或心理深度。",
  },
  {
    number: "02",
    title: "词汇边界：感受不全是情绪",
    sources: "Ortony, Clore & Foss · Thomson & Crocker",
    finding: "“累”“胸闷”“被拒绝”“想逃开”和“担心”都可能出现在自我报告中，但它们分别指向身体、处境、行动冲动和情绪。",
    decision: "把整体状态、身体信号、情绪概念、意义评价拆成不同信息域，避免 AI 用一个标签吞掉整段经验。",
  },
  {
    number: "03",
    title: "评价理论：情绪与‘这对我意味着什么’",
    sources: "OCC · Smith & Lazarus",
    finding: "目标是否受阻、是否有威胁、谁负有责任、能否应对等评价，与具体情绪之间存在有意义的关系。",
    decision: "意义域只保存用户表达或确认的解释；理论负责提供问题，不负责宣布原因。",
  },
  {
    number: "04",
    title: "类别与连续性：边界可以模糊",
    sources: "Cowen & Keltner · GoEmotions · Zupan et al.",
    finding: "细粒度类别比简单正负性保留更多信息，但类别之间有连续过渡；研究者给出的选项也会改变分类结果。",
    decision: "允许多选、混合、家族级暂存、自定义和暂不判断，不把词表完整度当作用户完整度。",
  },
  {
    number: "05",
    title: "功能视角：从理解走向可选择的回应",
    sources: "Plutchik · Panksepp",
    finding: "情绪与保护、趋近、排斥、连接、探索和失去等功能问题有关，但日常语言不能被直接还原成脑区或固定程序。",
    decision: "把需要与行动独立保存；只把功能理论转译为可选择的问题，不做神经心理推断。",
  },
] as const;

export const researchStages = [
  {
    number: "01",
    title: "界定问题",
    body: "目标不是训练诊断分类器，而是让普通人把一段经验说得更准确，同时保留“不知道”和“我不同意”。",
    output: "研究问题与伦理边界",
  },
  {
    number: "02",
    title: "定向检索",
    body: "围绕概念层级、情感词汇、评价理论、连续类别和功能理论建立 12 篇核心来源索引；没有把这一步包装成系统综述。",
    output: "12 篇核心来源",
  },
  {
    number: "03",
    title: "构念拆分",
    body: "逐项比较每篇文献能回答的问题与不能支持的推断，把状态、身体、情绪、评价、需要和行动分开。",
    output: "六个经验域",
  },
  {
    number: "04",
    title: "受控词表",
    body: "每个条目写入唯一代码、核心含义、相近项边界、父级、颜色和文献键；“其他”与记录控制承担开放性。",
    output: "173 项版本化本体",
  },
  {
    number: "05",
    title: "产品化校验",
    body: "由生成脚本把人工手册编译成运行时 JSON，并用测试检查数量、编号、颜色和来源一致性；模型只能检索候选，不能改写定义。",
    output: "可复现的生成链",
  },
] as const;

export const relationTypes = [
  ["属于", "同一树内的父子关系", "3.05.02 担心 属于 3.05.00 恐惧 / 焦虑家族"],
  ["共现", "多种体验同时存在，不表达因果", "恼火 + 委屈"],
  ["觉察线索", "一层提示值得询问另一层", "心跳加快 ⇢ 询问情绪，但不自动写入担心"],
  ["主观评价", "用户确认后的意义联系", "担心 ⇢ 感到不确定"],
  ["回应匹配", "需要与用户选择行动的关系", "信息与确定性 ⇢ 请求澄清"],
] as const;

export const layerCounts = Object.fromEntries(
  allProfiles.map((profile) => [profile.id, ontologyEntries.filter((entry) => entry.layer === profile.id).length]),
) as Record<string, number>;

export const referenceUsage = Object.fromEntries(
  Object.keys(ontologyReferences).map((reference) => [
    reference,
    ontologyEntries.filter((entry) => entry.references.includes(reference)).length,
  ]),
) as Record<string, number>;

export const totalSemanticEntries = ontologyEntries.filter((entry) => entry.layer !== "9").length;
export const totalControlEntries = ontologyEntries.filter((entry) => entry.layer === "9").length;

export function literatureByKey(key: string) {
  return literatureItems.find((item) => item.ontologyKey === key) ?? null;
}
