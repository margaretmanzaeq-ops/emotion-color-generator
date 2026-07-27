"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import colorCodebook from "./color-codebook.json";

type ColorEntry = { code: string; label: string; hex: string; metaphor: string };
type ActionStatus = "计划" | "尝试中" | "已完成" | "未执行" | "待调整";
type Action = { code: string; status: ActionStatus };
type Preset = { name: string; state: string[]; signals: string[]; emotions: string[]; appraisals: string[]; needs: string[]; actions: Action[] };
type ViewMode = "emblem" | "badge";
type LayerId = "1" | "2" | "3" | "4" | "5" | "6";
type BandSegment = ColorEntry & { marker?: string; isFallback?: boolean };
type LayerBand = { layer: LayerId; label: string; segments: BandSegment[] };

const entries = colorCodebook.entries as ColorEntry[];
const entryByCode = new Map(entries.map((entry) => [entry.code, entry]));
const layerLabels: Record<LayerId, string> = {
  "1": "整体状态", "2": "身体与行为信号", "3": "情绪概念", "4": "情境意义", "5": "此刻需要", "6": "回应行动",
};
const emotionFamilies = [["3.01", "快乐 / 满足"], ["3.02", "连接 / 爱"], ["3.03", "骄傲 / 被认可"], ["3.04", "愤怒 / 边界"], ["3.05", "恐惧 / 焦虑"], ["3.06", "悲伤 / 失去"], ["3.07", "羞耻 / 内疚"], ["3.08", "厌恶 / 排斥"], ["3.09", "惊讶 / 意识到"]];
const meaningFamilies = [["4.01", "目标与掌控"], ["4.02", "安全、风险与应对"], ["4.03", "损失与分离"], ["4.04", "他人责任与边界"], ["4.05", "自我标准与社会评价"], ["4.06", "关系与归属"], ["4.07", "偏好与价值"]];
const presets: Preset[] = [
  { name: "焦虑与准备", state: ["1.01.02", "1.02.01", "1.03.01"], signals: ["2.01.01", "2.02.01", "2.04.05"], emotions: ["3.05.02", "3.05.01"], appraisals: ["4.02.02", "4.05.04"], needs: ["5.03.00", "5.10.00"], actions: [{ code: "6.03.01", status: "已完成" }, { code: "6.01.01", status: "计划" }] },
  { name: "边界被触碰", state: ["1.01.02", "1.02.01", "1.03.02"], signals: ["2.02.02", "2.04.02"], emotions: ["3.04.02", "3.04.06"], appraisals: ["4.04.03", "4.05.03"], needs: ["5.08.00", "5.05.00"], actions: [{ code: "6.01.01", status: "已完成" }, { code: "6.03.02", status: "计划" }] },
  { name: "机会与未知", state: ["1.01.03", "1.02.01", "1.03.01"], signals: ["2.01.01"], emotions: ["3.01.02", "3.05.03"], appraisals: ["4.01.02", "4.02.02"], needs: ["5.03.00", "5.12.00"], actions: [{ code: "6.02.03", status: "计划" }, { code: "6.03.05", status: "已完成" }] },
];

function familyOf(code: string) { return code.split(".").slice(0, 2).join("."); }
function compareCodes(left: string, right: string) { return left.split(".").map(Number).reduce((result, part, index) => result || part - Number(right.split(".")[index]), 0); }
function leafEntries(family: string) { return entries.filter((entry) => familyOf(entry.code) === family && !entry.code.endsWith(".00") && !entry.code.endsWith(".99")); }
function selectedEntries(codes: string[]) { return codes.map((code) => entryByCode.get(code)).filter((entry): entry is ColorEntry => Boolean(entry)); }
function optionClass(selected: boolean) { return selected ? "option optionSelected" : "option"; }
function fallbackSegment(layer: LayerId): BandSegment { return { code: `display.unrecorded.${layer}`, label: "未记录", hex: "#D8DDE0", metaphor: "显示占位，不代表情绪判断", marker: "未记录", isFallback: true }; }
function pointAt(cx: number, cy: number, radius: number, angle: number) { const radians = ((angle - 90) * Math.PI) / 180; return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) }; }
function polygonRadius(radius: number, angle: number, sides = 12) { const sector = 360 / sides; const local = ((((angle + sector / 2) % sector) + sector) % sector) - sector / 2; return radius * Math.cos(Math.PI / sides) / Math.cos((local * Math.PI) / 180); }
function ornamentPath(inner: number, outer: number, start: number, end: number) {
  const sweep = end - start; const steps = Math.max(4, Math.ceil(sweep / 7)); const angles = Array.from({ length: steps + 1 }, (_, index) => start + (sweep * index) / steps);
  const outerPoints = angles.map((angle) => pointAt(200, 200, polygonRadius(outer, angle), angle));
  const innerPoints = [...angles].reverse().map((angle) => pointAt(200, 200, polygonRadius(inner, angle), angle));
  return `M ${outerPoints.map((point) => `${point.x} ${point.y}`).join(" L ")} L ${innerPoints.map((point) => `${point.x} ${point.y}`).join(" L ")} Z`;
}
function formatTime(date: Date) { return new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" }).format(date); }

function ChoiceButton({ entry, selected, onClick }: { entry: ColorEntry; selected: boolean; onClick: () => void }) {
  return <button className={optionClass(selected)} type="button" onClick={onClick} aria-pressed={selected}><i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code></button>;
}

function RecordRegister({ bands, recordedAt }: { bands: LayerBand[]; recordedAt: string | null }) {
  return <aside className="recordRegister" aria-label="本次记录的外围信息层"><div className="recordTime"><span>记录时间</span><strong>{recordedAt ?? "尚未生成"}</strong></div>{bands.map((band) => <article className="recordRegisterRow" key={band.layer}><div><b>{band.layer}</b><strong>{band.label}</strong></div><p>{band.segments.map((segment) => <span key={segment.code}><i aria-hidden="true" style={{ backgroundColor: segment.hex }} /><span>{segment.isFallback ? "未记录" : `${segment.code} ${segment.label}`}{segment.marker ? ` · ${segment.marker}` : ""}</span><small>{segment.hex}</small></span>)}</p></article>)}</aside>;
}

export default function Home() {
  const [context, setContext] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("emblem");
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [stateCodes, setStateCodes] = useState(["1.01.02", "1.02.01", "1.03.02"]);
  const [signalCodes, setSignalCodes] = useState(["2.01.01", "2.02.01"]);
  const [emotionCodes, setEmotionCodes] = useState(["3.05.02", "3.05.01"]);
  const [appraisalCodes, setAppraisalCodes] = useState(["4.02.02", "4.05.04"]);
  const [needCodes, setNeedCodes] = useState(["5.03.00", "5.10.00"]);
  const [actions, setActions] = useState<Action[]>([{ code: "6.03.01", status: "已完成" }, { code: "6.01.01", status: "计划" }]);
  const [recordedAt, setRecordedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState("已按编号生成六层满填色带");
  const exportSvgRef = useRef<SVGSVGElement>(null);

  const stateByFamily = useMemo(() => new Map(stateCodes.map((code) => [familyOf(code), code])), [stateCodes]);
  const primaryEmotionCode = emotionCodes[0];
  const actionStatusByCode = useMemo(() => new Map(actions.map((action) => [action.code, action.status])), [actions]);
  const bands = useMemo<LayerBand[]>(() => {
    const build = (layer: LayerId, items: BandSegment[]) => ({ layer, label: layerLabels[layer], segments: items.length ? [...items].sort((left, right) => compareCodes(left.code, right.code)) : [fallbackSegment(layer)] });
    return [build("1", selectedEntries(stateCodes)), build("2", selectedEntries(signalCodes)), build("3", selectedEntries(emotionCodes).map((entry) => ({ ...entry, marker: entry.code === primaryEmotionCode ? "主" : undefined }))), build("4", selectedEntries(appraisalCodes)), build("5", selectedEntries(needCodes).map((entry) => ({ ...entry, marker: `P${needCodes.indexOf(entry.code) + 1}` }))), build("6", selectedEntries(actions.map((action) => action.code)).map((entry) => ({ ...entry, marker: actionStatusByCode.get(entry.code) })) )];
  }, [actionStatusByCode, actions, appraisalCodes, emotionCodes, needCodes, primaryEmotionCode, signalCodes, stateCodes]);
  const layoutSignature = bands.map((band) => `${band.layer}:${band.segments.map((segment) => segment.code).join(",")}`).join(";");
  const exportRows = useMemo(() => {
    let y = 835;
    return [0, 1, 2].map((row) => {
      const segmentCount = Math.max(bands[row * 2].segments.length, bands[row * 2 + 1].segments.length);
      const height = Math.max(190, 72 + segmentCount * 28);
      const result = { y, height };
      y += height + 24;
      return result;
    });
  }, [bands]);
  const exportSheetHeight = exportRows[2].y + exportRows[2].height + 70;

  function markRecordTime() { setRecordedAt(formatTime(new Date())); }
  function setState(code: string) { const family = familyOf(code); setStateCodes((current) => [...current.filter((item) => familyOf(item) !== family), code]); }
  function toggleCode(code: string, setter: Dispatch<SetStateAction<string[]>>) { setter((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]); }
  function setPrimaryEmotion(code: string) { setEmotionCodes((current) => [code, ...current.filter((item) => item !== code)]); setNotice("已标记主情绪；色块顺序仍按编号保持不变"); }
  function toggleAction(code: string) { setActions((current) => current.some((action) => action.code === code) ? current.filter((action) => action.code !== code) : [...current, { code, status: "计划" }]); }
  function setActionStatus(code: string, status: ActionStatus) { setActions((current) => current.map((action) => action.code === code ? { ...action, status } : action)); }
  function moveNeed(code: string, direction: -1 | 1) { setNeedCodes((current) => { const index = current.indexOf(code); const target = index + direction; if (index < 0 || target < 0 || target >= current.length) return current; const next = [...current]; [next[index], next[target]] = [next[target], next[index]]; return next; }); }
  function applyPreset(preset: Preset) { setStateCodes(preset.state); setSignalCodes(preset.signals); setEmotionCodes(preset.emotions); setAppraisalCodes(preset.appraisals); setNeedCodes(preset.needs); setActions(preset.actions); markRecordTime(); setNotice(`已载入「${preset.name}」`); }
  function reset() { setContext(""); setStateCodes([]); setSignalCodes([]); setEmotionCodes([]); setAppraisalCodes([]); setNeedCodes([]); setActions([]); setRecordedAt(null); setNotice("已清空；每层以明确的“未记录”色块显示"); }
  function generate() { markRecordTime(); setNotice(viewMode === "emblem" ? "已生成纯几何编码纹章。" : "已生成纯几何六行略章。"); }
  const exportData = { contextText: context || undefined, recordedAt: recordedAt || undefined, stateCodes, signalCodes, emotions: emotionCodes.map((code, index) => ({ code, role: index === 0 ? "primary" : "additional" })), appraisalCodes, needs: needCodes.map((code, index) => ({ code, priority: index + 1 })), actions, visualization: { view: viewMode, layoutVersion: "filled-bands-v1", segmentOrder: "canonical-code", allocation: "equal-share", layoutSignature } };
  async function copyData() { await navigator.clipboard.writeText(JSON.stringify(exportData, null, 2)); setNotice("结构化数据已复制"); }
  function svgBlob() {
    const svg = exportSvgRef.current;
    if (!svg) return null;
    const source = new XMLSerializer().serializeToString(svg);
    return new Blob([`<?xml version="1.0" encoding="UTF-8"?>${source}`], { type: "image/svg+xml;charset=utf-8" });
  }
  function downloadSvg() {
    const blob = svgBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob); const link = document.createElement("a");
    link.href = url; link.download = `emotion-layers-${viewMode}.svg`; link.click(); URL.revokeObjectURL(url);
  }
  function downloadPng() {
    const blob = svgBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob); const image = new Image();
    image.onload = () => { const canvas = document.createElement("canvas"); canvas.width = 2160; canvas.height = Math.round(2160 * exportSheetHeight / 1080); const context2d = canvas.getContext("2d"); if (context2d) { context2d.fillStyle = "#f4f5f1"; context2d.fillRect(0, 0, canvas.width, canvas.height); context2d.drawImage(image, 0, 0, canvas.width, canvas.height); const link = document.createElement("a"); link.href = canvas.toDataURL("image/png"); link.download = `emotion-layers-${viewMode}.png`; link.click(); } URL.revokeObjectURL(url); };
    image.src = url;
  }
  useEffect(() => { const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setIsExportOpen(false); }; window.addEventListener("keydown", onKeyDown); return () => window.removeEventListener("keydown", onKeyDown); }, []);

  return <main className="appShell">
    <header className="topBar"><div><p className="eyebrow">Emotion Layers / v0.3</p><h1>情绪图层 色彩生成器</h1></div><div className="topActions"><button className="quietButton" type="button" onClick={reset}>清空</button><button className="primaryButton" type="button" onClick={generate}>生成图层</button></div></header>
    <section className="introRow" aria-label="生成器说明"><p>手动选择编号，把一次觉察整理为六个并列维度。颜色辅助区分，不识别、不判断情绪。</p><span className="notice" role="status">{notice}</span></section>
    <div className="workspace">
      <aside className="controlPanel" aria-label="编号选择器">
        <section className="controlSection"><div className="sectionHeading"><div><span className="sectionCode">00</span><h2>快速验证</h2></div><p>载入不同组合，比较同一规则下的图形。</p></div><div className="presetRow">{presets.map((preset) => <button className="presetButton" type="button" key={preset.name} onClick={() => applyPreset(preset)}>{preset.name}</button>)}</div></section>
        <section className="controlSection"><div className="sectionHeading compact"><div><span className="sectionCode">01</span><h2>具体事件</h2></div><p>自由文本不参与颜色编码。</p></div><textarea value={context} onChange={(event) => setContext(event.target.value)} placeholder="例如：明天要公开演讲" aria-label="具体事件自由文本" /></section>
        <section className="controlSection"><div className="sectionHeading compact"><div><span className="sectionCode">1</span><h2>整体状态</h2></div><p>每一组通常选一个，成为状态层的三个色块。</p></div>{["1.01", "1.02", "1.03"].map((family) => <div className="optionGroup" key={family}><p className="groupLabel">{family === "1.01" ? "感受基调" : family === "1.02" ? "唤醒与能量" : "清晰程度"}</p><div className="optionGrid">{leafEntries(family).map((entry) => <ChoiceButton entry={entry} selected={stateByFamily.get(family) === entry.code} onClick={() => setState(entry.code)} key={entry.code} />)}</div></div>)}</section>
        <details className="controlSection" open><summary><span className="sectionCode">2</span>身体与行为信号 <small>可多选</small></summary><div className="detailsBody">{["2.01", "2.02", "2.03", "2.04"].map((family) => <div className="optionGroup" key={family}><p className="groupLabel">{family === "2.01" ? "自主神经与呼吸" : family === "2.02" ? "肌肉与胃部" : family === "2.03" ? "精力与恢复" : "行动冲动"}</p><div className="optionGrid">{leafEntries(family).map((entry) => <ChoiceButton entry={entry} selected={signalCodes.includes(entry.code)} onClick={() => toggleCode(entry.code, setSignalCodes)} key={entry.code} />)}</div></div>)}</div></details>
        <details className="controlSection" open><summary><span className="sectionCode">3</span>情绪概念 <small>可多选</small></summary><div className="detailsBody">{emotionFamilies.map(([family, name]) => <div className="optionGroup" key={family}><p className="groupLabel">{name}</p><div className="optionGrid">{leafEntries(family).map((entry) => <ChoiceButton entry={entry} selected={emotionCodes.includes(entry.code)} onClick={() => toggleCode(entry.code, setEmotionCodes)} key={entry.code} />)}</div></div>)}</div></details>
        <details className="controlSection"><summary><span className="sectionCode">4</span>情境意义 <small>可多选</small></summary><div className="detailsBody">{meaningFamilies.map(([family, name]) => <div className="optionGroup" key={family}><p className="groupLabel">{name}</p><div className="optionGrid">{leafEntries(family).map((entry) => <ChoiceButton entry={entry} selected={appraisalCodes.includes(entry.code)} onClick={() => toggleCode(entry.code, setAppraisalCodes)} key={entry.code} />)}</div></div>)}</div></details>
        <details className="controlSection" open><summary><span className="sectionCode">5</span>此刻需要 <small>可多选</small></summary><div className="detailsBody"><div className="optionGrid">{entries.filter((entry) => entry.code.startsWith("5.") && entry.code.endsWith(".00") && !entry.code.startsWith("5.99")).map((entry) => <ChoiceButton entry={entry} selected={needCodes.includes(entry.code)} onClick={() => toggleCode(entry.code, setNeedCodes)} key={entry.code} />)}</div></div></details>
        <details className="controlSection"><summary><span className="sectionCode">6</span>回应行动 <small>可多选</small></summary><div className="detailsBody">{["6.01", "6.02", "6.03"].map((family) => <div className="optionGroup" key={family}><p className="groupLabel">{family === "6.01" ? "暂停与身体照顾" : family === "6.02" ? "表达与连接" : "问题处理与修复"}</p><div className="optionGrid">{leafEntries(family).map((entry) => <ChoiceButton entry={entry} selected={actions.some((action) => action.code === entry.code)} onClick={() => toggleAction(entry.code)} key={entry.code} />)}</div></div>)}</div></details>
      </aside>
      <section className="resultPanel" aria-label="色层生成结果">
        <div className="resultHeader"><div><p className="eyebrow">Filled Bands / v1</p><h2>本次情绪图层</h2></div><span className="recordLabel">手动组合 / 不作诊断</span></div>
        <div className="resultActions"><div className="viewSwitch" role="group" aria-label="呈现模式"><button className={viewMode === "emblem" ? "viewSwitchActive" : ""} type="button" onClick={() => setViewMode("emblem")} aria-pressed={viewMode === "emblem"}>纹章</button><button className={viewMode === "badge" ? "viewSwitchActive" : ""} type="button" onClick={() => setViewMode("badge")} aria-pressed={viewMode === "badge"}>略章</button></div><button className="quietButton exportButton" type="button" onClick={() => setIsExportOpen(true)}>查看大图</button></div>
        {viewMode === "emblem" && <section className="filledCard emblemCard" aria-label="纯几何编码纹章"><div className="compositionHeading"><div><span className="smallLabel">Code emblem</span><h3>编码纹章</h3></div><p>核心不含文字或符号</p></div><div className="emblemStage"><div className="emblemCore"><svg className="emblemMap" viewBox="0 0 400 400" role="img" aria-label="由六层颜色构成的纯几何纹章"><title>纯几何编码纹章</title>{bands.map((band, index) => { const outer = 192 - index * 28; const inner = outer - 22; const share = 360 / band.segments.length; const phase = index % 2 === 0 ? 0 : 15; return <g key={band.layer}>{band.segments.map((segment, segmentIndex) => <path key={segment.code} d={ornamentPath(inner, outer, phase + segmentIndex * share, phase + (segmentIndex + 1) * share)} fill={segment.hex}><title>{`${segment.code} ${segment.label}`}</title></path>)}</g>; })}<polygon className="emblemCenter" points="200,166 229,183 229,217 200,234 171,217 171,183" /></svg></div><RecordRegister bands={bands} recordedAt={recordedAt} /></div></section>}
        {viewMode === "badge" && <section className="filledCard badgeCard" aria-label="纯几何六行略章"><div className="compositionHeading"><div><span className="smallLabel">Six band emblem</span><h3>六行略章</h3></div><p>略章核心不含文字或符号</p></div><div className="badgeStage"><div className="badgeCore" role="img" aria-label="由六行等分颜色色带组成的纯几何略章">{bands.map((band) => <div className="badgeBand" key={band.layer} title={`${band.label}：${band.segments.map((segment) => `${segment.code} ${segment.label}`).join("、")}`}>{band.segments.map((segment) => <i key={segment.code} style={{ backgroundColor: segment.hex }} />)}</div>)}</div><RecordRegister bands={bands} recordedAt={recordedAt} /></div></section>}
        <div className="metadataGrid"><section className="outputSection"><div className="outputHeading"><h3>标记设置</h3><span>不改变色块顺序或面积</span></div><div className="metadataControls"><div><strong>主情绪</strong>{emotionCodes.length ? emotionCodes.map((code) => <button className="markerControl" type="button" key={code} onClick={() => setPrimaryEmotion(code)}>{code === primaryEmotionCode ? "主" : "设主"} {entryByCode.get(code)?.label}</button>) : <span className="emptyText">尚未选择</span>}</div><div><strong>需要优先级</strong>{needCodes.length ? needCodes.map((code, index) => <span className="priorityControl" key={code}><em>P{index + 1}</em>{entryByCode.get(code)?.label}<button type="button" onClick={() => moveNeed(code, -1)} disabled={index === 0} aria-label={`上移 ${entryByCode.get(code)?.label}`}>↑</button><button type="button" onClick={() => moveNeed(code, 1)} disabled={index === needCodes.length - 1} aria-label={`下移 ${entryByCode.get(code)?.label}`}>↓</button></span>) : <span className="emptyText">尚未选择</span>}</div><div><strong>行动状态</strong>{actions.length ? actions.map((action) => <label className="actionControl" key={action.code}>{entryByCode.get(action.code)?.label}<select aria-label={`${entryByCode.get(action.code)?.label} 的执行状态`} value={action.status} onChange={(event) => setActionStatus(action.code, event.target.value as ActionStatus)}>{(["计划", "尝试中", "已完成", "未执行", "待调整"] as const).map((status) => <option key={status}>{status}</option>)}</select></label>) : <span className="emptyText">尚未选择</span>}</div></div></section><section className="outputSection"><div className="outputHeading"><h3>结构化输出</h3><button className="quietButton" type="button" onClick={copyData}>复制 JSON</button></div><pre>{JSON.stringify(exportData, null, 2)}</pre></section></div>
        {isExportOpen && <div className="exportOverlay" role="dialog" aria-modal="true" aria-label="情绪图层大图预览"><div className="exportDialog"><header><div><span className="smallLabel">Shareable record</span><h3>{viewMode === "emblem" ? "纹章大图" : "略章大图"}</h3></div><div><button className="quietButton" type="button" onClick={downloadSvg}>下载 SVG</button><button className="primaryButton" type="button" onClick={downloadPng}>下载 PNG</button><button className="quietButton" type="button" onClick={() => setIsExportOpen(false)}>关闭</button></div></header><div className="exportCanvas"><svg ref={exportSvgRef} className="exportSheet" viewBox={`0 0 1080 ${exportSheetHeight}`} xmlns="http://www.w3.org/2000/svg" role="img" aria-label="可下载的情绪图层记录大图"><rect width="1080" height={exportSheetHeight} fill="#f4f5f1" /><path d="M 66 62 H 1014" stroke="#16222a" strokeWidth="3" /><path d={`M 66 ${exportSheetHeight - 50} H 1014`} stroke="#16222a" strokeWidth="3" /><text x="68" y="105" fill="#244a54" fontFamily="Georgia, serif" fontSize="40">情绪图层</text><text x="70" y="135" fill="#53686e" fontFamily="Arial, sans-serif" fontSize="16" letterSpacing="3">{viewMode === "emblem" ? "CODE EMBLEM / MANUAL RECORD" : "SIX-BAND EMBLEM / MANUAL RECORD"}</text><text x="1010" y="111" textAnchor="end" fill="#53686e" fontFamily="Arial, sans-serif" fontSize="17">{recordedAt ?? "尚未生成"}</text>{viewMode === "emblem" ? <g transform="translate(270 175) scale(1.35)">{bands.map((band, index) => { const outer = 192 - index * 28; const inner = outer - 22; const share = 360 / band.segments.length; const phase = index % 2 === 0 ? 0 : 15; return <g key={band.layer}>{band.segments.map((segment, segmentIndex) => <path key={segment.code} d={ornamentPath(inner, outer, phase + segmentIndex * share, phase + (segmentIndex + 1) * share)} fill={segment.hex} stroke="#16222a" strokeWidth="1.25" strokeLinejoin="bevel" />)}</g>; })}<polygon points="200,166 229,183 229,217 200,234 171,217 171,183" fill="#f9faf7" stroke="#294952" strokeWidth="2" /></g> : <g transform="translate(120 205)">{bands.map((band, index) => { const y = index * 72; const width = 840 / band.segments.length; return <g key={band.layer}>{band.segments.map((segment, segmentIndex) => <rect key={segment.code} x={segmentIndex * width} y={y} width={width} height="52" fill={segment.hex} stroke="#16222a" strokeWidth="1.2" />)}</g>; })}</g>}<text x="70" y="785" fill="#244a54" fontFamily="Georgia, serif" fontSize="28">本次编码记录</text>{bands.map((band, index) => { const column = index % 2; const recordRow = exportRows[Math.floor(index / 2)] ?? { y: 835, height: 190 }; const x = column === 0 ? 70 : 565; return <g key={band.layer} transform={`translate(${x} ${recordRow.y})`}><path d={`M 0 0 H 445 V ${recordRow.height} H 0 Z`} fill="#ffffff" stroke="#aebfbd" strokeWidth="1" /><rect x="0" y="0" width="38" height="38" fill="#214b54" /><text x="19" y="25" textAnchor="middle" fill="#ffffff" fontFamily="Arial, sans-serif" fontSize="16" fontWeight="700">{band.layer}</text><text x="54" y="26" fill="#243c44" fontFamily="Arial, sans-serif" fontSize="19" fontWeight="700">{band.label}</text>{band.segments.map((segment, segmentIndex) => <g key={segment.code} transform={`translate(22 ${58 + segmentIndex * 28})`}><rect width="12" height="18" fill={segment.hex} stroke="#16222a" strokeWidth=".6" /><text x="22" y="14" fill="#354a51" fontFamily="Arial, sans-serif" fontSize="15">{segment.isFallback ? "未记录" : `${segment.code}  ${segment.label}`}{segment.marker ? `  ${segment.marker}` : ""}   {segment.hex}</text></g>)}</g>; })}</svg></div></div></div>}
      </section>
    </div>
  </main>;
}
