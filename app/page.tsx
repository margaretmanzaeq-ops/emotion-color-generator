"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import colorCodebook from "./color-codebook.json";

type ColorEntry = { code: string; label: string; hex: string; metaphor: string };
type ActionStatus = "计划" | "尝试中" | "已完成" | "未执行" | "待调整";
type Action = { code: string; status: ActionStatus };
type Preset = { name: string; state: string[]; signals: string[]; emotions: string[]; appraisals: string[]; needs: string[]; actions: Action[] };
type ViewMode = "badge" | "wheel";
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
function compareCodes(left: string, right: string) {
  return left.split(".").map(Number).reduce((result, part, index) => result || part - Number(right.split(".")[index]), 0);
}
function leafEntries(family: string) { return entries.filter((entry) => familyOf(entry.code) === family && !entry.code.endsWith(".00") && !entry.code.endsWith(".99")); }
function selectedEntries(codes: string[]) { return codes.map((code) => entryByCode.get(code)).filter((entry): entry is ColorEntry => Boolean(entry)); }
function optionClass(selected: boolean) { return selected ? "option optionSelected" : "option"; }
function fallbackSegment(layer: LayerId): BandSegment { return { code: `display.unrecorded.${layer}`, label: "未记录", hex: "#D8DDE0", metaphor: "显示占位，不代表情绪判断", marker: "未记录", isFallback: true }; }
function readableText(hex: string) {
  const rgb = Number.parseInt(hex.slice(1), 16);
  const luminance = ((rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114) / 255;
  return luminance > 0.64 ? "#172028" : "#FFFFFF";
}
function pointAt(cx: number, cy: number, radius: number, angle: number) {
  const radians = ((angle - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}
function donutPath(inner: number, outer: number, start: number, end: number) {
  const center = 200;
  const sweep = end - start;
  if (sweep >= 359.999) return `M ${center} ${center - outer} A ${outer} ${outer} 0 1 1 ${center} ${center + outer} A ${outer} ${outer} 0 1 1 ${center} ${center - outer} L ${center} ${center - inner} A ${inner} ${inner} 0 1 0 ${center} ${center + inner} A ${inner} ${inner} 0 1 0 ${center} ${center - inner} Z`;
  const outerStart = pointAt(center, center, outer, start);
  const outerEnd = pointAt(center, center, outer, end);
  const innerEnd = pointAt(center, center, inner, end);
  const innerStart = pointAt(center, center, inner, start);
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${outerStart.x} ${outerStart.y} A ${outer} ${outer} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y} L ${innerEnd.x} ${innerEnd.y} A ${inner} ${inner} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y} Z`;
}

export default function Home() {
  const [context, setContext] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("badge");
  const [stateCodes, setStateCodes] = useState(["1.01.02", "1.02.01", "1.03.02"]);
  const [signalCodes, setSignalCodes] = useState(["2.01.01", "2.02.01"]);
  const [emotionCodes, setEmotionCodes] = useState(["3.05.02", "3.05.01"]);
  const [appraisalCodes, setAppraisalCodes] = useState(["4.02.02", "4.05.04"]);
  const [needCodes, setNeedCodes] = useState(["5.03.00", "5.10.00"]);
  const [actions, setActions] = useState<Action[]>([{ code: "6.03.01", status: "已完成" }, { code: "6.01.01", status: "计划" }]);
  const [notice, setNotice] = useState("已按编号生成六层满填色带");

  const stateByFamily = useMemo(() => new Map(stateCodes.map((code) => [familyOf(code), code])), [stateCodes]);
  const primaryEmotionCode = emotionCodes[0];
  const actionStatusByCode = useMemo(() => new Map(actions.map((action) => [action.code, action.status])), [actions]);
  const bands = useMemo<LayerBand[]>(() => {
    const build = (layer: LayerId, items: BandSegment[]) => ({ layer, label: layerLabels[layer], segments: items.length ? [...items].sort((left, right) => compareCodes(left.code, right.code)) : [fallbackSegment(layer)] });
    return [
      build("1", selectedEntries(stateCodes)),
      build("2", selectedEntries(signalCodes)),
      build("3", selectedEntries(emotionCodes).map((entry) => ({ ...entry, marker: entry.code === primaryEmotionCode ? "主" : undefined }))),
      build("4", selectedEntries(appraisalCodes)),
      build("5", selectedEntries(needCodes).map((entry) => ({ ...entry, marker: `P${needCodes.indexOf(entry.code) + 1}` }))),
      build("6", selectedEntries(actions.map((action) => action.code)).map((entry) => ({ ...entry, marker: actionStatusByCode.get(entry.code) }))),
    ];
  }, [actionStatusByCode, actions, appraisalCodes, emotionCodes, needCodes, primaryEmotionCode, signalCodes, stateCodes]);
  const allSegments = bands.flatMap((band) => band.segments.map((segment) => ({ ...segment, layer: band.layer, layerLabel: band.label })));
  const layoutSignature = bands.map((band) => `${band.layer}:${band.segments.map((segment) => segment.code).join(",")}`).join(";");

  function setState(code: string) {
    const family = familyOf(code);
    setStateCodes((current) => [...current.filter((item) => familyOf(item) !== family), code]);
  }
  function toggleCode(code: string, setter: Dispatch<SetStateAction<string[]>>, maximum?: number) {
    setter((current) => current.includes(code) ? current.filter((item) => item !== code) : maximum && current.length >= maximum ? [...current.slice(1), code] : [...current, code]);
  }
  function toggleEmotion(code: string) { toggleCode(code, setEmotionCodes, 3); }
  function setPrimaryEmotion(code: string) { setEmotionCodes((current) => [code, ...current.filter((item) => item !== code)]); setNotice("已标记主情绪；色块顺序仍按编号保持不变"); }
  function toggleAction(code: string) { setActions((current) => current.some((action) => action.code === code) ? current.filter((action) => action.code !== code) : [...current, { code, status: "计划" }]); }
  function setActionStatus(code: string, status: ActionStatus) { setActions((current) => current.map((action) => action.code === code ? { ...action, status } : action)); }
  function moveNeed(code: string, direction: -1 | 1) {
    setNeedCodes((current) => { const index = current.indexOf(code); const target = index + direction; if (index < 0 || target < 0 || target >= current.length) return current; const next = [...current]; [next[index], next[target]] = [next[target], next[index]]; return next; });
  }
  function applyPreset(preset: Preset) { setStateCodes(preset.state); setSignalCodes(preset.signals); setEmotionCodes(preset.emotions); setAppraisalCodes(preset.appraisals); setNeedCodes(preset.needs); setActions(preset.actions); setNotice(`已载入「${preset.name}」`); }
  function reset() { setContext(""); setStateCodes([]); setSignalCodes([]); setEmotionCodes([]); setAppraisalCodes([]); setNeedCodes([]); setActions([]); setNotice("已清空；每层以明确的“未记录”色块显示"); }
  function generate() { setNotice(viewMode === "badge" ? "已生成六行满填略章。" : "已生成六环满填色环。"); }
  const exportData = { contextText: context || undefined, stateCodes, signalCodes, emotions: emotionCodes.map((code, index) => ({ code, role: index === 0 ? "primary" : "additional" })), appraisalCodes, needs: needCodes.map((code, index) => ({ code, priority: index + 1 })), actions, visualization: { view: viewMode, layoutVersion: "filled-bands-v1", segmentOrder: "canonical-code", allocation: "equal-share", layoutSignature } };
  async function copyData() { await navigator.clipboard.writeText(JSON.stringify(exportData, null, 2)); setNotice("结构化数据已复制"); }

  return <main className="appShell">
    <header className="topBar"><div><p className="eyebrow">Emotion Layers / v0.2</p><h1>情绪图层 色彩生成器</h1></div><div className="topActions"><button className="quietButton" type="button" onClick={reset}>清空</button><button className="primaryButton" type="button" onClick={generate}>生成图层</button></div></header>
    <section className="introRow" aria-label="生成器说明"><p>手动选择编号，把一次觉察整理为六个并列维度。颜色辅助区分，不识别、不判断情绪。</p><span className="notice" role="status">{notice}</span></section>
    <div className="workspace">
      <aside className="controlPanel" aria-label="编号选择器">
        <section className="controlSection"><div className="sectionHeading"><div><span className="sectionCode">00</span><h2>快速验证</h2></div><p>载入不同组合，比较同一规则下的图形。</p></div><div className="presetRow">{presets.map((preset) => <button className="presetButton" type="button" key={preset.name} onClick={() => applyPreset(preset)}>{preset.name}</button>)}</div></section>
        <section className="controlSection"><div className="sectionHeading compact"><div><span className="sectionCode">01</span><h2>具体事件</h2></div><p>自由文本不参与颜色编码。</p></div><textarea value={context} onChange={(event) => setContext(event.target.value)} placeholder="例如：明天要公开演讲" aria-label="具体事件自由文本" /></section>
        <section className="controlSection"><div className="sectionHeading compact"><div><span className="sectionCode">1</span><h2>整体状态</h2></div><p>每一组通常选一个，成为状态层的三个色块。</p></div>{["1.01", "1.02", "1.03"].map((family) => <div className="optionGroup" key={family}><p className="groupLabel">{family === "1.01" ? "感受基调" : family === "1.02" ? "唤醒与能量" : "清晰程度"}</p><div className="optionGrid">{leafEntries(family).map((entry) => <button className={optionClass(stateByFamily.get(family) === entry.code)} type="button" key={entry.code} onClick={() => setState(entry.code)} aria-pressed={stateByFamily.get(family) === entry.code}><i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code></button>)}</div></div>)}</section>
        <details className="controlSection" open><summary><span className="sectionCode">2</span>身体与行为信号 <small>可多选</small></summary><div className="detailsBody">{["2.01", "2.02", "2.03", "2.04"].map((family) => <div className="optionGroup" key={family}><p className="groupLabel">{family === "2.01" ? "自主神经与呼吸" : family === "2.02" ? "肌肉与胃部" : family === "2.03" ? "精力与恢复" : "行动冲动"}</p><div className="optionGrid">{leafEntries(family).map((entry) => <button className={optionClass(signalCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleCode(entry.code, setSignalCodes)} aria-pressed={signalCodes.includes(entry.code)}><i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code></button>)}</div></div>)}</div></details>
        <details className="controlSection" open><summary><span className="sectionCode">3</span>情绪概念 <small>最多 3 条</small></summary><div className="detailsBody">{emotionFamilies.map(([family, name]) => <div className="optionGroup" key={family}><p className="groupLabel">{name}</p><div className="optionGrid">{leafEntries(family).map((entry) => <button className={optionClass(emotionCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleEmotion(entry.code)} aria-pressed={emotionCodes.includes(entry.code)}><i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code></button>)}</div></div>)}</div></details>
        <details className="controlSection"><summary><span className="sectionCode">4</span>情境意义 <small>最多 3 条</small></summary><div className="detailsBody">{meaningFamilies.map(([family, name]) => <div className="optionGroup" key={family}><p className="groupLabel">{name}</p><div className="optionGrid">{leafEntries(family).map((entry) => <button className={optionClass(appraisalCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleCode(entry.code, setAppraisalCodes, 3)} aria-pressed={appraisalCodes.includes(entry.code)}><i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code></button>)}</div></div>)}</div></details>
        <details className="controlSection" open><summary><span className="sectionCode">5</span>此刻需要 <small>最多 3 条</small></summary><div className="detailsBody"><div className="optionGrid">{entries.filter((entry) => entry.code.startsWith("5.") && entry.code.endsWith(".00") && !entry.code.startsWith("5.99")).map((entry) => <button className={optionClass(needCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleCode(entry.code, setNeedCodes, 3)} aria-pressed={needCodes.includes(entry.code)}><i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code></button>)}</div></div></details>
        <details className="controlSection"><summary><span className="sectionCode">6</span>回应行动 <small>可多选</small></summary><div className="detailsBody">{["6.01", "6.02", "6.03"].map((family) => <div className="optionGroup" key={family}><p className="groupLabel">{family === "6.01" ? "暂停与身体照顾" : family === "6.02" ? "表达与连接" : "问题处理与修复"}</p><div className="optionGrid">{leafEntries(family).map((entry) => <button className={optionClass(actions.some((action) => action.code === entry.code))} type="button" key={entry.code} onClick={() => toggleAction(entry.code)} aria-pressed={actions.some((action) => action.code === entry.code)}><i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code></button>)}</div></div>)}</div></details>
      </aside>
      <section className="resultPanel" aria-label="色层生成结果">
        <div className="resultHeader"><div><p className="eyebrow">Filled Bands / v1</p><h2>本次情绪图层</h2></div><span className="recordLabel">手动组合 / 不作诊断</span></div>
        <div className="viewSwitch" role="group" aria-label="呈现模式"><button className={viewMode === "badge" ? "viewSwitchActive" : ""} type="button" onClick={() => setViewMode("badge")} aria-pressed={viewMode === "badge"}>略章</button><button className={viewMode === "wheel" ? "viewSwitchActive" : ""} type="button" onClick={() => setViewMode("wheel")} aria-pressed={viewMode === "wheel"}>色环</button></div>
        {viewMode === "badge" ? <section className="filledCard badgeCard" aria-label="六行略章"><div className="compositionHeading"><div><span className="smallLabel">Six filled rows</span><h3>六行略章</h3></div><p>每行只由本层已选颜色填满</p></div><div className="badgeRows">{bands.map((band) => <div className="badgeRow" key={band.layer}><div className="layerIndex"><span>{band.layer}</span><strong>{band.label}</strong></div><div className="filledBand" aria-label={`${band.label}：${band.segments.map((segment) => segment.label).join("、")}`}>{band.segments.map((segment) => <button key={segment.code} className={`bandSegment ${segment.marker === "主" ? "segmentPrimary" : ""}`} type="button" style={{ backgroundColor: segment.hex, color: readableText(segment.hex) }} title={`${segment.code} ${segment.label}${segment.marker ? ` / ${segment.marker}` : ""}`} onClick={() => band.layer === "3" && !segment.isFallback ? setPrimaryEmotion(segment.code) : undefined} aria-label={band.layer === "3" && !segment.isFallback ? `设 ${segment.label} 为主情绪` : `${segment.code} ${segment.label}`}><code>{segment.isFallback ? "未记录" : segment.code}</code>{segment.marker && <span className="segmentMarker">{segment.marker}</span>}</button>)}</div></div>)}</div></section> : <section className="filledCard wheelCard" aria-label="六环色环"><div className="compositionHeading"><div><span className="smallLabel">Six filled rings</span><h3>六环色环</h3></div><p>从十二点开始，顺时针按编号排列</p></div><div className="wheelLayout"><svg className="colorWheel" viewBox="0 0 400 400" role="img" aria-label="由六个满填同心色环组成的情绪图层"><title>六环满填色环</title>{bands.map((band, index) => { const outer = 174 - index * 25; const inner = outer - 20; const share = 360 / band.segments.length; return <g key={band.layer}>{band.segments.map((segment, segmentIndex) => { const start = segmentIndex * share; const end = start + share; const mid = start + share / 2; const markerPoint = pointAt(200, 200, (outer + inner) / 2, mid); return <g key={segment.code} className={band.layer === "3" && !segment.isFallback ? "wheelInteractive" : ""} role={band.layer === "3" && !segment.isFallback ? "button" : undefined} tabIndex={band.layer === "3" && !segment.isFallback ? 0 : undefined} onClick={() => band.layer === "3" && !segment.isFallback ? setPrimaryEmotion(segment.code) : undefined} onKeyDown={(event) => { if (band.layer === "3" && !segment.isFallback && (event.key === "Enter" || event.key === " ")) setPrimaryEmotion(segment.code); }}><path d={donutPath(inner, outer, start, end)} fill={segment.hex} /><title>{`${segment.code} ${segment.label}${segment.marker ? ` / ${segment.marker}` : ""}`}</title>{segment.marker && <text className="wheelMarker" x={markerPoint.x} y={markerPoint.y + 3}>{segment.marker}</text>}</g>; })}<text className="ringNumber" x="200" y={200 - outer + 13}>{band.layer}</text></g>; })}<circle className="wheelCenter" cx="200" cy="200" r="32" /><text className="wheelCenterText" x="200" y="196">此刻</text><text className="wheelCenterText small" x="200" y="212">六个维度</text></svg><div className="ringKey">{bands.map((band) => <div className="ringKeyRow" key={band.layer}><b>{band.layer}</b><span>{band.label}</span></div>)}</div></div></section>}
        <section className="recordKey" aria-label="色块图例与元数据"><div className="outputHeading"><h3>本次色块</h3><span>同编号集合始终得到同一顺序</span></div><div className="segmentList">{bands.map((band) => <div className="segmentListRow" key={band.layer}><b>{band.layer}</b><span className="segmentLayerLabel">{band.label}</span>{band.segments.map((segment) => <span className="segmentKey" key={segment.code}><i style={{ backgroundColor: segment.hex }} /><code>{segment.isFallback ? "未记录" : segment.code}</code><span>{segment.label}</span>{segment.marker && <em>{segment.marker}</em>}</span>)}</div>)}</div></section>
        <div className="metadataGrid"><section className="outputSection"><div className="outputHeading"><h3>标记设置</h3><span>不改变色块顺序或面积</span></div><div className="metadataControls"><div><strong>主情绪</strong>{emotionCodes.length ? emotionCodes.map((code) => <button className="markerControl" type="button" key={code} onClick={() => setPrimaryEmotion(code)}>{code === primaryEmotionCode ? "主" : "设主"} {entryByCode.get(code)?.label}</button>) : <span className="emptyText">尚未选择</span>}</div><div><strong>需要优先级</strong>{needCodes.length ? needCodes.map((code, index) => <span className="priorityControl" key={code}><em>P{index + 1}</em>{entryByCode.get(code)?.label}<button type="button" onClick={() => moveNeed(code, -1)} disabled={index === 0} aria-label={`上移 ${entryByCode.get(code)?.label}`}>↑</button><button type="button" onClick={() => moveNeed(code, 1)} disabled={index === needCodes.length - 1} aria-label={`下移 ${entryByCode.get(code)?.label}`}>↓</button></span>) : <span className="emptyText">尚未选择</span>}</div><div><strong>行动状态</strong>{actions.length ? actions.map((action) => <label className="actionControl" key={action.code}>{entryByCode.get(action.code)?.label}<select aria-label={`${entryByCode.get(action.code)?.label} 的执行状态`} value={action.status} onChange={(event) => setActionStatus(action.code, event.target.value as ActionStatus)}>{(["计划", "尝试中", "已完成", "未执行", "待调整"] as const).map((status) => <option key={status}>{status}</option>)}</select></label>) : <span className="emptyText">尚未选择</span>}</div></div></section><section className="outputSection"><div className="outputHeading"><h3>结构化输出</h3><button className="quietButton" type="button" onClick={copyData}>复制 JSON</button></div><pre>{JSON.stringify(exportData, null, 2)}</pre></section></div>
      </section>
    </div>
  </main>;
}
