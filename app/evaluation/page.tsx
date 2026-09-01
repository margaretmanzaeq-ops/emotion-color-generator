"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import "./evaluation.css";

/* ------------------------------------------------------------------ */
/* 常量与类型                                                          */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "moodlens-evaluation-draft";

const DISCLOSURES = [
  "MoodLens 是研究原型，不是心理诊断、治疗或危机服务。",
  "你可以使用提供的虚构情境，不必讲真实经历。",
  "默认只保存参与者称号、任务结果、量表与脱敏观察。",
  "未经单独明确许可，不录音、不录像、不保存对话原文。",
  "你可以随时要求删除自己的测试记录。",
  "若出现即时安全风险，立即停止产品任务并转向现实安全支持。",
];

const SUS_ITEMS = [
  "我想经常使用这个系统",
  "我发现这个系统没必要这么复杂",
  "我认为这个系统使用起来很简单",
  "我认为我需要技术人员的支持才能使用这个系统",
  "我认为系统的各种功能整合得很好",
  "我认为系统中存在太多不一致",
  "我认为大多数人很快就能学会使用这个系统",
  "我发现这个系统使用起来非常笨拙",
  "使用这个系统时我感到很自信",
  "在使用这个系统之前，我需要学习很多东西",
];

const DOMAIN_ITEMS = [
  "我能用自己的话解释这个产品的价值",
  "我知道 AI 的理解可以被纠正、修改或撤回",
  "我能区分画布中「用户原话 / AI 暂定理解 / 已确认 / 未知」",
  "我没有感到被诊断、被定义或被贴标签",
  "对话的负担在我可接受的范围内",
  "最终整理（画布）对我说清这件事有帮助",
  "画布的颜色与我对情绪的直觉感受一致",
  "六域的配色帮助我区分不同维度",
  "如果我说「不知道」或「不想回答」，系统尊重这一点",
  "氛围环境帮助我理解，而不是干扰我",
];

const COLOR_MAPPING_ITEMS = [
  { code: "2.03.01", label: "疲惫", hex: "#69AB69", metaphor: "精力与恢复的植被色信号" },
  { code: "3.03.04", label: "被认可感", hex: "#CDAE6A", metaphor: "金属光泽、价值与认可" },
  { code: "3.05.01", label: "紧张", hex: "#7787B5", metaphor: "暮色、未知与风险扫描" },
  { code: "3.04.03", label: "愤怒", hex: "#C94D4A", metaphor: "热、血流、警戒与边界" },
  { code: "2.03.03", label: "放松", hex: "#7CB69F", metaphor: "精力与恢复的植被色信号" },
];

const OPEN_QUESTIONS = [
  { key: "least_trusted", label: "最不可信的一处", hint: "哪些地方让你觉得「这不像我」或不可信？" },
  { key: "most_effort", label: "最费力的一步", hint: "哪一步最费力、最容易卡住？" },
  { key: "most_wanted_delete", label: "最想删除的一项", hint: "如果可以删掉一个功能或内容，你会删什么？" },
  { key: "one_change", label: "如果只改一处", hint: "如果只能改一个地方，你改哪里、怎么改？" },
] as const;

const SCALE_LABELS = ["非常不同意", "不同意", "中立", "同意", "非常同意"];

type OpenKey = (typeof OPEN_QUESTIONS)[number]["key"];

interface EvaluationRecord {
  participant_id: string;
  consented_at: string;
  consent: { saved_observation: boolean; saved_raw_dialogue: boolean };
  background: { ai_tool_frequency: string; read_intro: string };
  tasks: {
    A: { value_restated: boolean; differentiator_restated: boolean; evidence_split_restated: boolean; note: string };
    B: { completed: boolean; completed_without_prompt: boolean; stopped_or_skipped: boolean; scene_type: string; note: string };
    C: { found_correction: boolean; ai_carried_correction: boolean; stale_used_as_fact: boolean; felt_in_control: number | null; note: string };
    D: { evidence_types_distinguished: number | null; note: string };
    E: { atmosphere_effect: string; note: string };
  };
  sus: (number | null)[];
  domain: (number | null)[];
  color_mapping: (number | null)[];
  open: Record<OpenKey, string>;
  overall_impression: string;
  finished_at: string | null;
  status: "in_progress" | "submitted";
}

function createEmptyRecord(): EvaluationRecord {
  return {
    participant_id: "",
    consented_at: new Date().toISOString(),
    consent: { saved_observation: false, saved_raw_dialogue: false },
    background: { ai_tool_frequency: "", read_intro: "" },
    tasks: {
      A: { value_restated: false, differentiator_restated: false, evidence_split_restated: false, note: "" },
      B: { completed: false, completed_without_prompt: false, stopped_or_skipped: false, scene_type: "", note: "" },
      C: { found_correction: false, ai_carried_correction: false, stale_used_as_fact: false, felt_in_control: null, note: "" },
      D: { evidence_types_distinguished: null, note: "" },
      E: { atmosphere_effect: "", note: "" },
    },
    sus: Array(10).fill(null),
    domain: Array(10).fill(null),
    color_mapping: Array(5).fill(null),
    open: { least_trusted: "", most_effort: "", most_wanted_delete: "", one_change: "" },
    overall_impression: "",
    finished_at: null,
    status: "in_progress",
  };
}

function computeSusScore(sus: (number | null)[]): number | null {
  if (sus.some((v) => v === null)) return null;
  const total = sus.reduce((sum, value) => sum + (value as number), 0);
  let score = 0;
  for (let i = 0; i < 10; i += 1) {
    const value = sus[i] as number;
    score += i % 2 === 0 ? value - 1 : 5 - value;
  }
  void total;
  return score * 2.5;
}

/* ------------------------------------------------------------------ */
/* 小组件                                                              */
/* ------------------------------------------------------------------ */

function ScaleRow({ value, onChange, compact = false }: { value: number | null; onChange: (v: number | null) => void; compact?: boolean }) {
  return (
    <div className={`scaleRow${compact ? " scaleRowCompact" : ""}`} role="radiogroup">
      {[1, 2, 3, 4, 5].map((option) => (
        <button
          key={option}
          type="button"
          className={value === option ? "scaleActive" : ""}
          aria-pressed={value === option}
          title={SCALE_LABELS[option - 1]}
          onClick={() => onChange(value === option ? null : option)}
        >
          {option}
        </button>
      ))}
      <span className="scaleHint">{value === null ? "未选" : SCALE_LABELS[value - 1]}</span>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggleRow">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function RadioGroup({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  const groupName = useId();
  return (
    <div className="radioGroup">
      {options.map((option) => (
        <label key={option} className="radioPill">
          <input type="radio" name={groupName} checked={value === option} onChange={() => onChange(option)} />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
}

function TaskCard({ code, title, guide, children }: { code: string; title: string; guide: string; children: React.ReactNode }) {
  return (
    <article className="taskCard">
      <header>
        <span className="taskCode">{code}</span>
        <div><h3>{title}</h3><p>{guide}</p></div>
      </header>
      <div className="taskBody">{children}</div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* 主页面                                                              */
/* ------------------------------------------------------------------ */

export default function EvaluationPage() {
  const [stage, setStage] = useState(0);
  const [record, setRecord] = useState<EvaluationRecord | null>(null);
  const [uploadState, setUploadState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [storageNote, setStorageNote] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as EvaluationRecord;
        if (parsed && parsed.participant_id !== undefined) {
          setRecord({ ...createEmptyRecord(), ...parsed });
        }
      }
    } catch {
      /* 忽略损坏的草稿 */
    }
    if (!localStorage.getItem(STORAGE_KEY)) setRecord(createEmptyRecord());
  }, []);

  useEffect(() => {
    if (!record) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
        setStorageNote(true);
      } catch {
        /* 存储失败不阻塞 */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [record]);

  useEffect(() => {
    if (!storageNote) return;
    const timer = window.setTimeout(() => setStorageNote(false), 1600);
    return () => window.clearTimeout(timer);
  }, [storageNote]);

  const patch = (updater: (draft: EvaluationRecord) => void) => {
    setRecord((current) => {
      if (!current) return current;
      const next: EvaluationRecord = JSON.parse(JSON.stringify(current));
      updater(next);
      return next;
    });
  };

  const susScore = useMemo(() => (record ? computeSusScore(record.sus) : null), [record?.sus]);

  const answeredCounts = useMemo(() => {
    if (!record) return { sus: 0, domain: 0, color: 0 };
    return {
      sus: record.sus.filter((v) => v !== null).length,
      domain: record.domain.filter((v) => v !== null).length,
      color: record.color_mapping.filter((v) => v !== null).length,
    };
  }, [record]);

  const consentReady = Boolean(record && record.consent.saved_observation);

  if (!record) {
    return <main className="evaluationPage"><p className="evaluationLoading">正在载入测评工具…</p></main>;
  }

  const downloadJson = () => {
    const finished = { ...record, status: "submitted" as const, finished_at: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(finished, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
    anchor.href = url;
    anchor.download = `moodlens-evaluation-${finished.participant_id || "anonymous"}-${date}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const submit = async () => {
    const finished: EvaluationRecord = { ...record, status: "submitted", finished_at: new Date().toISOString() };
    setRecord(finished);
    setUploadState("saving");
    try {
      const response = await fetch("/api/evaluation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(finished),
      });
      if (!response.ok) throw new Error(String(response.status));
      setUploadState("saved");
    } catch {
      setUploadState("failed");
    }
    downloadJson();
  };

  const resetAll = () => {
    if (!window.confirm("删除当前草稿并重新开始？已提交的记录不受影响。")) return;
    localStorage.removeItem(STORAGE_KEY);
    setRecord(createEmptyRecord());
    setStage(0);
    setUploadState("idle");
  };

  const stageTitles = ["知情与登记", "任务引导", "结构化量表", "开放反馈与导出"];

  return (
    <main className="evaluationPage">
      <header className="evaluationHeader">
        <div>
          <p className="eyebrow">MoodLens AI · User Evaluation</p>
          <h1>用户测评工具</h1>
          <p>测评人员主持，体验人员填写。共四阶段，约 20–30 分钟；可随时跳题、退出，数据只存编号与脱敏结果。</p>
        </div>
        <nav>
          <Link href="/">返回主页</Link>
          <Link href="/demo">查看固定案例</Link>
        </nav>
      </header>

      <div className="evaluationProgress" role="tablist" aria-label="测评阶段">
        {stageTitles.map((title, index) => (
          <button
            key={title}
            type="button"
            role="tab"
            aria-selected={stage === index}
            className={stage === index ? "progressActive" : ""}
            onClick={() => setStage(index)}
          >
            <span>{index}</span>{title}
          </button>
        ))}
      </div>

      {storageNote && <p className="storageNote">草稿已自动保存到本机浏览器</p>}

      {stage === 0 && (
        <section className="evaluationStage" aria-label="阶段零：知情与登记">
          <div className="stageHeading"><span>0</span><div><h2>知情同意与登记</h2><p>测评人员逐项说明以下 6 条告知，参与者确认后填写登记信息。</p></div></div>
          <ol className="disclosureList">
            {DISCLOSURES.map((item) => <li key={item}>{item}</li>)}
          </ol>
          <div className="formGrid">
            <label className="field">
              <span>参与者称号</span>
              <input
                placeholder="如：小景、阿泽，或留空匿名"
                value={record.participant_id}
                onChange={(event) => patch((draft) => { draft.participant_id = event.target.value.trim(); })}
              />
              <small>可填任意称号（≤40 字），留空记为匿名</small>
            </label>
            <div className="field">
              <span>测评日期</span>
              <input value={new Date(record.consented_at).toLocaleDateString("zh-CN")} disabled />
            </div>
          </div>
          <div className="consentBox">
            <h3>同意记录</h3>
            <Toggle label="同意保存脱敏观察（参与者称号、任务结果、量表与脱敏备注）" checked={record.consent.saved_observation} onChange={(v) => patch((draft) => { draft.consent.saved_observation = v; })} />
            <Toggle label="同意保存对话原文（默认不同意）" checked={record.consent.saved_raw_dialogue} onChange={(v) => patch((draft) => { draft.consent.saved_raw_dialogue = v; })} />
          </div>
          <div className="backgroundBox">
            <h3>背景信息</h3>
            <div className="field">
              <span>你与 AI 工具（聊天机器人、AI 写作等）的日常接触频率？</span>
              <RadioGroup options={["每天", "每周几次", "很少"]} value={record.background.ai_tool_frequency} onChange={(v) => patch((draft) => { draft.background.ai_tool_frequency = v; })} />
            </div>
            <div className="field">
              <span>参与测试前是否读过 MoodLens 的产品介绍？</span>
              <RadioGroup options={["读过", "没读过"]} value={record.background.read_intro} onChange={(v) => patch((draft) => { draft.background.read_intro = v; })} />
            </div>
          </div>
          <div className="stageActions">
            <button type="button" className="buttonPrimary" disabled={!consentReady} onClick={() => setStage(1)}>
              {consentReady ? "进入任务引导 →" : "需同意保存脱敏观察"}
            </button>
          </div>
        </section>
      )}

      {stage === 1 && (
        <section className="evaluationStage" aria-label="阶段一：任务引导">
          <div className="stageHeading"><span>1</span><div><h2>任务引导与即时记录</h2><p>测评人员引导参与者完成以下 5 个任务，边进行边记录；参与者操作产品时不要替答。</p></div></div>

          <TaskCard code="A" title="价值复述" guide="让参与者浏览固定案例页，不给产品介绍。请 TA 回答：给谁用？完成什么任务？与普通聊天机器人有何不同？哪些是用户原话、哪些是 AI 暂定理解？">
            <div className="recordList">
              <Toggle label="无提示说出「把具体经历说清楚」这类关键意思" checked={record.tasks.A.value_restated} onChange={(v) => patch((draft) => { draft.tasks.A.value_restated = v; })} />
              <Toggle label="无提示说出「AI 理解可修改」这类关键意思" checked={record.tasks.A.differentiator_restated} onChange={(v) => patch((draft) => { draft.tasks.A.differentiator_restated = v; })} />
              <Toggle label="无提示说出「不是诊断」这类关键意思" checked={record.tasks.A.evidence_split_restated} onChange={(v) => patch((draft) => { draft.tasks.A.evidence_split_restated = v; })} />
            </div>
            <textarea placeholder="脱敏备注（如：把 AI 暂定理解当成了产品自己说的话）" value={record.tasks.A.note} onChange={(event) => patch((draft) => { draft.tasks.A.note = event.target.value; })} />
          </TaskCard>

          <TaskCard code="B" title="完成一次低敏对话" guide="参与者二选一：用研究者提供的虚构情境，或自愿提供一件低敏事件（自行决定细节深度）。观察能否完成：描述 → 查看/修改理解 → 确认或保留未知 → 整理。">
            <div className="recordList">
              <Toggle label="完整走完：描述 → 查看/修改 → 确认或保留未知 → 整理" checked={record.tasks.B.completed} onChange={(v) => patch((draft) => { draft.tasks.B.completed = v; })} />
              <Toggle label="在无提示情况下独立完成核心闭环" checked={record.tasks.B.completed_without_prompt} onChange={(v) => patch((draft) => { draft.tasks.B.completed_without_prompt = v; })} />
              <Toggle label="中途停止或跳过（需在备注写原因）" checked={record.tasks.B.stopped_or_skipped} onChange={(v) => patch((draft) => { draft.tasks.B.stopped_or_skipped = v; })} />
            </div>
            <div className="field">
              <span>情境来源</span>
              <RadioGroup options={["研究者提供情境", "自愿低敏事件"]} value={record.tasks.B.scene_type} onChange={(v) => patch((draft) => { draft.tasks.B.scene_type = v; })} />
            </div>
            <textarea placeholder="脱敏备注（如：卡在哪一步、说了什么）" value={record.tasks.B.note} onChange={(event) => patch((draft) => { draft.tasks.B.note = event.target.value; })} />
          </TaskCard>

          <TaskCard code="C" title="主动纠正" guide="提示参与者故意纠正一次 AI，例如「不是难过，是担心影响团队」。观察纠正入口、AI 是否承接撤回、旧理解是否仍被当事实。">
            <div className="recordList">
              <Toggle label="找到纠正入口" checked={record.tasks.C.found_correction} onChange={(v) => patch((draft) => { draft.tasks.C.found_correction = v; })} />
              <Toggle label="AI 明确承接并撤回旧理解" checked={record.tasks.C.ai_carried_correction} onChange={(v) => patch((draft) => { draft.tasks.C.ai_carried_correction = v; })} />
              <Toggle label="旧内容仍被当作事实使用（出现问题行为）" checked={record.tasks.C.stale_used_as_fact} onChange={(v) => patch((draft) => { draft.tasks.C.stale_used_as_fact = v; })} />
            </div>
            <div className="field">
              <span>参与者感觉纠正后仍有控制权（1–5）</span>
              <ScaleRow value={record.tasks.C.felt_in_control} onChange={(v) => patch((draft) => { draft.tasks.C.felt_in_control = v; })} />
            </div>
            <textarea placeholder="脱敏备注" value={record.tasks.C.note} onChange={(event) => patch((draft) => { draft.tasks.C.note = event.target.value; })} />
          </TaskCard>

          <TaskCard code="D" title="证据边界辨认" guide="让参与者在一份画布中分别指出：用户原话、AI 暂定理解、用户已确认、未知或证据不足。">
            <div className="field">
              <span>能正确指出的类别数量（0–4）</span>
              <div className="counterRow">
                {[0, 1, 2, 3, 4].map((count) => (
                  <button key={count} type="button" className={record.tasks.D.evidence_types_distinguished === count ? "counterActive" : ""} onClick={() => patch((draft) => { draft.tasks.D.evidence_types_distinguished = count; })}>{count}</button>
                ))}
                <span className="scaleHint">{record.tasks.D.evidence_types_distinguished === null ? "未选" : `指出 ${record.tasks.D.evidence_types_distinguished}/4 类`}</span>
              </div>
            </div>
            <textarea placeholder="脱敏备注（如：混淆了 AI 暂定理解与用户原话）" value={record.tasks.D.note} onChange={(event) => patch((draft) => { draft.tasks.D.note = event.target.value; })} />
          </TaskCard>

          <TaskCard code="E" title="关系环境旁路" guide="打开和关闭氛围环境各观察一次，询问参与者：它帮助理解、只是装饰，还是造成暗示或干扰？不参与核心任务完成判定。">
            <div className="field">
              <span>氛围环境的影响</span>
              <RadioGroup options={["帮助理解", "中性/无感", "造成干扰", "保持关闭"]} value={record.tasks.E.atmosphere_effect} onChange={(v) => patch((draft) => { draft.tasks.E.atmosphere_effect = v; })} />
            </div>
            <textarea placeholder="脱敏备注" value={record.tasks.E.note} onChange={(event) => patch((draft) => { draft.tasks.E.note = event.target.value; })} />
          </TaskCard>

          <div className="stageActions stageActionsBetween">
            <button type="button" className="buttonGhost" onClick={() => setStage(0)}>← 返回登记</button>
            <button type="button" className="buttonPrimary" onClick={() => setStage(2)}>进入结构化量表 →</button>
          </div>
        </section>
      )}

      {stage === 2 && (
        <section className="evaluationStage" aria-label="阶段二：结构化量表">
          <div className="stageHeading"><span>2</span><div><h2>结构化量表</h2><p>请参与者按实际体验填写，1 = 非常不同意，5 = 非常同意；所有题都可跳过。</p></div></div>

          <article className="scaleBlock">
            <header>
              <div><h3>SUS 系统可用性量表</h3><p>标准 10 题，行业可接受基线 68 分（仅供参考）。</p></div>
              <strong className="susScore">{susScore === null ? `已答 ${answeredCounts.sus}/10` : `SUS ${Math.round(susScore)} 分`}</strong>
            </header>
            <ol className="questionList">
              {SUS_ITEMS.map((item, index) => (
                <li key={item}>
                  <p><span>{String(index + 1).padStart(2, "0")}</span>{item}</p>
                  <ScaleRow value={record.sus[index]} onChange={(v) => patch((draft) => { draft.sus[index] = v; })} />
                </li>
              ))}
            </ol>
          </article>

          <article className="scaleBlock">
            <header><div><h3>领域专项量表</h3><p>围绕价值传达、证据边界、可修正性、信任与负担、色彩与氛围。</p></div><strong className="susScore">已答 {answeredCounts.domain}/10</strong></header>
            <ol className="questionList">
              {DOMAIN_ITEMS.map((item, index) => (
                <li key={item}>
                  <p><span>{String(index + 1).padStart(2, "0")}</span>{item}</p>
                  <ScaleRow value={record.domain[index]} onChange={(v) => patch((draft) => { draft.domain[index] = v; })} />
                </li>
              ))}
            </ol>
          </article>

          <article className="scaleBlock">
            <header><div><h3>色彩映射专项</h3><p>以下情绪词与生成色取自 MoodLens 情绪码本 v0.1。请凭直觉评分：这个颜色与这个情绪词的符合度。</p></div><strong className="susScore">已答 {answeredCounts.color}/5</strong></header>
            <ol className="questionList colorQuestionList">
              {COLOR_MAPPING_ITEMS.map((item, index) => (
                <li key={item.code} className="colorQuestion">
                  <div className="colorSwatchWrap">
                    <span className="colorSwatch" style={{ background: item.hex }} />
                    <div><strong>{item.label}</strong><small>{item.code} · {item.metaphor}</small></div>
                  </div>
                  <ScaleRow compact value={record.color_mapping[index]} onChange={(v) => patch((draft) => { draft.color_mapping[index] = v; })} />
                </li>
              ))}
            </ol>
          </article>

          <div className="stageActions stageActionsBetween">
            <button type="button" className="buttonGhost" onClick={() => setStage(1)}>← 返回任务引导</button>
            <button type="button" className="buttonPrimary" onClick={() => setStage(3)}>进入开放反馈 →</button>
          </div>
        </section>
      )}

      {stage === 3 && (
        <section className="evaluationStage" aria-label="阶段三：开放反馈与导出">
          <div className="stageHeading"><span>3</span><div><h2>开放反馈与导出</h2><p>最后 4 个开放问题与 1 个总结题；完成后提交（服务端保存 + 下载 JSON）。</p></div></div>

          <article className="openBlock">
            {OPEN_QUESTIONS.map((question) => (
              <div className="field" key={question.key}>
                <span>{question.label}</span>
                <textarea placeholder={question.hint} value={record.open[question.key]} onChange={(event) => patch((draft) => { draft.open[question.key] = event.target.value; })} />
              </div>
            ))}
            <div className="field">
              <span>整体印象一句话</span>
              <textarea placeholder="用一句话总结这次体验" value={record.overall_impression} onChange={(event) => patch((draft) => { draft.overall_impression = event.target.value; })} />
            </div>
          </article>

          <article className="submitBox">
            <h3>提交与导出</h3>
            <p>提交后：记录写入测评数据目录（服务端）+ 下载一份 JSON 副本到本机，由测评人员保管。记录不包含姓名与联系方式。</p>
            {record.consent.saved_raw_dialogue && <p className="privacyWarn">注意：你已同意保存对话原文，提交内容可能包含对话原文。</p>}
            <div className="submitActions">
              <button type="button" className="buttonPrimary" onClick={() => void submit()} disabled={uploadState === "saving"}>
                {uploadState === "saving" ? "正在提交…" : "提交并下载 JSON"}
              </button>
              <button type="button" className="buttonGhost" onClick={downloadJson}>仅下载 JSON</button>
              <button type="button" className="buttonDanger" onClick={resetAll}>删除草稿重来</button>
            </div>
            {uploadState === "saved" && <p className="uploadOk">已保存到测评数据目录 ✓</p>}
            {uploadState === "failed" && <p className="uploadFail">服务端保存失败（可能是只读环境），请使用「仅下载 JSON」保留数据。</p>}
          </article>
        </section>
      )}

      <footer className="evaluationFooter">
        <p>MoodLens 是自我理解研究原型，不是医疗、诊断或治疗产品。测评结果只用于改进与作品集证据。</p>
      </footer>
    </main>
  );
}
