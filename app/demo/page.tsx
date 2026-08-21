import Link from "next/link";
import { builtInDemoCase as demo } from "@/lib/demo-case";
import { AtmosphereDemoReplay } from "@/app/demo/atmosphere-demo-replay";

export default function DemoPage() {
  return (
    <main className="portfolioDemoPage">
      <header className="portfolioDemoHeader">
        <div>
          <p className="eyebrow">MoodLens · Portfolio Case</p>
          <h1>{demo.title}</h1>
          <p>{demo.disclosure}。案例已脱敏，仅用于展示 Harness 中各模块怎样交接。</p>
        </div>
        <nav><Link href="/architecture">查看架构台</Link><Link href="/prd">查看 PRD</Link><Link href="/">返回主页</Link></nav>
      </header>

      <section className="demoBand">
        <div className="demoSectionTitle"><span>01</span><div><h2>自我理解对话</h2><p>只有咨询师面向用户；工作表读取发生在后台，不改变说话身份。</p></div></div>
        <div className="demoConversation">
          {demo.conversation.map((message, index) => (
            <article className={`demoMessage demoMessage-${message.role}`} key={`${message.turn}-${message.role}-${index}`}>
              <header><strong>{message.role === "user" ? "用户" : "咨询师"}</strong><span>第 {message.turn} 轮{message.worksheetRead ? " · 本轮读取工作表" : ""}</span></header>
              <p>{message.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="demoBand demoBandMuted">
        <div className="demoSectionTitle"><span>02</span><div><h2>调查工作表版本</h2><p>电脑 Agent 每轮更新证据。open 只表示尚无证据，不会自动变成咨询师的追问任务。</p></div></div>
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
        <div className="demoSectionTitle"><span>05</span><div><h2>关系环境固定回放</h2><p>同一组经过脱敏的原话如何推动外围环境缓慢变化；这是演示数据，不调用模型，也不进入咨询师主链。</p></div></div>
        <AtmosphereDemoReplay steps={demo.atmosphereReplay} />
      </section>
    </main>
  );
}
