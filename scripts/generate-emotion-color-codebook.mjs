import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "..");
const ontologyRoot = path.join(projectRoot, "knowledge", "ontology");
const sourcePath = path.join(ontologyRoot, "manuals", "emotion_layers_codebook_v0.1.md");
const jsonPath = path.join(projectRoot, "app", "color-codebook.json");
const markdownPath = path.join(ontologyRoot, "generated", "emotion_layers_color_codebook_v0.1.md");

const groups = {
  '1.01': { hue: 210, saturation: 22, lightness: 65, spread: 16, metaphor: '整体感受的环境光' },
  '1.02': { hue: 190, saturation: 26, lightness: 61, spread: 28, metaphor: '能量的亮度与活跃度' },
  '1.03': { hue: 170, saturation: 24, lightness: 60, spread: 34, metaphor: '清晰度与可辨识性' },
  '2.01': { hue: 8, saturation: 54, lightness: 62, spread: 16, metaphor: '循环、呼吸与体温的暖色信号' },
  '2.02': { hue: 28, saturation: 48, lightness: 55, spread: 18, metaphor: '肌肉、内脏与紧缩感的土色信号' },
  '2.03': { hue: 138, saturation: 28, lightness: 57, spread: 36, metaphor: '精力与恢复的植被色信号' },
  '2.04': { hue: 272, saturation: 24, lightness: 54, spread: 30, metaphor: '行动冲动的边缘标记' },
  '3.01': { hue: 46, saturation: 72, lightness: 58, spread: 28, metaphor: '日光、获得与展开' },
  '3.02': { hue: 352, saturation: 54, lightness: 64, spread: 24, metaphor: '体温、亲近与关系温度' },
  '3.03': { hue: 41, saturation: 58, lightness: 54, spread: 18, metaphor: '金属光泽、价值与认可' },
  '3.04': { hue: 3, saturation: 61, lightness: 53, spread: 24, metaphor: '热、血流、警戒与边界' },
  '3.05': { hue: 230, saturation: 39, lightness: 51, spread: 26, metaphor: '暮色、未知与风险扫描' },
  '3.06': { hue: 210, saturation: 38, lightness: 55, spread: 20, metaphor: '水、收缩与失去后的沉降' },
  '3.07': { hue: 326, saturation: 23, lightness: 52, spread: 22, metaphor: '向内收拢的暗玫瑰与自我注视' },
  '3.08': { hue: 77, saturation: 32, lightness: 51, spread: 22, metaphor: '避开、腐败警报与排斥' },
  '3.09': { hue: 188, saturation: 52, lightness: 53, spread: 22, metaphor: '闪现、信息与重新定向' },
  '3.99': { hue: 220, saturation: 12, lightness: 56, spread: 10, metaphor: '尚未归类的开放空间' },
  '4.01': { hue: 174, saturation: 31, lightness: 51, spread: 22, metaphor: '路径、目标与掌舵' },
  '4.02': { hue: 225, saturation: 31, lightness: 54, spread: 20, metaphor: '安全边界与远处风险' },
  '4.03': { hue: 207, saturation: 27, lightness: 55, spread: 18, metaphor: '失去、距离与沉降' },
  '4.04': { hue: 16, saturation: 42, lightness: 54, spread: 20, metaphor: '他人行为、冲突与边界压力' },
  '4.05': { hue: 325, saturation: 24, lightness: 55, spread: 20, metaphor: '自我标准与社会目光' },
  '4.06': { hue: 346, saturation: 30, lightness: 62, spread: 20, metaphor: '关系距离与归属温度' },
  '4.07': { hue: 85, saturation: 27, lightness: 53, spread: 22, metaphor: '价值、偏好与接近/远离' },
  '5.01': { hue: 205, saturation: 44, lightness: 55, spread: 0, metaphor: '安全的稳定蓝' },
  '5.02': { hue: 132, saturation: 25, lightness: 59, spread: 0, metaphor: '恢复的鼠尾草绿' },
  '5.03': { hue: 195, saturation: 50, lightness: 56, spread: 0, metaphor: '信息与清晰的天青' },
  '5.04': { hue: 266, saturation: 27, lightness: 62, spread: 0, metaphor: '被理解的柔和紫灰' },
  '5.05': { hue: 39, saturation: 55, lightness: 55, spread: 0, metaphor: '尊重与价值的金色' },
  '5.06': { hue: 350, saturation: 45, lightness: 65, spread: 0, metaphor: '连接与陪伴的暖玫瑰' },
  '5.07': { hue: 175, saturation: 37, lightness: 55, spread: 0, metaphor: '空间与自主的青绿' },
  '5.08': { hue: 10, saturation: 49, lightness: 55, spread: 0, metaphor: '边界的砖红' },
  '5.09': { hue: 24, saturation: 50, lightness: 63, spread: 0, metaphor: '修复的柔和杏色' },
  '5.10': { hue: 166, saturation: 43, lightness: 48, spread: 0, metaphor: '掌控与能力的深青绿' },
  '5.11': { hue: 292, saturation: 39, lightness: 57, spread: 0, metaphor: '表达的紫红墨水' },
  '5.12': { hue: 48, saturation: 76, lightness: 59, spread: 0, metaphor: '庆祝与分享的亮金黄' },
  '5.99': { hue: 220, saturation: 12, lightness: 58, spread: 0, metaphor: '开放的未命名需要' },
  '6.01': { hue: 152, saturation: 28, lightness: 49, spread: 22, metaphor: '稳定、落地与恢复行动' },
  '6.02': { hue: 194, saturation: 45, lightness: 49, spread: 22, metaphor: '表达、沟通与信息流动' },
  '6.03': { hue: 32, saturation: 48, lightness: 50, spread: 28, metaphor: '介入、修复与向前行动' },
  '9.00': { hue: 220, saturation: 10, lightness: 61, spread: 12, metaphor: '保留、未知与暂不判断' }
};

// Emotional leaves that need a semantically meaningful shade beyond their family hue.
const overrides = {
  '1.01.01': '#B8D8C4', '1.01.02': '#C9A5A8', '1.01.03': '#AAA1C4', '1.01.04': '#949CA6', '1.01.05': '#C7CDD3',
  '1.02.01': '#EEB85B', '1.02.02': '#91B5B4', '1.02.03': '#8291A4',
  '1.03.01': '#71B6A4', '1.03.02': '#B4A470', '1.03.03': '#9A83A4',
  '3.01.01': '#F2C94C', '3.01.02': '#F59E42', '3.01.03': '#D5B65C', '3.01.04': '#E5A968', '3.01.05': '#9DC7A6', '3.01.06': '#A8C970',
  '3.02.01': '#E5A0A5', '3.02.02': '#D98796', '3.02.03': '#C77F8E', '3.02.04': '#B97991', '3.02.05': '#D6A06A', '3.02.06': '#98BDAE',
  '3.03.01': '#D2A642', '3.03.02': '#5EAA99', '3.03.03': '#C9873A', '3.03.04': '#CDAE6A', '3.03.05': '#DEC37D',
  '3.04.01': '#D88876', '3.04.02': '#D76259', '3.04.03': '#C94D4A', '3.04.04': '#962F3B', '3.04.05': '#814051', '3.04.06': '#C97578', '3.04.07': '#BA5A51', '3.04.08': '#9D6A54',
  '3.05.01': '#7787B5', '3.05.02': '#6978AC', '3.05.03': '#7D7AA4', '3.05.04': '#596A99', '3.05.05': '#454F7C', '3.05.06': '#64718E', '3.05.07': '#7C8297',
  '3.06.01': '#7395B9', '3.06.02': '#7C91B1', '3.06.03': '#687FA2', '3.06.04': '#8794A9', '3.06.05': '#506A8C', '3.06.06': '#8E9BA8', '3.06.07': '#6C7186',
  '3.07.01': '#B58A9D', '3.07.02': '#8C637E', '3.07.03': '#9D7289', '3.07.04': '#A06D72', '3.07.05': '#B67E6A', '3.07.06': '#79677A',
  '3.08.01': '#A4AD71', '3.08.02': '#859455', '3.08.03': '#6B7749', '3.08.04': '#A39A62', '3.08.05': '#72825C',
  '3.09.01': '#55B7C3', '3.09.02': '#6C9FAE', '3.09.03': '#4FA6A1', '3.09.04': '#79B78D'
};

function hslToHex(h, s, l) {
  const saturation = s / 100;
  const lightness = l / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const secondary = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const match = lightness - chroma / 2;
  let red = 0;
  let green = 0;
  let blue = 0;
  if (h < 60) [red, green, blue] = [chroma, secondary, 0];
  else if (h < 120) [red, green, blue] = [secondary, chroma, 0];
  else if (h < 180) [red, green, blue] = [0, chroma, secondary];
  else if (h < 240) [red, green, blue] = [0, secondary, chroma];
  else if (h < 300) [red, green, blue] = [secondary, 0, chroma];
  else [red, green, blue] = [chroma, 0, secondary];
  const toHex = (value) => Math.round((value + match) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

function compareCodes(a, b) {
  return a.split('.').map(Number).reduce((difference, part, index) => difference || part - Number(b.split('.')[index]), 0);
}

const text = await readFile(sourcePath, "utf8");
const labels = new Map();
for (const line of text.split(/\r?\n/)) {
  const match = line.match(/^\|\s*`(\d\.\d{2}\.\d{2})`\s*\|\s*([^|]+?)\s*\|/);
  if (match) labels.set(match[1], match[2].trim());
}

const codes = [...labels.keys()].sort(compareCodes);
const membersByGroup = new Map();
for (const code of codes) {
  const group = code.split('.').slice(0, 2).join('.');
  if (!membersByGroup.has(group)) membersByGroup.set(group, []);
  membersByGroup.get(group).push(code);
}

function colorFor(code) {
  if (overrides[code]) return overrides[code];
  const [domain, family, leaf] = code.split('.');
  const group = `${domain}.${family}`;
  const config = groups[group] || { hue: 220, saturation: 15, lightness: 58, spread: 10, metaphor: '未配置的中性色' };
  const members = (membersByGroup.get(group) || []).filter((item) => !item.endsWith('.00') && !item.endsWith('.99'));
  const index = members.indexOf(code);
  const ratio = members.length > 1 && index >= 0 ? index / (members.length - 1) : 0.5;
  const offset = (ratio - 0.5) * config.spread;
  const hue = (config.hue + offset + 360) % 360;
  const saturation = leaf === '00' ? Math.max(config.saturation - 10, 12) : leaf === '99' ? Math.max(config.saturation - 18, 10) : config.saturation;
  const lightness = leaf === '00' ? Math.max(config.lightness - 5, 35) : leaf === '99' ? Math.min(config.lightness + 7, 75) : config.lightness + ((index % 3) - 1) * 3;
  return hslToHex(hue, saturation, lightness);
}

const entries = codes.map((code) => {
  const group = code.split('.').slice(0, 2).join('.');
  const config = groups[group] || { metaphor: '未配置的中性色' };
  return { code, label: labels.get(code), hex: colorFor(code), metaphor: config.metaphor };
});

const markdown = [
  '# 情绪图层颜色代码表 v0.1',
  '',
  '此表由 `scripts/generate-emotion-color-codebook.mjs` 从《情绪图层编码手册 v0.1》生成。每个已有编号对应一个稳定的 HEX 色值；同一情绪家族共享色相隐喻，具体词使用该色相中的不同明暗或偏移色。',
  '',
  '| 编号 | 名称 | HEX | 色彩隐喻 |',
  '| --- | --- | --- | --- |',
  ...entries.map((entry) => `| \`${entry.code}\` | ${entry.label} | \`${entry.hex}\` | ${entry.metaphor} |`),
  '',
  '颜色的组合、显示层级与可访问性规则见《情绪图层颜色系统 v0.1》。'
].join('\n');

await mkdir(path.dirname(markdownPath), { recursive: true });
await Promise.all([
  writeFile(jsonPath, `${JSON.stringify({ version: "0.1", entries }, null, 2)}\n`, "utf8"),
  writeFile(markdownPath, `${markdown}\n`, "utf8"),
]);
console.log(`Generated ${entries.length} color entries.`);
