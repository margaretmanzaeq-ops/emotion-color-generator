import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const ontologyPath = path.join(projectRoot, "app", "emotion-ontology.json");
const catalogPath = path.join(projectRoot, "knowledge", "ontology", "sources", "literature-catalog.json");
const outputDirectory = path.join(projectRoot, "public", "downloads");

const [ontology, catalog] = await Promise.all([
  readFile(ontologyPath, "utf8").then(JSON.parse),
  readFile(catalogPath, "utf8").then(JSON.parse),
]);

await mkdir(outputDirectory, { recursive: true });

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

const csvHeader = [
  "code",
  "label",
  "layer",
  "group_code",
  "parent_code",
  "core_meaning",
  "boundary",
  "definition",
  "hex",
  "color_metaphor",
  "references",
];
const csvRows = ontology.entries.map((entry) => [
  entry.code,
  entry.label,
  entry.layer,
  entry.groupCode,
  entry.parentCode,
  entry.coreMeaning,
  entry.boundary,
  entry.definition,
  entry.hex,
  entry.metaphor,
  entry.references.join(";"),
]);
const csv = `\uFEFF${[csvHeader, ...csvRows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;

const layerNames = {
  "1": "整体体验状态",
  "2": "身体与行为信号",
  "3": "情绪概念",
  "4": "情境意义 / 评价",
  "5": "需要",
  "6": "回应行动",
  "9": "记录控制",
};
const layerSummary = Object.entries(layerNames)
  .map(([id, label]) => `| ${id} | ${label} | ${ontology.entries.filter((entry) => entry.layer === id).length} |`)
  .join("\n");

const literatureRows = catalog.items.map((item, index) => {
  const links = [
    item.landingUrl ? `[出版记录](${item.landingUrl})` : null,
    item.fullTextUrl ? `[开放全文](${item.fullTextUrl})` : null,
  ].filter(Boolean).join(" · ") || "书目信息";
  const citation = `${item.authors} (${item.year}). ${item.title}. ${item.publication}.`;
  return [
    `### ${String(index + 1).padStart(2, "0")} · ${item.title}`,
    "",
    `- 书目信息：${citation}`,
    `- 理论分组：${item.strand}`,
    `- 进入系统的贡献：${item.contribution}`,
    `- 解释边界：${item.boundary}`,
    `- 获取方式：${item.access} · ${links}`,
  ].join("\n");
}).join("\n\n");

const readingGuide = `# MoodLens 情绪编码系统：理论与阅读说明

版本：${catalog.version}  
本体版本：${ontology.version}

## 1. 研究口径

${catalog.method}

这套系统的目标是把一次经验中的整体状态、身体信号、情绪概念、主观意义、需要与行动分开记录。它不是临床量表，不提供诊断阈值，也没有任何单篇论文直接验证当前六域模型。文献提供概念工具和边界；一条用户记录是否成立，仍以用户原话与确认作为证据。

## 2. 当前本体

| 一级域 | 名称 | 条目数 |
| --- | --- | ---: |
${layerSummary}

总计 ${ontology.entries.length} 项，其中 ${ontology.entries.filter((entry) => entry.layer !== "9").length} 项语义条目、${ontology.entries.filter((entry) => entry.layer === "9").length} 项记录控制。

## 3. 建构原则

${ontology.principles.map((principle, index) => `${index + 1}. ${principle}`).join("\n")}

## 4. 文献目录、贡献与边界

${literatureRows}

## 5. 获取与版权说明

开放获取论文只链接到作者、期刊或公共学术档案提供的合法全文。其余资料链接到 DOI、出版社页面或仅保留书目信息；本下载包不包含受版权保护的论文和图书 PDF。

## 6. 配套文件

- \`moodlens-emotion-codebook-v0.1.csv\`：完整条目表，可直接筛选和审阅。
- \`moodlens-emotion-ontology-v0.1.json\`：运行时本体，包含规则、条目与来源映射。
- \`moodlens-references.bib\`：可导入 Zotero、EndNote 或论文工程的参考文献。
`;

function bibField(name, value) {
  return value ? `  ${name} = {${value}},` : null;
}

const bibtex = catalog.items.map((item) => {
  const type = item.type === "book" ? "book" : item.type === "inproceedings" ? "inproceedings" : "article";
  const fields = [
    bibField("author", item.bibAuthors),
    bibField("title", item.title),
    bibField("year", item.year),
    bibField("journal", item.journal),
    bibField("booktitle", item.booktitle),
    bibField("volume", item.volume),
    bibField("number", item.issue),
    bibField("pages", item.pages),
    bibField("publisher", item.publisher),
    bibField("doi", item.doi),
    bibField("url", item.landingUrl ?? item.fullTextUrl),
  ].filter(Boolean);
  return `@${type}{${item.id},\n${fields.join("\n")}\n}`;
}).join("\n\n");

await Promise.all([
  writeFile(path.join(outputDirectory, "moodlens-emotion-codebook-v0.1.csv"), csv, "utf8"),
  writeFile(path.join(outputDirectory, "moodlens-emotion-ontology-v0.1.json"), `${JSON.stringify(ontology, null, 2)}\n`, "utf8"),
  writeFile(path.join(outputDirectory, "moodlens-theory-reading-guide.md"), readingGuide, "utf8"),
  writeFile(path.join(outputDirectory, "moodlens-references.bib"), `${bibtex}\n`, "utf8"),
]);

console.log(`Generated theory downloads for ${ontology.entries.length} ontology entries and ${catalog.items.length} literature sources.`);
