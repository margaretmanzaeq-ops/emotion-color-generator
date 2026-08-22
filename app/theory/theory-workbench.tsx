"use client";

import { useMemo, useState } from "react";
import {
  allProfiles,
  literatureByKey,
  ontologyEntries,
  ontologyReferences,
  type OntologyEntry,
} from "./theory-data";
import styles from "./theory.module.css";

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("zh-CN");
}

function matches(entry: OntologyEntry, query: string) {
  if (!query) return true;
  return normalize([
    entry.code,
    entry.label,
    entry.coreMeaning,
    entry.boundary,
    entry.groupCode,
    ...entry.references.map((key) => ontologyReferences[key] ?? key),
  ].join(" ")).includes(query);
}

export default function TheoryWorkbench() {
  const [activeLayer, setActiveLayer] = useState("3");
  const [activeGroup, setActiveGroup] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedCode, setSelectedCode] = useState("3.05.02");

  const availableGroups = useMemo(() => {
    const source = activeLayer === "all"
      ? ontologyEntries
      : ontologyEntries.filter((entry) => entry.layer === activeLayer);
    return [...new Set(source.map((entry) => entry.groupCode))].sort((a, b) => a.localeCompare(b));
  }, [activeLayer]);

  const filteredEntries = useMemo(() => {
    const normalizedQuery = normalize(query);
    return ontologyEntries.filter((entry) => {
      if (activeLayer !== "all" && entry.layer !== activeLayer) return false;
      if (activeGroup !== "all" && entry.groupCode !== activeGroup) return false;
      return matches(entry, normalizedQuery);
    });
  }, [activeGroup, activeLayer, query]);

  const selected = filteredEntries.find((entry) => entry.code === selectedCode)
    ?? filteredEntries[0]
    ?? ontologyEntries.find((entry) => entry.code === selectedCode)
    ?? ontologyEntries[0];
  const selectedProfile = allProfiles.find((profile) => profile.id === selected.layer)!;
  const parent = selected.parentCode
    ? ontologyEntries.find((entry) => entry.code === selected.parentCode) ?? null
    : null;
  const children = ontologyEntries.filter((entry) => entry.parentCode === selected.code);

  const selectLayer = (layer: string) => {
    setActiveLayer(layer);
    setActiveGroup("all");
    const next = ontologyEntries.find((entry) => layer === "all" || entry.layer === layer);
    if (next) setSelectedCode(next.code);
  };

  return (
    <section className={styles.explorer} id="codebook" aria-labelledby="codebook-title">
      <header className={styles.sectionHeading}>
        <div>
          <p className={styles.kicker}>ONTOLOGY EXPLORER · V0.1</p>
          <h2 id="codebook-title">完整编码审阅器</h2>
        </div>
        <p>这里展示的是运行时正在使用的全部条目，而不是页面另写的一份示意词表。选择任意代码，可以检查含义、边界、层级和条目级文献来源。</p>
      </header>

      <div className={styles.layerFilters} role="group" aria-label="按信息域筛选">
        <button type="button" className={activeLayer === "all" ? styles.activeFilter : ""} onClick={() => selectLayer("all")}>
          <span>ALL</span><strong>全部 173</strong>
        </button>
        {allProfiles.map((profile) => {
          const count = ontologyEntries.filter((entry) => entry.layer === profile.id).length;
          return (
            <button
              type="button"
              className={activeLayer === profile.id ? styles.activeFilter : ""}
              onClick={() => selectLayer(profile.id)}
              key={profile.id}
            >
              <span>{profile.id === "9" ? "CTRL" : `L${profile.id}`}</span>
              <strong>{profile.shortLabel}</strong>
              <small>{count} 项</small>
            </button>
          );
        })}
      </div>

      <div className={styles.explorerToolbar}>
        <label>
          <span>检索代码、名称、定义或来源</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="例如：3.05、担心、不确定、Shaver" />
        </label>
        <label>
          <span>二级组</span>
          <select value={activeGroup} onChange={(event) => setActiveGroup(event.target.value)}>
            <option value="all">全部二级组</option>
            {availableGroups.map((group) => <option value={group} key={group}>{group}</option>)}
          </select>
        </label>
        <div className={styles.resultCount}><strong>{filteredEntries.length}</strong><span>项符合条件</span></div>
      </div>

      <div className={styles.explorerGrid}>
        <div className={styles.entryList} aria-label="编码条目列表">
          {filteredEntries.length ? filteredEntries.map((entry) => (
            <button
              type="button"
              className={selected.code === entry.code ? styles.selectedEntry : ""}
              onClick={() => setSelectedCode(entry.code)}
              key={entry.code}
              aria-pressed={selected.code === entry.code}
            >
              <i style={{ background: entry.hex }} aria-hidden="true" />
              <span><code>{entry.code}</code><strong>{entry.label}</strong></span>
              <small>{entry.coreMeaning}</small>
            </button>
          )) : <div className={styles.emptyResult}><strong>没有匹配项</strong><p>可以缩短关键词，或切回“全部二级组”。</p></div>}
        </div>

        <aside className={styles.entryInspector} aria-live="polite">
          <header>
            <div className={styles.colorChip} style={{ background: selected.hex }} aria-hidden="true" />
            <div><span>{selectedProfile.label}</span><h3>{selected.label}</h3><code>{selected.code}</code></div>
          </header>
          <section>
            <span>核心含义</span>
            <p>{selected.coreMeaning}</p>
          </section>
          <section>
            <span>相近项边界</span>
            <p>{selected.boundary || "该条目的完整定义即为核心含义；选择时仍需遵守本域规则。"}</p>
          </section>
          <dl>
            <div><dt>二级组</dt><dd>{selected.groupCode}</dd></div>
            <div><dt>上位节点</dt><dd>{parent ? `${parent.code} ${parent.label}` : "无 · 原子/组级节点"}</dd></div>
            <div><dt>下位节点</dt><dd>{children.length ? `${children.length} 项` : "无"}</dd></div>
            <div><dt>固定色值</dt><dd>{selected.hex}</dd></div>
          </dl>
          {children.length > 0 && <section className={styles.childCodes}>
            <span>下位词</span>
            <div>{children.map((child) => <button type="button" onClick={() => setSelectedCode(child.code)} key={child.code}>{child.label}</button>)}</div>
          </section>}
          <section className={styles.referenceChain}>
            <span>条目级来源链</span>
            <div>{selected.references.map((key) => {
              const source = literatureByKey(key);
              return (
                <article key={key}>
                  <code>{key}</code>
                  <strong>{source?.title ?? ontologyReferences[key]}</strong>
                  <small>{source ? `${source.authors} ${source.year}` : ontologyReferences[key]}</small>
                  {source?.landingUrl && <a href={source.landingUrl} target="_blank" rel="noreferrer">查看出版记录</a>}
                </article>
              );
            })}</div>
          </section>
          <footer>
            <strong>解释权限</strong>
            <p>代码只说明“这条记录写的是什么”。它不表示严重程度，不证明原因，也不能脱离用户原话独立成立。</p>
          </footer>
        </aside>
      </div>
    </section>
  );
}
