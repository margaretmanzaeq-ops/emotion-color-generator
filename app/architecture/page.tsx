import type { Metadata } from "next";
import Link from "next/link";
import dialogueKnowledge from "@/app/dialogue-knowledge.json";
import ArchitectureWorkbench from "@/app/architecture/workbench";
import { requestOrigin } from "@/lib/request-origin";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    title: "MoodLens 后端架构工具台",
    description: "逐节点查看 MoodLens 的后端职责、输入输出、技术栈、风险与精修方向。",
    openGraph: {
      title: "MoodLens 后端架构工具台",
      description: "可交互查看情绪对话系统的技术架构与逐节点精修任务。",
      images: [{ url: `${origin}/og.png`, width: 1536, height: 805, alt: "MoodLens AI 后端架构工具台" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MoodLens 后端架构工具台",
      description: "可交互查看情绪对话系统的技术架构与逐节点精修任务。",
      images: [`${origin}/og.png`],
    },
  };
}

const pipeline = [
  {
    index: "01",
    role: "Runtime Harness",
    title: "统一接收、隔离与记账",
    items: ["conversationId 隔离", "上下文预算与检查点", "turnId 幂等", "失败恢复与有限循环"],
    output: "Turn Envelope + Trace",
  },
  {
    index: "02",
    role: "Deterministic Gates",
    title: "安全、职能与证据门",
    items: ["同步预检即时危险", "咨询师职能边界", "情绪、关系与事务分流", "暂停、拒绝和结束语义"],
    output: "Route + Boundary Decision",
  },
  {
    index: "03",
    role: "Autonomous Consultant",
    title: "唯一面向用户的自主咨询师",
    items: ["确认体验但不站队", "自主组合观察、观点和推进", "六层理论作为稳定技能", "信息足够时请求画布整理"],
    output: "Consultant Response + Canvas Handoff",
  },
  {
    index: "04",
    role: "Worksheet Agent",
    title: "调查工作表每轮更新",
    items: ["只保存结构化证据", "不生成建议与用户话术", "共享同版六层手册", "咨询师按既定频率读取"],
    output: "Investigation Worksheet",
  },
  {
    index: "05",
    role: "Completion Toolchain",
    title: "整理与画布交接",
    items: ["record_emotion_clues", "search_emotion_codebook", "select_theory_codes", "compose_emotion_summary"],
    output: "Evidence-bound Canvas",
  },
  {
    index: "06",
    role: "Independent Supervisor",
    title: "独立反思、边界与安全兜底",
    items: ["含混边界同轮请示", "已发生交流事后反思", "白名单约束只对紧接下一轮有效", "即时现实危险公开接管"],
    output: "Supervisor Decision",
  },
  {
    index: "07",
    role: "Observability",
    title: "可观测账本与检查点",
    items: ["IndexedDB 调试日志", "工具调用轨迹", "质量诊断", "迟到 checkpoint 标记 stale"],
    output: "Debug Ledger + Metrics",
  },
];

const harnessContracts = [
  ["输入信封", "conversationId、turnId、上下文版本、锁定人格和当前用户消息"],
  ["状态所有权", "浏览器工作区拥有消息、画布与检查点；Agent 只返回版本化更新"],
  ["工具权限", "普通咨询师只用对话工具；完整编码工具链仅在整理或交接时开放"],
  ["调用预算", "普通轮保持有限模型调用；工具、重写与恢复均有单轮上限"],
  ["证据校验", "编码与总结必须能回到当前 conversationId 内的用户原话"],
  ["检查点时效", "异步督察只约束紧接且未开始的一轮；迟到结果丢弃为 stale"],
  ["安全接管", "明确即时现实危险公开切换安全督察，结束后不自动恢复咨询师"],
  ["可观测 Trace", "阶段、工具、用量、错误和降级写入 IndexedDB，不回流模型上下文"],
] as const;

const toolPaths = [
  ["咨询师普通轮", "request_emotion_canvas / canvas inquiry", "咨询师自主选择；不把工作表空白变成议程"],
  ["画布整理", "record_emotion_clues → search_emotion_codebook → select_theory_codes → compose_emotion_summary", "只读候选检索，写入前经过证据白名单"],
  ["调查工作表", "/api/worksheet evidence_upsert", "每轮更新；只输出数据表"],
  ["独立督察", "request_supervision_consult / scheduled review", "含混边界同步；三轮或风险事件事后审阅"],
  ["确定性服务", "安全预检、材料路由、上下文预算、stale 丢弃", "不调用模型也可执行"],
] as const;

const moves = Object.entries(dialogueKnowledge.moves);

export default function ArchitecturePage() {
  return (
    <main className="architecturePage">
      <header className="architectureHeader">
        <div>
          <p className="eyebrow">MoodLens · Dialogue System</p>
          <h1>后端架构工具台</h1>
          <p>规则版本 {dialogueKnowledge.version}。从完整系统到单个节点，检查职责、数据、技术、风险与下一步精修。</p>
        </div>
        <nav aria-label="架构工具台入口">
          <Link href="/prd">Agent PRD</Link>
          <Link href="/debug">调试日志</Link>
          <Link href="/">返回对话</Link>
        </nav>
      </header>

      <ArchitectureWorkbench />

      <section className="architectureBand harnessContractBand">
        <div className="architectureSectionTitle"><span>Harness Contract</span><h2>运行时合同</h2><p>把状态、权限、预算和失败语义放在 Agent 外部，使自主咨询师可以自由组织对话，同时不能越过产品边界。</p></div>
        <div className="harnessContractGrid">{harnessContracts.map(([title, detail]) => <article key={title}><strong>{title}</strong><p>{detail}</p></article>)}</div>
      </section>

      <section className="architectureBand currentToolPaths">
        <div className="architectureSectionTitle"><span>Active Tools</span><h2>当前实际调用路径</h2><p>只展示当前源码中能运行的工具和确定性服务；不再陈列失效偏好工具或空数据库能力。</p></div>
        <div className="toolPathTable">{toolPaths.map(([owner, tools, boundary]) => <article key={owner}><strong>{owner}</strong><code>{tools}</code><p>{boundary}</p></article>)}</div>
      </section>

      <section className="architectureBand architectureOverview">
        <div className="architectureSectionTitle">
          <span>System Flow</span>
          <h2>从用户原话到下一轮回应</h2>
          <p>运行时先做同步安全与职能分流；咨询师按单对话锁定人格和内化六层理论自主回应。工作表独立记录，整理工具链按需运行；边界含混时同轮请示，普通质量事后反思。</p>
        </div>
        <div className="pipeline" aria-label="对话系统主流程">
          {pipeline.map((node, index) => (
            <div className="pipelineStep" key={node.index}>
              <article>
                <header>
                  <b>{node.index}</b>
                  <span>{node.role}</span>
                </header>
                <h3>{node.title}</h3>
                <ul>
                  {node.items.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <footer>{node.output}</footer>
              </article>
              {index < pipeline.length - 1 && <span className="flowArrow" aria-hidden="true">→</span>}
            </div>
          ))}
        </div>
        <div className="feedbackRail">
          <span>隔离边界</span>
          <i aria-hidden="true" />
          <strong>调试日志不进入上下文；新对话不读取其他 conversationId</strong>
        </div>
      </section>

      <section className="architectureBand inferenceDemo">
        <div className="architectureSectionTitle">
          <span>Turn Simulation</span>
          <h2>“是的”之后如何继续</h2>
          <p>“是的”只作为正常用户消息进入相邻对话；路由器不预设它确认了什么，也不据此关闭焦点、切换议程或要求推进。</p>
        </div>
        <div className="simulationGrid">
          <article className="simulationUser">
            <span>相邻两轮</span>
            <blockquote>AI：“反复检查会暂时带来掌控感。”<br />用户：“是的。”</blockquote>
          </article>
          <article>
            <span>单对话上下文</span>
            <dl>
              <div><dt>当前话题</dt><dd>反复检查与掌控感</dd></div>
              <div><dt>用户关系</dt><dd>由咨询师结合相邻对话理解</dd></div>
              <div><dt>新增事实</dt><dd>无</dd></div>
              <div><dt>开放线索</dt><dd>不由肯定词自动建立</dd></div>
              <div><dt>结束请求</dt><dd>无</dd></div>
            </dl>
          </article>
          <article>
            <span>自主咨询师</span>
            <strong>结合既有上下文自主续接</strong>
            <p>低信息回复不建立新的事实任务；咨询师可以停留、连接、澄清或自然提问，不被压缩成固定动作。</p>
          </article>
          <article>
            <span>即时硬护栏</span>
            <strong>只检查真正不能越过的边界</strong>
            <p>校验证据、用户暂停或拒绝、领域边界、工具协议与安全约束，不按关键词改写风格。</p>
          </article>
          <article className="simulationReply">
            <span>用户先看到的回复</span>
            <p>这种办法短期恢复了掌控，但也可能把原本要做的事不断往后推。</p>
            <p>它最先挤掉的通常是哪件事？</p>
          </article>
          <article className="simulationOutcome">
            <span>后台督查</span>
            <strong>审阅主动性，但不改写本轮</strong>
            <p>若连续赞同后咨询师仍只复述，督查把停滞记录为质量问题，供绩效与人工复核使用。</p>
          </article>
        </div>
      </section>

      <section className="architectureBand">
        <div className="architectureSectionTitle">
          <span>Move Library</span>
          <h2>咨询师可组合的言语行为工具箱</h2>
          <p>每轮可以有一个主要意图，但共情、观察、观点、挑战与自然问题可以组合；动作库提供能力，不充当逐句脚本。</p>
        </div>
        <div className="moveMatrix">
          {moves.map(([id, move]) => (
            <article key={id}>
              <code>{id}</code>
              <h3>{move.label}</h3>
              <p>{move.purpose}</p>
              <small>{move.questionPolicy}</small>
            </article>
          ))}
        </div>
      </section>

      <section className="architectureBand knowledgeExtension">
        <div className="architectureSectionTitle">
          <span>Knowledge Extension</span>
          <h2>专业资料如何进入系统</h2>
          <p>原始资料不直接塞进提示词，而是先转成有来源、适用条件和反例的规则，再进入案例测试。</p>
        </div>
        <div className="knowledgeFlow">
          <div><b>专业原文</b><span>论文、手册、逐字稿、专家示范</span></div>
          <i>→</i>
          <div><b>来源卡片</b><span>观点、出处、适用范围、禁忌</span></div>
          <i>→</i>
          <div><b>规则编译</b><span>观察信号、动作条件、表达边界</span></div>
          <i>→</i>
          <div><b>案例评估</b><span>应答、误答、修复与回归测试</span></div>
          <i>→</i>
          <div><b>版本发布</b><span>更新规则库，不改动用户证据</span></div>
        </div>
        <div className="sourceSlots">
          {dialogueKnowledge.professionalSourceSlots.map((slot) => (
            <article key={slot.id}>
              <header><code>{slot.id}</code><span>{slot.status}</span></header>
              <h3>{slot.label}</h3>
              <p>{slot.accepts}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="architectureBand formulationMap">
        <div className="architectureSectionTitle">
          <span>Summary Formulation</span>
          <h2>总结不是复述，而是受证据约束的心理结构</h2>
        </div>
        <ol>
          {dialogueKnowledge.formulation.sequence.map((step, index) => (
            <li key={step}><b>{String(index + 1).padStart(2, "0")}</b><span>{step.replaceAll("_", " ")}</span></li>
          ))}
        </ol>
        <div className="evidenceLevels">
          {Object.entries(dialogueKnowledge.formulation.evidenceLevels).map(([level, description]) => (
            <article key={level}><code>{level}</code><p>{description}</p></article>
          ))}
        </div>
      </section>
    </main>
  );
}
