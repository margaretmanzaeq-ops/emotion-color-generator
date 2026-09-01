import Link from "next/link";
import { builtInDemoCase as demo } from "@/lib/demo-case";
import { AtmosphereDemoReplay } from "@/app/demo/atmosphere-demo-replay";

export default function DemoPage() {
  return (
    <main className="portfolioDemoPage">
      <header className="portfolioDemoHeader">
        <div>
          <p className="eyebrow">MoodLens AI · Recruiter Review</p>
          <h1>可修正的自我理解对话</h1>
          <p>面向想把一件具体经历说清楚、又不希望被 AI 擅自定义的人。当前是可审阅研究原型，不是医疗、诊断或治疗产品。</p>
        </div>
        <nav><a href="#case">查看固定案例</a><Link href="/theory">理论与编码</Link><Link href="/evidence">完整证据账本</Link><Link href="/architecture">查看架构台</Link><Link href="/prd">查看 PRD</Link><Link href="/evaluation">测评入口</Link><Link href="/">返回主页</Link></nav>
      </header>

      <section className="demoReviewIntro" aria-label="一分钟项目说明">
        <div className="demoReviewClaim">
          <p className="eyebrow">One-minute brief</p>
          <h2>一个用户任务，一条可核对的 Agent 主链</h2>
          <p>用户用自然语言描述事件；系统把原话证据、AI 暂定理解、用户确认和未知边界分开保存。AI 可以组织材料，但不能把猜测升级为事实。</p>
        </div>
        <dl className="demoReviewFacts">
          <div><dt>目标用户</dt><dd>有具体工作或关系事件，需要低负担自我整理的人</dd></div>
          <div><dt>核心结果</dt><dd>形成一份有原话依据、可修改、可撤回的六层理解</dd></div>
          <div><dt>为什么用 AI</dt><dd>自然语言能够承接复杂表达；确定性 Harness 约束证据、权限和失败</dd></div>
          <div><dt>当前成熟度</dt><dd>源码与固定案例可审阅；真实模型仍在选型，用户验证尚未完成</dd></div>
        </dl>
      </section>

      <section className="demoEvidenceBand" id="evidence" aria-label="项目证据状态">
        <header><div><p className="eyebrow">Evidence ledger</p><h2>证据与限制同时公开</h2></div><p>自动化测试不等于用户效果，合成案例也不等于真实模型评测。这里按证据成熟度分别标记。</p></header>
        <div className="demoEvidenceGrid">
          <article data-status="implemented"><span>已实现</span><strong>端到端研究原型</strong><p>对话、工作表、督察、画布、运行账本和无 Key 固定案例均有可审阅实现。</p></article>
          <article data-status="automated"><span>自动化验证</span><strong>163 项回归契约</strong><p>141 项服务端/渲染契约测试与 22 项 TypeScript 状态/UI 测试；用于验证代码、状态和安全合同，不代表用户效果。</p></article>
          <article data-status="evaluating"><span>模型评测</span><strong>双候选均未过质量门</strong><p>HY3 工具协议 24/24，但有 11 次严格证据失败；DeepSeek 工具协议 4/24。均未被包装成已入选主模型。</p></article>
          <article data-status="unvalidated"><span>尚未验证</span><strong>真实用户帮助性</strong><p>5–8 人轻量测试协议已规划；在取得参与者数据前不展示完成率或 PMF 结论。</p></article>
        </div>
      </section>

      <section className="demoDecisionBand" aria-label="架构选择说明">
        <div><span>01</span><strong>唯一面向用户</strong><p>只有自我理解助手说话，避免多 Agent 身份混乱。</p></div>
        <div><span>02</span><strong>证据职责分离</strong><p>12 例消融中证据失败 11→5，但调用 12→36；是否值得需等待帮助性盲评。</p></div>
        <div><span>03</span><strong>风险独立审阅</strong><p>督察承接边界与安全；迟到结果标记 stale，不改写已经发送的回复。</p></div>
        <div><span>04</span><strong>体验旁路可关闭</strong><p>关系环境只改变外围视觉，失败不会阻塞核心对话。</p></div>
      </section>

      <section className="demoBand" id="case">
        <div className="demoSectionTitle"><span>01</span><div><h2>{demo.title}</h2><p>{demo.disclosure}。这是人工策划、脱敏的确定性回放，用于展示 Harness 模块交接，不冒充在线模型结果。</p></div></div>
        <div className="demoConversation">
          {demo.conversation.map((message, index) => (
            <article className={`demoMessage demoMessage-${message.role}`} key={`${message.turn}-${message.role}-${index}`}>
              <header><strong>{message.role === "user" ? "用户" : "自我理解助手"}</strong><span>第 {message.turn} 轮{message.worksheetRead ? " · 本轮读取工作表" : ""}</span></header>
              <p>{message.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="demoBand demoBandMuted">
        <div className="demoSectionTitle"><span>02</span><div><h2>调查工作表版本</h2><p>电脑 Agent 每轮更新证据。open 只表示尚无证据，不会自动变成自我理解助手的追问任务。</p></div></div>
        <div className="demoWorksheetGrid">
          {demo.worksheetVersions.map((sheet) => <article key={sheet.version}>
            <header><strong>v{sheet.version}</strong><span>用户第 {sheet.afterTurn} 轮后</span></header>
            <h3>已获得证据</h3><ul>{sheet.confirmed.map((item) => <li key={item}>{item}</li>)}</ul>
            <h3>尚无证据</h3>{sheet.open.length ? <ul>{sheet.open.map((item) => <li key={item}>{item}</li>)}</ul> : <p>没有会改变核心理解的缺口</p>}
          </article>)}
        </div>
      </section>

      <section className="demoBand">
        <div className="demoSectionTitle"><span>03</span><div><h2>独立督察与工具轨迹</h2><p>第三轮事后审阅；结果仅提供反思，不撤回已发送回复。</p></div></div>
        <div className="demoRuntimeGrid">
          <article className="demoSupervisor"><header><strong>{demo.supervisor.scope}</strong><span>{demo.supervisor.decision}</span></header><p>{demo.supervisor.reflection}</p><small>证据：{demo.supervisor.evidenceQuotes.join("；")}</small></article>
          <ol>{demo.traces.map((trace, index) => <li key={`${trace.turn}-${trace.event}`}><b>{String(index + 1).padStart(2, "0")}</b><div><code>{trace.agent} · {trace.event}</code><p>{trace.result}</p></div></li>)}</ol>
        </div>
      </section>

      <section className="demoBand demoBandMuted">
        <div className="demoSectionTitle"><span>04</span><div><h2>可修正六层画布</h2><p>展开词条可查看证据、理论描述和选择根据。记录不是诊断，也不判断他人真实动机。</p></div></div>
        <div className="demoCanvasGrid">
          {demo.canvas.map((item) => <details key={item.code}>
            <summary><span>{item.layer}</span><div><strong>{item.code} {item.label}</strong><small>{item.layerName} · {item.confidence}{"relation" in item ? ` · ${item.relation}` : ""}</small></div></summary>
            <dl><div><dt>用户证据</dt><dd>“{item.evidence}”</dd></div><div><dt>理论描述</dt><dd>{item.theory}</dd></div><div><dt>理论选择根据</dt><dd>{item.rationale}</dd></div></dl>
          </details>)}
        </div>
      </section>

      <section className="demoBand demoAtmosphereBand">
        <div className="demoSectionTitle"><span>05</span><div><h2>实验性关系环境回放</h2><p>同一组经过脱敏的原话如何推动外围环境缓慢变化；这是可关闭的旁路演示数据，不调用模型，也不进入助手主链。</p></div></div>
        <AtmosphereDemoReplay steps={demo.atmosphereReplay} />
      </section>
    </main>
  );
}
