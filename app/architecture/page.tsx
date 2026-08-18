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
    role: "运行时",
    title: "统一接收与记账",
    items: ["按 conversationId 隔离", "构建单对话上下文", "写入 pending 调试记录", "生成稳定 turnId"],
    output: "Runtime Turn",
  },
  {
    index: "02",
    role: "前置门",
    title: "安全与材料分流",
    items: ["同步预检即时危险", "区分情绪、关系与事务", "角色内容独立处理", "决定是否允许编码"],
    output: "Route + Safety State",
  },
  {
    index: "03",
    role: "咨询师",
    title: "自主对话与证据编码",
    items: ["确认体验但不站队", "组合观察、观点和推进", "仅使用用户当前证据", "按轮次预算调用工具"],
    output: "Consultant Response",
  },
  {
    index: "04",
    role: "响应层",
    title: "先显示并保存",
    items: ["默认一至三个短段落", "保存消息与状态", "完成咨询师日志", "不等待后台督查"],
    output: "Visible Reply",
  },
  {
    index: "05",
    role: "调度层",
    title: "督查频率判断",
    items: ["默认每轮一次", "支持 1–20 轮间隔", "阶段与最终总结强制审阅", "失败轮次不计数"],
    output: "Schedule Decision",
  },
  {
    index: "06",
    role: "督查",
    title: "后台审阅实际交流",
    items: ["维护语义线程与多话题议程", "检查目标偏离与关系共谋", "检查安全遗漏和编码越界", "给出下一轮可选建议"],
    output: "Supervision Checkpoint",
  },
  {
    index: "07",
    role: "检查点",
    title: "只在下一轮生效",
    items: ["按对话和轮次单调合并", "迟到旧结果标记 stale", "同步同一条调试记录", "不撤回已发送回复"],
    output: "Next-turn Brief",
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
        <nav aria-label="架构工具台入口">
          <Link href="/prd">Agent PRD</Link>
          <Link href="/debug">调试日志</Link>
          <Link href="/">返回对话</Link>
        </nav>
      </header>

      <ArchitectureWorkbench />

      <section className="architectureBand architectureOverview">
        <div className="architectureSectionTitle">
          <span>System Flow</span>
          <h2>从用户原话到下一轮回应</h2>
          <p>运行时先做同步安全与材料分流；咨询师再依据当前单对话上下文自主回应，用户先看到结果，督查随后在后台审阅已发生的交流，检查点只影响下一轮。</p>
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
          <p>“是的”仍由咨询师结合上文自然理解；它可以承接、补充观点并继续推进，不触发专用模板或机械收尾。</p>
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
              <div><dt>用户关系</dt><dd>赞同上一条具体观察</dd></div>
              <div><dt>新增事实</dt><dd>无</dd></div>
              <div><dt>开放线索</dt><dd>检查带来的实际代价</dd></div>
              <div><dt>结束请求</dt><dd>无</dd></div>
            </dl>
          </article>
          <article>
            <span>自主咨询师</span>
            <strong>承接赞同，同时带来新的观察</strong>
            <p>可在一轮中组合具体共情、观点和自然问题，不必被压缩成一个固定动作。</p>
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
            <p>若连续赞同后咨询师仍只复述，督查把停滞和可选方向写入下一轮检查点。</p>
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
