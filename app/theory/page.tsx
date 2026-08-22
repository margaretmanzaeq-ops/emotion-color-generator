import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { requestOrigin } from "@/lib/request-origin";
import TheoryWorkbench from "./theory-workbench";
import {
  layerCounts,
  layerProfiles,
  literatureItems,
  referenceUsage,
  relationTypes,
  researchStages,
  theoryStrands,
  totalControlEntries,
  totalSemanticEntries,
} from "./theory-data";
import styles from "./theory.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    title: "理论基础与情绪编码系统 | MoodLens AI",
    description: "从心理学文献、理论取舍到六域情绪编码本体的完整说明，含 173 项编码审阅器、来源边界与可下载研究资料。",
    openGraph: {
      title: "MoodLens 情绪编码系统 · 理论基础",
      description: "查看情绪理论如何被转译为可追溯、可修正、保留未知的六域编码系统。",
      images: [{ url: `${origin}/og.png`, width: 1536, height: 805, alt: "MoodLens AI 情绪编码系统理论基础" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MoodLens 情绪编码系统 · 理论基础",
      description: "12 篇核心来源、六个经验域、173 项完整编码与文献下载。",
      images: [`${origin}/og.png`],
    },
  };
}

export default function TheoryPage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>MoodLens · Theoretical foundation & ontology</p>
          <div className={styles.reviewBadge}><span />定向文献综述 · 非诊断量表</div>
          <h1>从情绪理论到<br />可修正的编码系统</h1>
          <p>这套系统不是从“情绪轮”上抄下一组词，也不试图揭露所谓更深、更真的情绪。它处理的是另一个问题：当一个人说“我有点不对劲”时，怎样把状态、身体、情绪、意义、需要和行动分开记录，又不把暂定理解写成事实。</p>
        </div>
        <div className={styles.heroAside}>
          <p>阅读路径</p>
          <ol>
            <li><a href="#foundation"><span>01</span>心理学起点</a></li>
            <li><a href="#research"><span>02</span>理论发掘</a></li>
            <li><a href="#construction"><span>03</span>编码建构</a></li>
            <li><a href="#codebook"><span>04</span>完整词表</a></li>
            <li><a href="#literature"><span>05</span>文献与下载</a></li>
          </ol>
          <nav aria-label="理论页面站点导航">
            <Link href="/">体验产品</Link>
            <Link href="/architecture">Agent 架构</Link>
            <Link href="/evidence">证据账本</Link>
          </nav>
        </div>
      </header>

      <section className={styles.metrics} aria-label="情绪编码系统事实">
        <div><span>核心研究来源</span><strong>12</strong><small>定向检索与理论对照</small></div>
        <div><span>条目级引用键</span><strong>11</strong><small>实际挂载到运行本体</small></div>
        <div><span>经验域</span><strong>6</strong><small>互相关联但不相互替代</small></div>
        <div><span>语义条目</span><strong>{totalSemanticEntries}</strong><small>状态、信号、情绪、意义、需要、行动</small></div>
        <div><span>记录控制</span><strong>{totalControlEntries}</strong><small>不知道 · 暂不回答 · 自定义</small></div>
      </section>

      <section className={styles.premise} id="foundation">
        <div className={styles.premiseLead}>
          <span>THE STARTING QUESTION</span>
          <h2>“难受”不是一个等待被 AI 猜中的标签</h2>
          <p>一次真实经验里，可能同时有胸口发紧、担心、觉得自己不被尊重、想要一个明确答复，以及准备离开现场。把它们都叫作“情绪”，记录会失真；把其中任何一项说成底层真相，也会越过用户。</p>
        </div>
        <div className={styles.premiseContrast}>
          <article>
            <span>本项目拒绝的解释</span>
            <strong>“你以为是生气，其实底层是恐惧。”</strong>
            <p>这种说法把不同经验域排成真假关系，也让解释者拥有了高于当事人的认知权。</p>
          </article>
          <article>
            <span>本项目采用的记录</span>
            <strong>“生气成立；它是否还连着担心、边界或需要，由你来核对。”</strong>
            <p>每一层都可以成为入口。联系可以被提出，但只有用户原话或确认才能让它成立。</p>
          </article>
        </div>
      </section>

      <section className={styles.foundation}>
        <header className={styles.sectionHeading}>
          <div><p className={styles.kicker}>PSYCHOLOGICAL FOUNDATIONS</p><h2>五组理论，各自只解决一部分问题</h2></div>
          <p>理论不是越多越专业。关键是知道每组文献能支撑什么，以及它不能替产品完成什么判断。</p>
        </header>
        <div className={styles.strandGrid}>
          {theoryStrands.map((strand) => (
            <article key={strand.number}>
              <header><span>{strand.number}</span><small>{strand.sources}</small></header>
              <h3>{strand.title}</h3>
              <dl>
                <div><dt>研究给出的线索</dt><dd>{strand.finding}</dd></div>
                <div><dt>转译成产品后的决定</dt><dd>{strand.decision}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.research} id="research">
        <header className={styles.sectionHeading}>
          <div><p className={styles.kicker}>FROM REVIEW TO MODEL</p><h2>理论发掘不是堆文献，而是消解冲突</h2></div>
          <p>当前工作属于面向产品建模的定向综述：来源可追踪，取舍可解释，但没有满足系统综述的检索注册、穷尽性筛选与偏倚评估要求。</p>
        </header>
        <div className={styles.researchGrid}>
          <ol className={styles.researchSteps}>
            {researchStages.map((stage) => (
              <li key={stage.number}>
                <span>{stage.number}</span>
                <div><h3>{stage.title}</h3><p>{stage.body}</p><small>产出 · {stage.output}</small></div>
              </li>
            ))}
          </ol>
          <aside className={styles.modelRevision}>
            <p className={styles.kicker}>CRITICAL REVISION</p>
            <h3>从“七步往下走”改为“六域同时核对”</h3>
            <p>早期探索稿借用了类似冰山的线性叙事：情境 → 身体 → 整体感受 → 家族 → 具体词 → 意义 → 需要与回应。它容易理解，却暗示了固定顺序和越深越真的层级。</p>
            <div className={styles.revisionMap}>
              <article><span>删除</span><strong>事件不再编码</strong><p>具体事件只保留原话，自由文本不被压成情绪代码。</p></article>
              <article><span>合并</span><strong>家族与具体词同属情绪域</strong><p>父子层级保留，但不再伪装成两种心理深度。</p></article>
              <article><span>拆分</span><strong>需要与行动各自独立</strong><p>想要什么和实际做了什么不能写在同一个字段。</p></article>
              <article><span>改写</span><strong>六域构成证据图</strong><p>任何一域都能成为锚点，跨域关系必须再核对。</p></article>
            </div>
            <footer>这次修正不是视觉调整，而是认识论调整：系统不再用流程完整度代替理解质量。</footer>
          </aside>
        </div>
      </section>

      <section className={styles.construction} id="construction">
        <header className={styles.sectionHeading}>
          <div><p className={styles.kicker}>ONTOLOGY CONSTRUCTION</p><h2>六个经验域，一套明确的解释权限</h2></div>
          <p>代码格式为 <code>X.YY.ZZ</code>：一级域、二级组、具体条目。编号负责定位，不表达严重程度、先后顺序或所谓心理深度。</p>
        </header>
        <div className={styles.layerGrid}>
          {layerProfiles.map((layer) => (
            <article style={{ "--layer-accent": layer.accent } as CSSProperties} key={layer.id}>
              <header><span>0{layer.id}</span><div><small>{layerCounts[layer.id]} 项</small><h3>{layer.label}</h3></div></header>
              <blockquote>{layer.question}</blockquote>
              <p>{layer.purpose}</p>
              <dl>
                <div><dt>纳入</dt><dd>{layer.inclusion}</dd></div>
                <div><dt>排除</dt><dd>{layer.exclusion}</dd></div>
                <div><dt>选择规则</dt><dd>{layer.selection}</dd></div>
              </dl>
            </article>
          ))}
        </div>
        <div className={styles.controlStrip}>
          <span>09 · RECORD CONTROL</span>
          <strong>记录控制不是第七种经验，而是用户保留解释权的装置。</strong>
          <p><code>9.00.01</code> 暂时不知道　·　<code>9.00.02</code> 暂不回答　·　<code>9.00.03</code> 自定义补充</p>
        </div>
        <div className={styles.relationTable}>
          <header><div><p className={styles.kicker}>RELATION GRAMMAR</p><h3>代码之间怎样发生联系</h3></div><p>关系不是隐藏的因果推理，而是一套可以审计、可以撤回的组合语法。</p></header>
          <div>{relationTypes.map(([name, meaning, example], index) => (
            <article key={name}><span>0{index + 1}</span><strong>{name}</strong><p>{meaning}</p><small>{example}</small></article>
          ))}</div>
        </div>
      </section>

      <TheoryWorkbench />

      <section className={styles.literature} id="literature">
        <header className={styles.sectionHeading}>
          <div><p className={styles.kicker}>LITERATURE LEDGER</p><h2>文献不是装饰：每篇都写明贡献与边界</h2></div>
          <p>开放获取文献提供官方全文入口；其余文献链接到 DOI 或出版社页面。本站不重新分发受版权保护的论文和图书 PDF。</p>
        </header>
        <div className={styles.literatureList}>
          {literatureItems.map((item, index) => {
            const usage = item.ontologyKey ? referenceUsage[item.ontologyKey] ?? 0 : 0;
            return (
              <article key={item.id}>
                <header>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <div><small>{item.strand} · {item.year}</small><h3>{item.title}</h3><p>{item.authors} {item.publication}</p></div>
                  <strong>{usage ? `${usage} 项编码引用` : "探索阶段来源"}</strong>
                </header>
                <div className={styles.literatureBody}>
                  <dl>
                    <div><dt>进入系统的贡献</dt><dd>{item.contribution}</dd></div>
                    <div><dt>不能据此推出</dt><dd>{item.boundary}</dd></div>
                  </dl>
                  <footer>
                    <span>{item.access}</span>
                    <div>
                      {item.landingUrl && <a href={item.landingUrl} target="_blank" rel="noreferrer">出版记录</a>}
                      {item.fullTextUrl && <a href={item.fullTextUrl} target="_blank" rel="noreferrer">开放全文</a>}
                      {!item.landingUrl && !item.fullTextUrl && <span>完整书目信息见下载包</span>}
                    </div>
                  </footer>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className={styles.downloads} aria-labelledby="downloads-title">
        <header>
          <div><p className={styles.kicker}>RESEARCH PACKAGE</p><h2 id="downloads-title">下载可复核资料</h2></div>
          <p>下载内容来自当前运行本体与来源目录，可用于评审、复查和二次分析。PDF 原文只通过合法开放入口或出版页访问。</p>
        </header>
        <div>
          <a href="/downloads/moodlens-theory-reading-guide.md" download><span>01</span><strong>理论与阅读说明</strong><small>Markdown · 研究路径、12 篇文献、贡献与边界</small><b>下载</b></a>
          <a href="/downloads/moodlens-emotion-codebook-v0.1.csv" download><span>02</span><strong>完整编码表</strong><small>CSV · 173 项代码、定义、边界、色值与来源键</small><b>下载</b></a>
          <a href="/downloads/moodlens-emotion-ontology-v0.1.json" download><span>03</span><strong>运行时本体</strong><small>JSON · 层级、规则、条目与参考文献映射</small><b>下载</b></a>
          <a href="/downloads/moodlens-references.bib" download><span>04</span><strong>参考文献 BibTeX</strong><small>BIB · 适用于 Zotero、EndNote 与论文写作</small><b>下载</b></a>
        </div>
      </section>

      <section className={styles.boundaries}>
        <div><span>01</span><strong>不是临床量表</strong><p>编码条目没有诊断阈值、常模或效度主张；它服务于自我记录与对话核对。</p></div>
        <div><span>02</span><strong>不是唯一情绪理论</strong><p>六域是一次产品建模取舍。没有任何单篇论文直接验证这套完整结构。</p></div>
        <div><span>03</span><strong>不是自动解释器</strong><p>文献和代码提供候选语言，用户原话与确认才决定一条记录能否成立。</p></div>
        <div><span>04</span><strong>仍需要专业复核</strong><p>中文语义、跨文化适用性、条目负担与用户帮助性仍需后续研究。</p></div>
      </section>

      <footer className={styles.footer}>
        <div><strong>理论资产的产品角色</strong><p>它是 Agent 检索和校验时共享的语义边界，不是让 Agent 显得更像咨询师的装饰知识。</p></div>
        <nav><Link href="/architecture">继续查看 Agent 如何调用本体</Link><Link href="/prd">查看产品合同</Link><Link href="/">返回体验</Link></nav>
      </footer>
    </main>
  );
}
