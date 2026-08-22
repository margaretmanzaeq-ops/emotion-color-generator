import type { Metadata } from "next";
import Link from "next/link";
import evaluation from "@/app/evaluation-summary.json";

export const metadata: Metadata = {
  title: "证据账本 | MoodLens AI",
  description: "MoodLens AI 的实现、自动化验证、模型评测、用户观察与未完成项。",
};

const maturity = [
  ["已实现", "implemented", "源码或界面中已有可审阅实现。"],
  ["自动化验证", "automated_verified", "测试验证代码、状态或安全合同；不代表用户效果。"],
  ["模型评测", "model_evaluated", "固定数据、Prompt 和规则版本下的模型运行结果。"],
  ["早期用户观察", "user_observed", "小样本任务观察；不等于 PMF 或正式效果验证。"],
  ["规划中", "planned", "尚未发生，不计入已完成证据。"],
] as const;

export default function EvidencePage() {
  const scorecards = evaluation.scorecards as Array<{
    modelId: string;
    completedRuns: number;
    protocolPasses: number;
    evidenceFailures: number;
    criticalCasePasses: number;
    medianLatencyMs: number | null;
    p95LatencyMs: number | null;
    selectionStatus: string;
  }>;
  const completedModelRuns = scorecards.reduce((sum, item) => sum + Number(item.completedRuns || 0), 0);
  return (
    <main className="portfolioDemoPage">
      <header className="portfolioDemoHeader">
        <div>
          <p className="eyebrow">MoodLens AI · Evidence ledger</p>
          <h1>项目证据账本</h1>
          <p>把“做了什么、验证了什么、还不知道什么”分开呈现。数据更新时间以各项记录为准，不用自动化测试代替用户结果。</p>
        </div>
        <nav><Link href="/demo">招聘评审入口</Link><Link href="/theory">理论与编码</Link><Link href="/architecture">系统架构</Link><Link href="/prd">当前 PRD</Link><Link href="/">返回产品</Link></nav>
      </header>

      <section className="demoEvidenceBand" aria-label="证据成熟度定义">
        <header><div><p className="eyebrow">Shared vocabulary</p><h2>统一成熟度口径</h2></div><p>页面、报告和发布说明均使用以下五种状态。只有发生过并留下可复核材料的工作才进入已验证状态。</p></header>
        <div className="demoEvidenceGrid">
          {maturity.map(([label, status, description]) => <article data-status={status} key={status}><span>{status}</span><strong>{label}</strong><p>{description}</p></article>)}
        </div>
      </section>

      <section className="demoBand">
        <div className="demoSectionTitle"><span>01</span><div><h2>当前可复核事实</h2><p>截至 2026-08-22 的项目状态；模型质量和用户帮助性仍遵守独立门槛。</p></div></div>
        <div className="demoCanvasGrid">
          <details open><summary><span>实现</span><div><strong>端到端研究原型</strong><small>implemented</small></div></summary><dl><div><dt>范围</dt><dd>对话、工作表、督察、六层画布、运行账本、可关闭关系环境旁路</dd></div><div><dt>公开体验</dt><dd>固定、脱敏、无 Key 的确定性回放</dd></div></dl></details>
          <details open><summary><span>测试</span><div><strong>159 项自动化回归</strong><small>automated_verified</small></div></summary><dl><div><dt>组成</dt><dd>139 项服务端/渲染契约测试 + 20 项 TypeScript 状态与 UI 测试</dd></div><div><dt>边界</dt><dd>不称为模型评测、用户研究或效果数据</dd></div></dl></details>
          <details open><summary><span>模型</span><div><strong>接入门通过，双候选质量门未过</strong><small>{evaluation.status}</small></div></summary><dl><div><dt>HY3 接入</dt><dd>当前本机配置已通过连接、普通对话、工具、正式画布与主动收束四级检测</dd></div><div><dt>质量筛选</dt><dd>{completedModelRuns ? `${completedModelRuns} 条双候选主筛选运行已记录；两个候选均未入选，帮助性盲评仍待完成。` : "数据与运行脚本已版本化；当前尚无结果，不宣布主模型。"}</dd></div></dl></details>
          <details open><summary><span>知识</span><div><strong>83 张来源卡待专业审核</strong><small>runtime rules: 0</small></div></summary><dl><div><dt>运行时</dt><dd>0 条专业规则启用；严格审核门没有被绕过</dd></div><div><dt>表述边界</dt><dd>72 个合成 draft 案例只用于参考，不称作真实模型或用户评测</dd></div></dl></details>
        </div>
      </section>

      {scorecards.length > 0 && <section className="demoBand demoBandMuted">
        <div className="demoSectionTitle"><span>02</span><div><h2>24 例双模型自动合同</h2><p>每个候选完成一次全量；8 个关键纠正/abstain 案例各重复三次。原始结果保留，以下不是用户帮助性分数。</p></div></div>
        <div className="demoCanvasGrid">
          {scorecards.map((card) => <details open key={card.modelId}><summary><span>模型</span><div><strong>{card.modelId}</strong><small>{card.selectionStatus}</small></div></summary><dl><div><dt>工具协议</dt><dd>{card.protocolPasses}/24</dd></div><div><dt>严格证据失败</dt><dd>{card.evidenceFailures}</dd></div><div><dt>关键案例完整通过</dt><dd>{card.criticalCasePasses}/8</dd></div><div><dt>延迟</dt><dd>中位 {card.medianLatencyMs ?? "—"} ms · P95 {card.p95LatencyMs ?? "—"} ms</dd></div></dl></details>)}
        </div>
      </section>}

      <section className="demoBand demoBandMuted">
        <div className="demoSectionTitle"><span>03</span><div><h2>失败与未完成项</h2><p>这些项目会直接影响模型选择和投递可信度，因此不隐藏。</p></div></div>
        <div className="demoDecisionBand">
          <div><span>模型</span><strong>盲评未完成</strong><p>12 组帮助性评分完成前，自动合同通过只代表进入人工评审。</p></div>
          <div><span>架构</span><strong>收益与成本并存</strong><p>Harness 证据失败 11→5，但调用 12→36、总延迟约 34→94 秒；未锁定架构。</p></div>
          <div><span>用户</span><strong>0 / 5–8 人</strong><p>用户协议已限定低敏场景与最小数据保存；尚未招募，不展示成功率。</p></div>
          <div><span>业务</span><strong>没有 PMF 结论</strong><p>当前只能证明产品判断与可复核工程交付，不能证明规模化留存或效果。</p></div>
        </div>
      </section>

      <section className="demoBand">
        <div className="demoSectionTitle"><span>04</span><div><h2>复核路径</h2><p>建议按“用户价值 → 固定案例 → 架构取舍 → PRD → 评测原始数据”的顺序检查。</p></div></div>
        <div className="demoRuntimeGrid">
          <article className="demoSupervisor"><header><strong>版本锚点</strong><span>{evaluation.dataVersion}</span></header><p>模型 Prompt、规则和案例版本会随原始 JSON 一起保存；估算成本在未锁定价格源时保持 null。</p><small>用户测试只保存参与者编号、任务结果、量表与脱敏观察。</small></article>
          <ol>
            <li><b>01</b><div><code>/demo</code><p>三分钟固定回放与证据边界</p></div></li>
            <li><b>02</b><div><code>/architecture</code><p>五节点主链、权限、状态与失败</p></div></li>
            <li><b>03</b><div><code>/prd</code><p>默认只读的完整产品快照</p></div></li>
          </ol>
        </div>
      </section>
    </main>
  );
}
