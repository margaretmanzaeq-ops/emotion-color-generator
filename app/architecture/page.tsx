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
    role: "输入层",
    title: "用户表达",
    items: ["内容：发生了什么", "过程：愿意投入多少", "关系：谁来承担推进", "边界：拒绝问题还是结束会话"],
    output: "本轮原话 + 历史上下文",
  },
  {
    index: "02",
    role: "分析层",
    title: "观察者",
    items: ["只登记用户证据", "分析会话过程信号", "检索理论候选编码", "形成可撤回的心理假设"],
    output: "TurnObservation",
  },
  {
    index: "03",
    role: "决策层",
    title: "对话调度器",
    items: ["结合边界与回答负担", "每轮只选一个交流动作", "控制连续提问预算", "阻止封闭式错误回复"],
    output: "DialoguePlan",
  },
  {
    index: "04",
    role: "表达层",
    title: "对话者",
    items: ["先回应具体内容", "执行唯一交流动作", "用自然短消息表达", "提出理解但不替用户确认"],
    output: "2-4 条自然消息",
  },
  {
    index: "05",
    role: "反馈层",
    title: "用户校准",
    items: ["确认：假设升级", "部分同意：继续修正", "否认：撤回旧理解", "拒绝：建立最小范围边界"],
    output: "下一轮可靠证据",
  },
];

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
        <Link href="/">返回对话</Link>
      </header>

      <ArchitectureWorkbench />

      <section className="architectureBand architectureOverview">
        <div className="architectureSectionTitle">
          <span>System Flow</span>
          <h2>从用户原话到下一轮回应</h2>
          <p>观察者提供建议，调度器决定动作，对话者负责关系与表达。AI 的回复不会反向污染用户证据。</p>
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
          <span>用户校准</span>
          <i aria-hidden="true" />
          <strong>只把用户确认、否认和新原话送回观察者</strong>
        </div>
      </section>

      <section className="architectureBand inferenceDemo">
        <div className="architectureSectionTitle">
          <span>Turn Simulation</span>
          <h2>“太麻烦了”之后如何继续</h2>
          <p>这不是暂停，而是一个关于回答负担和对话责任的过程信号。</p>
        </div>
        <div className="simulationGrid">
          <article className="simulationUser">
            <span>用户</span>
            <blockquote>“这些我不想说，太麻烦了。”</blockquote>
          </article>
          <article>
            <span>观察者</span>
            <dl>
              <div><dt>会话</dt><dd>继续</dd></div>
              <div><dt>边界</dt><dd>当前问题</dd></div>
              <div><dt>负担</dt><dd>高</dd></div>
              <div><dt>主动权</dt><dd>交给 AI</dd></div>
              <div><dt>编码</dt><dd>不因拒绝而新增</dd></div>
            </dl>
          </article>
          <article>
            <span>调度器</span>
            <strong>降低负担并转向</strong>
            <p>停止原问法，由 AI 先贡献一段基于已有证据的暂时理解。</p>
          </article>
          <article className="simulationReply">
            <span>对话者</span>
            <p>那部分不再让你细拆。刚才的问法把组织信息的工作都推给了你。</p>
            <p>我先从已经说过的内容里找共同点，你只需要判断像不像。</p>
          </article>
          <article className="simulationUser">
            <span>下一轮</span>
            <blockquote>“然后呢？”</blockquote>
          </article>
          <article className="simulationOutcome">
            <span>系统动作</span>
            <strong>连接线索或提出一层假设</strong>
            <p>禁止反问“你想聊什么”，禁止“那就停在这里”。</p>
          </article>
        </div>
      </section>

      <section className="architectureBand">
        <div className="architectureSectionTitle">
          <span>Move Library</span>
          <h2>调度器每轮只能选择一个动作</h2>
          <p>问题不是默认动作。提问、反映、连接与假设会根据负担和对话动力交替出现。</p>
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
