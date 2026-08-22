"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./prd-workbench.module.css";
import {
  initialSections,
  type PrdField,
  type PrdSection,
  type PrdTable,
  type PrdTableColumn,
} from "./prd-template";

type PrdTableRow = {
  id: string;
  values: Record<string, string>;
};

type PrdDraft = {
  schemaVersion: 2;
  updatedAt: string;
  values: Record<string, string>;
  completedSections: string[];
  rows: Record<string, PrdTableRow[]>;
};

const storageKey = "moodlens.ai-prd-workbench.v1";

function emptyDraft(): PrdDraft {
  return { schemaVersion: 2, updatedAt: new Date().toISOString(), values: {}, completedSections: [], rows: {} };
}

function sectionProgress(section: PrdSection, values: Record<string, string>) {
  const required = section.fields.filter((field) => field.required);
  const fields = required.length ? required : section.fields;
  const completed = fields.filter((field) => Boolean(values[field.id]?.trim())).length;
  return fields.length ? Math.round((completed / fields.length) * 100) : 0;
}

function Field({ field, value, onChange, readOnly }: { field: PrdField; value: string; onChange: (value: string) => void; readOnly: boolean }) {
  return (
    <label className={field.kind === "long" ? styles.fieldWide : styles.field}>
      <span>{field.label}{field.required && <b>必填</b>}</span>
      {field.kind === "long" ? (
        <textarea value={value} onChange={(event) => onChange(event.target.value)} placeholder={field.placeholder} rows={5} readOnly={readOnly} />
      ) : field.kind === "select" ? (
        <select value={value} onChange={(event) => onChange(event.target.value)} disabled={readOnly}>
          <option value="">{field.placeholder}</option>
          {field.options?.map((option) => <option value={option} key={option}>{option}</option>)}
        </select>
      ) : (
        <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={field.placeholder} readOnly={readOnly} />
      )}
    </label>
  );
}

function TableCell({ column, value, onChange, readOnly }: { column: PrdTableColumn; value: string; onChange: (value: string) => void; readOnly: boolean }) {
  if (column.kind === "select") {
    return (
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={column.label} disabled={readOnly}>
        <option value="">{column.placeholder}</option>
        {column.options?.map((option) => <option value={option} key={option}>{option}</option>)}
      </select>
    );
  }
  if (column.kind === "long") {
    return <textarea value={value} onChange={(event) => onChange(event.target.value)} placeholder={column.placeholder} rows={3} aria-label={column.label} readOnly={readOnly} />;
  }
  return <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={column.placeholder} aria-label={column.label} readOnly={readOnly} />;
}

function safeFileName(value: string) {
  return (value.trim() || "ai-agent-prd").replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 80);
}

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function markdownOf(draft: PrdDraft) {
  const productName = draft.values.productName?.trim() || "未命名 AI Agent";
  const lines = [
    `# ${productName} PRD`,
    "",
    `> 导出时间：${new Date().toLocaleString("zh-CN")}`,
    "> 模板：AI Agent Product Requirements Document v2",
    "",
  ];
  for (const section of initialSections) {
    lines.push(`## ${section.index} ${section.title}`, "", `评审门槛：${section.reviewGate}`, "");
    for (const field of section.fields) {
      lines.push(`### ${field.label}`, "", draft.values[field.id]?.trim() || "_待填写_", "");
    }
    for (const table of section.tables ?? []) {
      lines.push(`### ${table.title}`, "", table.description, "");
      const rows = draft.rows[table.id] ?? [];
      if (!rows.length) {
        lines.push("_待填写_", "");
        continue;
      }
      lines.push(`| ${table.columns.map((column) => column.label).join(" | ")} |`);
      lines.push(`| ${table.columns.map(() => "---").join(" | ")} |`);
      for (const row of rows) {
        lines.push(`| ${table.columns.map((column) => (row.values[column.id] || "").replace(/\|/g, "\\|").replace(/\n/g, "<br>")).join(" | ")} |`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

const frameworkSources = [
  { label: "GitLab Product Process", href: "https://handbook.gitlab.com/handbook/product/product-processes/" },
  { label: "Atlassian PRD", href: "https://www.atlassian.com/agile/product-management/requirements" },
  { label: "Google PAIR Guidebook", href: "https://pair.withgoogle.com/guidebook/" },
  { label: "NIST AI RMF", href: "https://www.nist.gov/itl/ai-risk-management-framework" },
  { label: "OWASP LLM Top 10", href: "https://owasp.org/www-project-top-10-for-large-language-model-applications/" },
  { label: "SVPG Four Risks", href: "https://www.svpg.com/four-big-risks/" },
] as const;

export default function PrdWorkbench() {
  const [draft, setDraft] = useState<PrdDraft>(emptyDraft);
  const [activeSectionId, setActiveSectionId] = useState(initialSections[0].id);
  const [hydrated, setHydrated] = useState(false);
  const [sectionQuery, setSectionQuery] = useState("");
  const [notice, setNotice] = useState("正在载入当前 PRD 快照");
  const [editMode, setEditMode] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function hydrateDraft() {
      try {
        const saved = window.localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<PrdDraft>;
          const localDraft = { ...emptyDraft(), ...parsed, rows: parsed.rows ?? {}, completedSections: parsed.completedSections ?? [] };
          const hasLocalContent = Object.values(localDraft.values).some((value) => value.trim()) ||
            Object.values(localDraft.rows).some((items) => items.length > 0);
          if (hasLocalContent) {
            if (!cancelled) {
              setDraft(localDraft);
              setNotice("当前本机修订稿 · 默认只读");
              setHydrated(true);
            }
            return;
          }
        }

        const response = await fetch("/templates/moodlens-ai-agent-prd-v1.json", { cache: "no-store" });
        if (!response.ok) throw new Error("load_failed");
        const imported = await response.json() as Partial<PrdDraft>;
        if (!imported.values || typeof imported.values !== "object") throw new Error("invalid");
        if (!cancelled) {
          setDraft({ ...emptyDraft(), ...imported, rows: imported.rows ?? {}, completedSections: imported.completedSections ?? [] });
          setNotice("当前完整 PRD 快照 · 默认只读");
          setHydrated(true);
        }
      } catch {
        if (!cancelled) {
          setDraft(emptyDraft());
          setNotice("快照载入失败 · 可进入编辑模式后导入 JSON");
          setHydrated(true);
        }
      }
    }
    void hydrateDraft();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(storageKey, JSON.stringify({ ...draft, updatedAt: new Date().toISOString() }));
  }, [draft, hydrated]);

  const activeSection = initialSections.find((section) => section.id === activeSectionId) ?? initialSections[0];
  const overallProgress = useMemo(() => {
    const values = initialSections.flatMap((section) => section.fields).filter((field) => field.required);
    const completed = values.filter((field) => Boolean(draft.values[field.id]?.trim())).length;
    return values.length ? Math.round((completed / values.length) * 100) : 0;
  }, [draft.values]);
  const visibleSections = useMemo(() => {
    const query = sectionQuery.trim().toLocaleLowerCase("zh-CN");
    if (!query) return initialSections;
    return initialSections.filter((section) =>
      `${section.index}${section.title}${section.subtitle}${section.basis}`.toLocaleLowerCase("zh-CN").includes(query)
    );
  }, [sectionQuery]);

  function updateField(fieldId: string, value: string) {
    setDraft((current) => ({ ...current, values: { ...current.values, [fieldId]: value } }));
  }

  function toggleComplete(sectionId: string) {
    setDraft((current) => ({
      ...current,
      completedSections: current.completedSections.includes(sectionId)
        ? current.completedSections.filter((id) => id !== sectionId)
        : [...current.completedSections, sectionId],
    }));
  }

  function addTableRow(tableId: string) {
    const row: PrdTableRow = { id: crypto.randomUUID(), values: {} };
    setDraft((current) => ({
      ...current,
      rows: { ...current.rows, [tableId]: [...(current.rows[tableId] ?? []), row] },
    }));
  }

  function updateTableCell(tableId: string, rowId: string, columnId: string, value: string) {
    setDraft((current) => ({
      ...current,
      rows: {
        ...current.rows,
        [tableId]: (current.rows[tableId] ?? []).map((row) =>
          row.id === rowId ? { ...row, values: { ...row.values, [columnId]: value } } : row
        ),
      },
    }));
  }

  function removeTableRow(tableId: string, rowId: string) {
    setDraft((current) => ({
      ...current,
      rows: { ...current.rows, [tableId]: (current.rows[tableId] ?? []).filter((row) => row.id !== rowId) },
    }));
  }

  function exportJson() {
    downloadFile(`${safeFileName(draft.values.productName)}.prd.json`, JSON.stringify(draft, null, 2), "application/json");
    setNotice("已导出 JSON");
  }

  function exportMarkdown() {
    downloadFile(`${safeFileName(draft.values.productName)}.prd.md`, markdownOf(draft), "text/markdown;charset=utf-8");
    setNotice("已导出 Markdown");
  }

  async function importJson(file: File) {
    try {
      const imported = JSON.parse(await file.text()) as Partial<PrdDraft>;
      if (!imported.values || typeof imported.values !== "object") throw new Error("invalid");
      setDraft({ ...emptyDraft(), ...imported, rows: imported.rows ?? {}, completedSections: imported.completedSections ?? [] });
      setNotice("已导入 PRD 草稿");
    } catch {
      setNotice("导入失败：文件不是有效的 PRD JSON");
    } finally {
      if (importRef.current) importRef.current.value = "";
    }
  }

  async function loadMoodlensDraft() {
    const hasContent = Object.values(draft.values).some((value) => value.trim()) ||
      Object.values(draft.rows).some((items) => items.length > 0);
    if (hasContent && !window.confirm("载入完整 MoodLens PRD 会替换当前工作台内容。确认继续？")) return;
    try {
      const response = await fetch("/templates/moodlens-ai-agent-prd-v1.json", { cache: "no-store" });
      if (!response.ok) throw new Error("load_failed");
      const imported = await response.json() as Partial<PrdDraft>;
      if (!imported.values || typeof imported.values !== "object") throw new Error("invalid");
      setDraft({ ...emptyDraft(), ...imported, rows: imported.rows ?? {}, completedSections: [] });
      setActiveSectionId(initialSections[0].id);
      setEditMode(false);
      setNotice("已恢复当前完整 PRD 快照 · 默认只读");
    } catch {
      setNotice("载入失败，请改用 JSON 导入");
    }
  }

  function resetDraft() {
    if (!window.confirm("确认清空整份 AI Agent PRD？请先导出需要保留的内容。")) return;
    setDraft(emptyDraft());
    setActiveSectionId(initialSections[0].id);
    setNotice("已建立空白草稿");
  }

  function moveSection(offset: number) {
    const index = initialSections.findIndex((section) => section.id === activeSection.id);
    const next = initialSections[index + offset];
    if (next) setActiveSectionId(next.id);
  }

  function TableEditor({ table }: { table: PrdTable }) {
    const rows = draft.rows[table.id] ?? [];
    return (
      <section className={styles.tableEditor}>
        <header>
          <div><h3>{table.title}</h3><p>{table.description}</p></div>
          {editMode && <button type="button" onClick={() => addTableRow(table.id)}>新增一行</button>}
        </header>
        {!rows.length ? (
          editMode ? <button className={styles.emptyTable} type="button" onClick={() => addTableRow(table.id)}>添加第一条记录</button> : <p className={styles.emptyTable}>当前快照未填写记录</p>
        ) : (
          <div className={styles.tableWrap}>
            <table style={{ minWidth: Math.max(760, table.columns.length * 170) }}>
              <thead><tr>{table.columns.map((column) => <th key={column.id}>{column.label}</th>)}<th><span className={styles.srOnly}>操作</span></th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    {table.columns.map((column) => (
                      <td key={column.id}><TableCell column={column} value={row.values[column.id] ?? ""} onChange={(value) => updateTableCell(table.id, row.id, column.id, value)} readOnly={!editMode} /></td>
                    ))}
                    <td>{editMode && <button className={styles.deleteRow} type="button" onClick={() => removeTableRow(table.id, row.id)} aria-label={`删除${table.title}中的这一行`}>删除</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.topbar}>
        <div>
          <p>AI Product Definition</p>
          <h1>MoodLens AI 当前产品 PRD</h1>
        </div>
        <div className={styles.topActions}>
          <span>{hydrated ? notice : "正在读取草稿"}</span>
          <Link href="/theory">理论与编码</Link>
          <Link href="/architecture">系统架构</Link>
          <Link href="/">返回产品</Link>
        </div>
      </header>

      <section className={styles.summaryBand} aria-label="PRD 进度">
        <div>
          <span>必填项完成度</span>
          <strong>{overallProgress}%</strong>
        </div>
        <div className={styles.progress} role="progressbar" aria-label="必填项完成度" aria-valuenow={overallProgress} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${overallProgress}%` }} />
        </div>
        <p>{initialSections.length} 个 AI Agent PRD 评审章节 · 内容完成度与人工确认状态分别呈现</p>
      </section>

      <section className={styles.toolbar} aria-label="PRD 文件操作">
        <label><span>查找章节</span><input value={sectionQuery} onChange={(event) => setSectionQuery(event.target.value)} placeholder="工具、安全、评测……" /></label>
        <div>
          <button className={styles.primaryAction} type="button" onClick={() => setEditMode((current) => !current)}>{editMode ? "退出编辑并只读查看" : "进入编辑模式"}</button>
          <button type="button" onClick={() => void loadMoodlensDraft()}>恢复项目 PRD</button>
          <button type="button" onClick={exportMarkdown}>导出 Markdown</button>
          <button type="button" onClick={exportJson}>导出 JSON</button>
          {editMode && <button type="button" onClick={() => importRef.current?.click()}>导入 JSON</button>}
          <input className={styles.fileInput} ref={importRef} type="file" accept="application/json,.json" onChange={(event) => event.target.files?.[0] && void importJson(event.target.files[0])} />
          {editMode && <button className={styles.resetButton} type="button" onClick={resetDraft}>清空草稿</button>}
        </div>
      </section>

      <details className={styles.frameworks}>
        <summary>模板依据与专家框架</summary>
        <div>
          {frameworkSources.map((source) => <a href={source.href} target="_blank" rel="noreferrer" key={source.href}>{source.label}</a>)}
        </div>
      </details>

      <div className={styles.workspace}>
        <aside className={styles.sidebar} aria-label="PRD 章节">
          {visibleSections.map((section) => {
            const progress = sectionProgress(section, draft.values);
            const complete = draft.completedSections.includes(section.id);
            return (
              <button className={activeSection.id === section.id ? styles.sectionActive : ""} type="button" onClick={() => setActiveSectionId(section.id)} key={section.id}>
                <b>{section.index}</b>
                <span><strong>{section.title}</strong><small>{complete ? "已确认" : progress ? `${progress}%` : "未开始"}</small></span>
              </button>
            );
          })}
        </aside>

        <section className={styles.editor}>
          <header className={styles.sectionHeader}>
            <div>
              <span>{activeSection.index}</span>
              <h2>{activeSection.title}</h2>
              <p>{activeSection.subtitle}</p>
              <small>{activeSection.basis}</small>
            </div>
            <button type="button" onClick={() => toggleComplete(activeSection.id)} aria-pressed={draft.completedSections.includes(activeSection.id)} disabled={!editMode}>
              {draft.completedSections.includes(activeSection.id) ? "取消确认" : "确认本章"}
            </button>
          </header>
          <div className={styles.reviewGate}><b>评审门槛</b><p>{activeSection.reviewGate}</p></div>
          <div className={styles.formGrid}>
            {activeSection.fields.map((field) => (
              <Field field={field} value={draft.values[field.id] ?? ""} onChange={(value) => updateField(field.id, value)} readOnly={!editMode} key={field.id} />
            ))}
          </div>
          {activeSection.tables?.map((table) => <TableEditor table={table} key={table.id} />)}
          <footer className={styles.sectionFooter}>
            <button type="button" onClick={() => moveSection(-1)} disabled={activeSection.id === initialSections[0].id}>上一章</button>
            <span>{initialSections.findIndex((section) => section.id === activeSection.id) + 1} / {initialSections.length}</span>
            <button type="button" onClick={() => moveSection(1)} disabled={activeSection.id === initialSections.at(-1)?.id}>下一章</button>
          </footer>
        </section>
      </div>
    </main>
  );
}
