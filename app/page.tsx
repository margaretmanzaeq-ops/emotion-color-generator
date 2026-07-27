"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { arc } from "d3-shape";
import colorCodebook from "./color-codebook.json";
import {
  LAYOUT_VERSION,
  canonicalSlot,
  compareCanonicalCodes,
  layoutSignature,
  needSlot,
  polarPoint,
} from "./constellation-layout";

type ColorEntry = {
  code: string;
  label: string;
  hex: string;
  metaphor: string;
};

type Action = {
  code: string;
  status: "计划" | "尝试中" | "已完成" | "未执行" | "待调整";
};

type Preset = {
  name: string;
  state: string[];
  signals: string[];
  emotions: string[];
  appraisals: string[];
  needs: string[];
  actions: Action[];
};

type ViewMode = "layers" | "constellation";

const entries = colorCodebook.entries as ColorEntry[];
const entryByCode = new Map(entries.map((entry) => [entry.code, entry]));

const emotionFamilies = [
  ["3.01", "快乐 / 满足"],
  ["3.02", "连接 / 爱"],
  ["3.03", "骄傲 / 被认可"],
  ["3.04", "愤怒 / 边界"],
  ["3.05", "恐惧 / 焦虑"],
  ["3.06", "悲伤 / 失去"],
  ["3.07", "羞耻 / 内疚"],
  ["3.08", "厌恶 / 排斥"],
  ["3.09", "惊讶 / 意识到"],
];

const meaningFamilies = [
  ["4.01", "目标与掌控"],
  ["4.02", "安全、风险与应对"],
  ["4.03", "损失与分离"],
  ["4.04", "他人责任与边界"],
  ["4.05", "自我标准与社会评价"],
  ["4.06", "关系与归属"],
  ["4.07", "偏好与价值"],
];

const presets: Preset[] = [
  {
    name: "焦虑与准备",
    state: ["1.01.02", "1.02.01", "1.03.01"],
    signals: ["2.01.01", "2.02.01", "2.04.05"],
    emotions: ["3.05.02", "3.05.01"],
    appraisals: ["4.02.02", "4.05.04"],
    needs: ["5.03.00", "5.10.00"],
    actions: [
      { code: "6.03.01", status: "已完成" },
      { code: "6.01.01", status: "计划" },
    ],
  },
  {
    name: "边界被触碰",
    state: ["1.01.02", "1.02.01", "1.03.02"],
    signals: ["2.02.02", "2.04.02"],
    emotions: ["3.04.02", "3.04.06"],
    appraisals: ["4.04.03", "4.05.03"],
    needs: ["5.08.00", "5.05.00"],
    actions: [
      { code: "6.01.01", status: "已完成" },
      { code: "6.03.02", status: "计划" },
    ],
  },
  {
    name: "机会与未知",
    state: ["1.01.03", "1.02.01", "1.03.01"],
    signals: ["2.01.01"],
    emotions: ["3.01.02", "3.05.03"],
    appraisals: ["4.01.02", "4.02.02"],
    needs: ["5.03.00", "5.12.00"],
    actions: [
      { code: "6.02.03", status: "计划" },
      { code: "6.03.05", status: "已完成" },
    ],
  },
];

function familyOf(code: string) {
  return code.split(".").slice(0, 2).join(".");
}

function leafEntries(family: string) {
  return entries.filter(
    (entry) => familyOf(entry.code) === family && !entry.code.endsWith(".00") && !entry.code.endsWith(".99"),
  );
}

function selectedEntries(codes: string[]) {
  return codes
    .map((code) => entryByCode.get(code))
    .filter((entry): entry is ColorEntry => Boolean(entry));
}

function clamp(value: number) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function adjustHex(hex: string, amount: number) {
  const numeric = Number.parseInt(hex.slice(1), 16);
  const red = clamp((numeric >> 16) + amount);
  const green = clamp(((numeric >> 8) & 0xff) + amount);
  const blue = clamp((numeric & 0xff) + amount);
  return `#${[red, green, blue].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function optionClass(selected: boolean) {
  return selected ? "option optionSelected" : "option";
}

function ringPath(innerRadius: number, outerRadius: number, startAngle: number, endAngle: number) {
  return arc()({
    innerRadius,
    outerRadius,
    startAngle: (startAngle * Math.PI) / 180,
    endAngle: (endAngle * Math.PI) / 180,
  }) ?? "";
}

export default function Home() {
  const [context, setContext] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("constellation");
  const [stateCodes, setStateCodes] = useState(["1.01.02", "1.02.01", "1.03.02"]);
  const [signalCodes, setSignalCodes] = useState(["2.01.01", "2.02.01"]);
  const [emotionCodes, setEmotionCodes] = useState(["3.05.02", "3.05.01"]);
  const [appraisalCodes, setAppraisalCodes] = useState(["4.02.02", "4.05.04"]);
  const [needCodes, setNeedCodes] = useState(["5.03.00", "5.10.00"]);
  const [actions, setActions] = useState<Action[]>([
    { code: "6.03.01", status: "已完成" },
    { code: "6.01.01", status: "计划" },
  ]);
  const [notice, setNotice] = useState("已根据当前编号生成色层");

  const stateByFamily = useMemo(
    () => new Map(stateCodes.map((code) => [familyOf(code), code])),
    [stateCodes],
  );
  const stateEntries = selectedEntries(stateCodes);
  const emotions = selectedEntries(emotionCodes);
  const appraisals = selectedEntries(appraisalCodes);
  const needs = selectedEntries(needCodes);
  const signals = selectedEntries(signalCodes);
  const actionEntries = actions
    .map((action) => ({ ...action, entry: entryByCode.get(action.code) }))
    .filter((action): action is Action & { entry: ColorEntry } => Boolean(action.entry));
  const orderedStates = [...stateEntries].sort((left, right) => compareCanonicalCodes(left.code, right.code));
  const orderedSignals = [...signals].sort((left, right) => compareCanonicalCodes(left.code, right.code));
  const orderedEmotions = [...emotions].sort((left, right) => compareCanonicalCodes(left.code, right.code));
  const orderedAppraisals = [...appraisals].sort((left, right) => compareCanonicalCodes(left.code, right.code));
  const orderedActions = [...actionEntries].sort((left, right) => compareCanonicalCodes(left.code, right.code));
  const constellationEntries = [
    ...orderedStates,
    ...orderedSignals,
    ...orderedEmotions,
    ...orderedAppraisals,
    ...needs,
    ...orderedActions.map((item) => item.entry),
  ];
  const primaryEmotionCode = emotionCodes[0];
  const constellationSignature = `${layoutSignature([
    ...stateCodes,
    ...signalCodes,
    ...emotionCodes,
    ...appraisalCodes,
    ...needCodes,
    ...actions.map((action) => action.code),
  ])};primary:${primaryEmotionCode ?? "none"};needs:${needCodes.join(">")}`;

  const energyCode = stateByFamily.get("1.02");
  const clarityCode = stateByFamily.get("1.03");
  const energyClass = energyCode === "1.02.01" ? "energyHigh" : energyCode === "1.02.03" ? "energyLow" : "energySteady";
  const clarityClass = clarityCode === "1.03.01" ? "clarityClear" : clarityCode === "1.03.03" ? "clarityClouded" : "claritySoft";
  const atmosphere = stateEntries.find((entry) => familyOf(entry.code) === "1.01")?.hex ?? "#C7CDD3";

  function setState(code: string) {
    const family = familyOf(code);
    setStateCodes((current) => [...current.filter((item) => familyOf(item) !== family), code]);
  }

  function toggleCode(
    code: string,
    setter: Dispatch<SetStateAction<string[]>>,
    maximum?: number,
  ) {
    setter((current) => {
      if (current.includes(code)) return current.filter((item) => item !== code);
      if (maximum && current.length >= maximum) return [...current.slice(1), code];
      return [...current, code];
    });
  }

  function toggleEmotion(code: string) {
    setEmotionCodes((current) => {
      if (current.includes(code)) return current.filter((item) => item !== code);
      return current.length >= 3 ? [...current.slice(1), code] : [...current, code];
    });
  }

  function setPrimaryEmotion(code: string) {
    setEmotionCodes((current) => [code, ...current.filter((item) => item !== code)]);
  }

  function toggleAction(code: string) {
    setActions((current) => {
      if (current.some((action) => action.code === code)) return current.filter((action) => action.code !== code);
      return [...current, { code, status: "计划" }];
    });
  }

  function setActionStatus(code: string, status: Action["status"]) {
    setActions((current) => current.map((action) => (action.code === code ? { ...action, status } : action)));
  }

  function moveNeed(code: string, direction: -1 | 1) {
    setNeedCodes((current) => {
      const index = current.indexOf(code);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const updated = [...current];
      [updated[index], updated[target]] = [updated[target], updated[index]];
      return updated;
    });
  }

  function applyPreset(preset: Preset) {
    setStateCodes(preset.state);
    setSignalCodes(preset.signals);
    setEmotionCodes(preset.emotions);
    setAppraisalCodes(preset.appraisals);
    setNeedCodes(preset.needs);
    setActions(preset.actions);
    setNotice(`已载入「${preset.name}」`);
  }

  function reset() {
    setContext("");
    setStateCodes([]);
    setSignalCodes([]);
    setEmotionCodes([]);
    setAppraisalCodes([]);
    setNeedCodes([]);
    setActions([]);
    setNotice("已清空，等待新的编号组合");
  }

  function generate() {
    setNotice(
      viewMode === "constellation"
        ? `已生成 ${emotions.length || 0} 个情绪节点的构型图。`
        : `已生成 ${emotions.length || 0} 条情绪色带、${needs.length || 0} 条需要色带。`,
    );
  }

  const exportData = {
    contextText: context || undefined,
    stateCodes,
    signalCodes,
    emotions: emotionCodes.map((code, index) => ({ code, role: index === 0 ? "primary" : index === 1 ? "secondary" : "background" })),
    appraisalCodes,
    needs: needCodes.map((code, index) => ({ code, priority: index + 1 })),
    actions,
    visualization: {
      view: viewMode,
      layoutVersion: LAYOUT_VERSION,
      layoutSignature: constellationSignature,
      spatialGrammar: "body-emotion-meaning-need-action",
    },
  };

  async function copyData() {
    await navigator.clipboard.writeText(JSON.stringify(exportData, null, 2));
    setNotice("结构化数据已复制");
  }

  return (
    <main className="appShell">
      <header className="topBar">
        <div>
          <p className="eyebrow">Emotion Layers / v0.1</p>
          <h1>情绪图层 色彩生成器</h1>
        </div>
        <div className="topActions">
          <button className="quietButton" type="button" onClick={reset}>清空</button>
          <button className="primaryButton" type="button" onClick={generate}>生成色层</button>
        </div>
      </header>

      <section className="introRow" aria-label="生成器说明">
        <p>手动选择编号，验证颜色规则如何把一次觉察组织为可读的色层。这里不识别或判断情绪。</p>
        <span className="notice" role="status">{notice}</span>
      </section>

      <div className="workspace">
        <aside className="controlPanel" aria-label="编号选择器">
          <section className="controlSection">
            <div className="sectionHeading">
              <div>
                <span className="sectionCode">00</span>
                <h2>快速验证</h2>
              </div>
              <p>载入不同的编号组合，比较生成结果。</p>
            </div>
            <div className="presetRow">
              {presets.map((preset) => (
                <button className="presetButton" type="button" key={preset.name} onClick={() => applyPreset(preset)}>
                  {preset.name}
                </button>
              ))}
            </div>
          </section>

          <section className="controlSection">
            <div className="sectionHeading compact">
              <div><span className="sectionCode">01</span><h2>具体事件</h2></div>
              <p>可选的自由文本，不参与颜色编码。</p>
            </div>
            <textarea
              value={context}
              onChange={(event) => setContext(event.target.value)}
              placeholder="例如：明天要公开演讲"
              aria-label="具体事件自由文本"
            />
          </section>

          <section className="controlSection">
            <div className="sectionHeading compact">
              <div><span className="sectionCode">1</span><h2>整体状态</h2></div>
              <p>每一组通常选一个。它们调制色层的底色、亮度和清晰度。</p>
            </div>
            {["1.01", "1.02", "1.03"].map((family) => (
              <div className="optionGroup" key={family}>
                <p className="groupLabel">{family === "1.01" ? "感受基调" : family === "1.02" ? "唤醒与能量" : "清晰程度"}</p>
                <div className="optionGrid">
                  {leafEntries(family).map((entry) => (
                    <button
                      className={optionClass(stateByFamily.get(family) === entry.code)}
                      type="button"
                      key={entry.code}
                      onClick={() => setState(entry.code)}
                      aria-pressed={stateByFamily.get(family) === entry.code}
                    >
                      <i style={{ backgroundColor: entry.hex }} />
                      <span>{entry.label}</span>
                      <code>{entry.code}</code>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>

          <details className="controlSection" open>
            <summary><span className="sectionCode">2</span>身体与行为信号 <small>可多选</small></summary>
            <div className="detailsBody">
              {["2.01", "2.02", "2.03", "2.04"].map((family) => (
                <div className="optionGroup" key={family}>
                  <p className="groupLabel">{family === "2.01" ? "自主神经与呼吸" : family === "2.02" ? "肌肉与胃部" : family === "2.03" ? "精力与恢复" : "行动冲动"}</p>
                  <div className="optionGrid">
                    {leafEntries(family).map((entry) => (
                      <button className={optionClass(signalCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleCode(entry.code, setSignalCodes)} aria-pressed={signalCodes.includes(entry.code)}>
                        <i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>

          <details className="controlSection" open>
            <summary><span className="sectionCode">3</span>情绪概念 <small>最多 3 条</small></summary>
            <div className="detailsBody">
              {emotionFamilies.map(([family, name]) => (
                <div className="optionGroup" key={family}>
                  <p className="groupLabel">{name}</p>
                  <div className="optionGrid">
                    {leafEntries(family).map((entry) => (
                      <button className={optionClass(emotionCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleEmotion(entry.code)} aria-pressed={emotionCodes.includes(entry.code)}>
                        <i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>

          <details className="controlSection">
            <summary><span className="sectionCode">4</span>情境意义 <small>最多 3 条</small></summary>
            <div className="detailsBody">
              {meaningFamilies.map(([family, name]) => (
                <div className="optionGroup" key={family}>
                  <p className="groupLabel">{name}</p>
                  <div className="optionGrid">
                    {leafEntries(family).map((entry) => (
                      <button className={optionClass(appraisalCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleCode(entry.code, setAppraisalCodes, 3)} aria-pressed={appraisalCodes.includes(entry.code)}>
                        <i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>

          <details className="controlSection" open>
            <summary><span className="sectionCode">5</span>此刻需要 <small>最多 3 条</small></summary>
            <div className="detailsBody">
              <div className="optionGrid">
                {entries.filter((entry) => entry.code.startsWith("5.") && entry.code.endsWith(".00") && !entry.code.startsWith("5.99")).map((entry) => (
                  <button className={optionClass(needCodes.includes(entry.code))} type="button" key={entry.code} onClick={() => toggleCode(entry.code, setNeedCodes, 3)} aria-pressed={needCodes.includes(entry.code)}>
                    <i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code>
                  </button>
                ))}
              </div>
            </div>
          </details>

          <details className="controlSection">
            <summary><span className="sectionCode">6</span>回应行动 <small>可多选</small></summary>
            <div className="detailsBody">
              {["6.01", "6.02", "6.03"].map((family) => (
                <div className="optionGroup" key={family}>
                  <p className="groupLabel">{family === "6.01" ? "暂停与身体照顾" : family === "6.02" ? "表达与连接" : "问题处理与修复"}</p>
                  <div className="optionGrid">
                    {leafEntries(family).map((entry) => (
                      <button className={optionClass(actions.some((action) => action.code === entry.code))} type="button" key={entry.code} onClick={() => toggleAction(entry.code)} aria-pressed={actions.some((action) => action.code === entry.code)}>
                        <i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.code}</code>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>
        </aside>

        <section className="resultPanel" aria-label="色层生成结果">
          <div className="resultHeader">
            <div>
              <p className="eyebrow">Composition Preview</p>
              <h2>本次色层</h2>
            </div>
            <span className="recordLabel">手动组合 / 不作诊断</span>
          </div>

          <div className="viewSwitch" role="group" aria-label="呈现模式">
            <button
              className={viewMode === "layers" ? "viewSwitchActive" : ""}
              type="button"
              onClick={() => setViewMode("layers")}
              aria-pressed={viewMode === "layers"}
            >
              色层
            </button>
            <button
              className={viewMode === "constellation" ? "viewSwitchActive" : ""}
              type="button"
              onClick={() => setViewMode("constellation")}
              aria-pressed={viewMode === "constellation"}
            >
              情绪构型
            </button>
          </div>

          <div className={`layerCard ${energyClass} ${clarityClass} ${viewMode === "layers" ? "viewActive" : "viewHidden"}`} style={{ backgroundColor: adjustHex(atmosphere, 53) }}>
            <div className="layerCardHeader">
              <div><span className="smallLabel">整体状态</span><strong>{stateEntries.map((entry) => entry.label).join(" · ") || "尚未选择"}</strong></div>
              <div className="atmosphereSwatches">
                {stateEntries.map((entry) => <span key={entry.code} title={`${entry.code} ${entry.label}`} style={{ backgroundColor: entry.hex }} />)}
              </div>
            </div>

            <div className="signalRow" aria-label="身体与行为信号">
              {signals.length ? signals.map((entry) => (
                <span className="signalTag" key={entry.code}><i style={{ backgroundColor: entry.hex }} />{entry.label}</span>
              )) : <span className="emptyText">可加入身体或行为信号</span>}
            </div>

            <div className="emotionLayers">
              {emotions.length ? emotions.map((entry, index) => (
                <button className="emotionBand" type="button" key={entry.code} onClick={() => setPrimaryEmotion(entry.code)} style={{ backgroundColor: entry.hex }}>
                  <span className="emotionRole">{index === 0 ? "主情绪" : index === 1 ? "伴随情绪" : "背景情绪"}</span>
                  <strong>{entry.label}</strong>
                  <code>{entry.code}</code>
                  {index > 0 && <span className="makePrimary">设为主情绪</span>}
                </button>
              )) : <div className="emptyBand">选择 1–3 条情绪代码后，这里会形成主色层。</div>}
            </div>

            <div className="meaningLines">
              <span className="layerTitle">情境意义</span>
              {appraisals.length ? appraisals.map((entry) => (
                <span className="meaningLine" key={entry.code}><i style={{ backgroundColor: entry.hex }} />{entry.label}<code>{entry.code}</code></span>
              )) : <span className="emptyText">未加入解释层</span>}
            </div>

            <div className="needLayers">
              <span className="layerTitle">此刻需要</span>
              {needs.length ? needs.map((entry, index) => (
                <div className="needBand" key={entry.code} style={{ borderColor: entry.hex }}>
                  <span className="priority">P{index + 1}</span>
                  <span className="needSwatch" style={{ backgroundColor: entry.hex }} />
                  <strong>{entry.label}</strong><code>{entry.code}</code>
                  <div className="priorityControls">
                    <button type="button" onClick={() => moveNeed(entry.code, -1)} disabled={index === 0}>上移</button>
                    <button type="button" onClick={() => moveNeed(entry.code, 1)} disabled={index === needs.length - 1}>下移</button>
                  </div>
                </div>
              )) : <span className="emptyText">未加入需要层</span>}
            </div>

            <div className="actionLayer">
              <span className="layerTitle">回应行动</span>
              {actionEntries.length ? actionEntries.map(({ entry, status }) => (
                <div className="actionItem" key={entry.code} style={{ borderLeftColor: entry.hex }}>
                  <span>{entry.label}</span><code>{entry.code}</code>
                  <select aria-label={`${entry.label} 的执行状态`} value={status} onChange={(event) => setActionStatus(entry.code, event.target.value as Action["status"])}>
                    {(["计划", "尝试中", "已完成", "未执行", "待调整"] as const).map((option) => <option key={option}>{option}</option>)}
                  </select>
                </div>
              )) : <span className="emptyText">行动不影响情绪的真假，只记录你愿意尝试什么。</span>}
            </div>
          </div>

          <section className={`constellationCard ${energyClass} ${clarityClass} ${viewMode === "constellation" ? "viewActive" : "viewHidden"}`} style={{ backgroundColor: adjustHex(atmosphere, 58) }} aria-label="情绪构型图">
            <div className="constellationHeader">
              <div>
                <span className="smallLabel">Spatial composition</span>
                <h3>情绪构型</h3>
              </div>
              <span>同次觉察 / 并列呈现</span>
            </div>
            <p className="radialCount">{`${constellationEntries.length} 个构型元素 / ${emotions.length} 个情绪节点`}</p>
            <div className="radialStage">
              <svg className="radialMap" viewBox="-260 -260 520 520" role="img" aria-label="按固定编号槽位排列的情绪同心圆图">
                <title>情绪同心圆构型</title>
                <circle className="radialBoundary" r="238" />
                <circle className="radialAtmosphere" r="218" />
                <circle className="radialGuide" r="190" />
                <circle className="radialGuide" r="151" />
                <circle className="radialGuide" r="94" />
                <circle className="radialGuide" r="48" />

                <g className="radialLayerLabels" aria-hidden="true">
                  <text x="0" y="-226">1 状态</text>
                  <text x="0" y="-194">2 信号</text>
                  <text x="0" y="-155">3 情绪</text>
                  <text x="0" y="-98">4 意义</text>
                  <text x="0" y="-54">5 需要</text>
                  <text x="0" y="-34">6 行动</text>
                </g>

                {constellationEntries.map((entry) => {
                  const layer = entry.code.split(".")[0];
                  const slot = layer === "5"
                    ? needSlot(needCodes.indexOf(entry.code) + 1)
                    : canonicalSlot(entry.code);
                  const point = polarPoint(slot.angle, slot.radius);
                  return <line className={`radialLink radialLink${layer}`} x1="0" y1="0" x2={point.x} y2={point.y} key={`link-${entry.code}`} />;
                })}

                <circle className="radialCore" r="29" />
                <text className="radialCoreLabel" y="4">此刻</text>

                {orderedStates.map((entry) => {
                  const slot = canonicalSlot(entry.code);
                  const point = polarPoint(slot.angle, slot.radius);
                  return (
                    <g className="radialState" key={entry.code}>
                      <path d={ringPath(198, 214, slot.angle - 6, slot.angle + 6)} fill={entry.hex} />
                      <circle cx={point.x} cy={point.y} r="8" fill={entry.hex} />
                      <text className="radialNodeCode" x={point.x} y={point.y + 3}>{entry.code.split(".")[2]}</text>
                      <title>{`${entry.code} ${entry.label}`}</title>
                    </g>
                  );
                })}

                {orderedSignals.map((entry) => {
                  const slot = canonicalSlot(entry.code);
                  const point = polarPoint(slot.angle, slot.radius);
                  return (
                    <g className="radialSignal" key={entry.code}>
                      <path d={ringPath(166, 186, slot.angle - 5, slot.angle + 5)} fill={entry.hex} />
                      <circle cx={point.x} cy={point.y} r="7" fill={entry.hex} />
                      <text className="radialNodeCode" x={point.x} y={point.y + 3}>{entry.code.split(".")[2]}</text>
                      <title>{`${entry.code} ${entry.label}`}</title>
                    </g>
                  );
                })}

                {orderedAppraisals.map((entry) => {
                  const slot = canonicalSlot(entry.code);
                  const point = polarPoint(slot.angle, slot.radius);
                  return (
                    <g className="radialAppraisal" key={entry.code}>
                      <path d={ringPath(67, 82, slot.angle - 5, slot.angle + 5)} fill={entry.hex} />
                      <circle cx={point.x} cy={point.y} r="6" fill={entry.hex} />
                      <text className="radialNodeCode" x={point.x} y={point.y + 3}>{entry.code.split(".")[2]}</text>
                      <title>{`${entry.code} ${entry.label}`}</title>
                    </g>
                  );
                })}

                {orderedEmotions.map((entry) => {
                  const slot = canonicalSlot(entry.code);
                  const isPrimary = entry.code === primaryEmotionCode;
                  const point = polarPoint(slot.angle, slot.radius);
                  const size = isPrimary ? 17 : 12;
                  return (
                    <g
                      className="radialEmotion"
                      role="button"
                      tabIndex={0}
                      key={entry.code}
                      aria-label={`设 ${entry.label} 为主情绪`}
                      onClick={() => setPrimaryEmotion(entry.code)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") setPrimaryEmotion(entry.code);
                      }}
                    >
                      <path className="radialEmotionBand" d={ringPath(95, isPrimary ? 154 : 146, slot.angle - 4.5, slot.angle + 4.5)} fill={entry.hex} />
                      <circle cx={point.x} cy={point.y} r={size} fill={entry.hex} />
                      <text className="radialNodeCode" x={point.x} y={point.y + 3}>{entry.code.split(".")[2]}</text>
                      <title>{`${entry.code} ${entry.label}${isPrimary ? "，主情绪" : "，共现情绪"}`}</title>
                    </g>
                  );
                })}

                {needs.map((entry, index) => {
                  const slot = needSlot(index + 1);
                  const point = polarPoint(slot.angle, slot.radius);
                  const size = index === 0 ? 29 : 24;
                  return (
                    <g className="radialNeed" transform={`translate(${point.x} ${point.y})`} key={entry.code}>
                      <polygon points={`${-size * .55},${-size} ${size * .55},${-size} ${size},0 ${size * .55},${size} ${-size * .55},${size} ${-size},0`} fill={entry.hex} />
                      <text y="4">P{index + 1}</text>
                      <title>{`P${index + 1} ${entry.code} ${entry.label}`}</title>
                    </g>
                  );
                })}

                {orderedActions.map(({ entry, status }) => {
                  const slot = canonicalSlot(entry.code);
                  const point = polarPoint(slot.angle, slot.radius);
                  return (
                    <g className="radialAction" transform={`translate(${point.x} ${point.y}) rotate(${slot.angle})`} key={entry.code}>
                      <path d="M0,-13 L9,7 L0,3 L-9,7 Z" fill={entry.hex} />
                      <title>{`${entry.code} ${entry.label}，${status}`}</title>
                    </g>
                  );
                })}

                {!orderedEmotions.length && <text className="radialEmpty" y="-6">选择情绪后显示固定扇区</text>}
              </svg>

              <div className="radialKey" aria-label="构型节点清单">
                {constellationEntries.map((entry) => (
                  <span className="radialKeyItem" key={entry.code}>
                    <i style={{ backgroundColor: entry.hex }} />
                    <code>{entry.code}</code>
                    <span>{entry.label}</span>
                  </span>
                ))}
              </div>
            </div>
            <p className="constellationNote">{`构型 ${LAYOUT_VERSION}：相同编号、主情绪与优先级会生成相同位置；色彩相近时，以固定扇区、间隙和编号区分。`}</p>
          </section>

          <div className="outputGrid">
            <section className="outputSection">
              <div className="outputHeading"><h3>色彩清单</h3><span>{[...stateEntries, ...signals, ...emotions, ...appraisals, ...needs, ...actionEntries.map((item) => item.entry)].length} 个色彩节点</span></div>
              <div className="swatchList">
                {[...stateEntries, ...signals, ...emotions, ...appraisals, ...needs, ...actionEntries.map((item) => item.entry)].map((entry) => (
                  <div className="swatchItem" key={entry.code}>
                    <i style={{ backgroundColor: entry.hex }} /><span>{entry.label}</span><code>{entry.hex}</code>
                  </div>
                ))}
              </div>
            </section>
            <section className="outputSection">
              <div className="outputHeading"><h3>结构化输出</h3><button className="quietButton" type="button" onClick={copyData}>复制 JSON</button></div>
              <pre>{JSON.stringify(exportData, null, 2)}</pre>
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
