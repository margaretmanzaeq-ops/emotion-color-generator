import type { Metadata } from "next";
import Link from "next/link";
import { requestOrigin } from "@/lib/request-origin";
import styles from "./prd-workbench.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    title: "MoodLens Agent 产品需求与验证合同",
    description: "面向招聘评审的 MoodLens Agent PRD 只读评审稿，覆盖产品判断、Agent Harness、画布可靠性、数据边界与验证证据。",
    openGraph: {
      title: "MoodLens Agent 产品需求与验证合同",
      description: "请评审查阅产品目标、四个逻辑 Agent 的协作合同、确定性收敛策略与 163 项自动化验证。",
      images: [{ url: `${origin}/og.png`, width: 1536, height: 805, alt: "MoodLens Agent 产品需求与验证合同" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MoodLens Agent 产品需求与验证合同",
      description: "MoodLens AI 招聘作品评审稿：产品判断、运行编排、风险边界与验证证据。",
      images: [`${origin}/og.png`],
    },
  };
}

const chapters = [
  ["01", "产品定义", "product"],
  ["02", "范围与决策", "scope"],
  ["03", "Agent 运行合同", "agents"],
  ["04", "核心用户旅程", "journey"],
  ["05", "画布可靠性", "canvas"],
  ["06", "对话体验合同", "dialogue"],
  ["07", "数据与运行边界", "data"],
  ["08", "验证与评审结论", "evidence"],
] as const;

const agentRoles = [
  { index: "A1", name: "咨询师 Agent", trigger: "每个有效用户轮", task: "理解当前表达，选择回应动作，维护自然对话；在整理条件成立时发起画布交接。", output: "唯一的用户可见对话回复；整理轮可提交画布提案。", boundary: "不能直接写入最终事实，不能跨会话读取，不能替用户诊断或决策。" },
  { index: "A2", name: "调查工作表 Agent", trigger: "咨询师回复前，每轮同步运行", task: "把用户证据整理成事件、体验、意义、开放问题和完成度，给主 Agent 提供结构化工作记忆。", output: "版本化 worksheet revision；不直接面向用户说话。", boundary: "不生成建议，不提交画布，不改变督察的调度关系。" },
  { index: "A3", name: "督察 Agent", trigger: "含混边界同步请示；三轮、风险与质量事件异步审阅", task: "检查连续性、用户主动权、证据忠实、安全、追问负担和会话收敛。", output: "短期 checkpoint、下一轮约束；仅安全接管时用户可见。", boundary: "不改写已发送回复，不替用户改画布，不与咨询师争夺回复权。" },
  { index: "A4", name: "氛围观察 Agent", trigger: "普通轮、画布提交与会话结束后的异步旁路", task: "观察对话节奏、关系压力和互动氛围，形成独立环境状态。", output: "atmosphere event 与可视氛围状态；不阻塞前台回复。", boundary: "不把互动压力写成心理事实，不进入画布事实层。" },
] as const;

const conversationSteps = [
  ["01", "接收", "用户输入进入 conversationId 隔离的单线程轮次。"],
  ["02", "预检", "命令路由与安全硬门先于任何生成模型调用。"],
  ["03", "工作表", "调查工作表 Agent 更新本轮证据与未决问题。"],
  ["04", "边界", "Harness 判断是否需要督察同步请示，并确定可用工具与预算。"],
  ["05", "回应", "咨询师 Agent 贡献一项具体理解，最多提出一个高负担问题。"],
  ["06", "观察", "氛围观察与事后督察进入异步旁路，不延迟已生成回复。"],
  ["07", "收敛", "工作表就绪、轮次负担与对话稳定信号共同触发 closure_offer。"],
  ["08", "确认", "用户选择继续或整理；确认后才更新画布，结束仍由用户控制。"],
] as const;

export default function PrdPage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>MoodLens · Agent Product Requirements</p>
          <div className={styles.reviewBadge}><span />评审阅览稿 · 2026.08.23 · 只读</div>
          <h1>Agent 产品需求与验证合同</h1>
          <p className={styles.lead}>这份页面用于说明我如何把一个情绪澄清想法转化为可运行、可约束、可验证的 Agent 产品。请评委重点检查产品问题是否成立、Agent 自治边界是否清楚、异常路径是否可恢复，以及证据能否支持当前结论。</p>
        </div>
        <nav aria-label="产品评审资料导航">
          <Link href="/">体验对话 Demo</Link><Link href="/architecture">系统架构</Link><Link href="/runtime-log">运行日志</Link><Link href="/evidence">评审证据</Link><Link href="/theory">理论与编码</Link><a href="/templates/moodlens-ai-agent-prd-v1.json" download>下载结构化附件</a>
        </nav>
      </header>

      <section className={styles.metrics} aria-label="当前产品事实">
        <div><span>核心用户任务</span><strong>1</strong><small>梳理一件具体经历</small></div><div><span>逻辑 Agent 角色</span><strong>4</strong><small>独立合同与调度边界</small></div><div><span>函数工具合同</span><strong>12</strong><small>服务端验证与权限控制</small></div><div><span>理论本体条目</span><strong>173</strong><small>六层共享语义源</small></div><div><span>自动化测试</span><strong>163</strong><small>22 项 TS · 141 项 Node</small></div>
      </section>

      <section className={styles.reviewBrief} aria-label="评审提示">
        <div><span>REVIEW QUESTION 01</span><strong>用户价值</strong><p>低负担澄清能否补足自由日记与通用聊天之间的空白？</p></div><div><span>REVIEW QUESTION 02</span><strong>系统可控</strong><p>模型提案、确定性 Harness 和用户确认三层权责是否清楚？</p></div><div><span>REVIEW QUESTION 03</span><strong>实现可信</strong><p>每项产品声明是否能在架构、运行日志或自动化验证中找到证据？</p></div><div><span>REVIEW QUESTION 04</span><strong>边界诚实</strong><p>当前 Demo 的数据、知识审核和模型能力限制是否被准确披露？</p></div>
      </section>

      <div className={styles.reviewLayout}>
        <aside className={styles.contents} aria-label="评审稿目录">
          <div><span>REVIEW COPY</span><strong>阅读目录</strong><p>页面为发布快照，不接受在线编辑。</p></div>
          <nav>{chapters.map(([index, label, id]) => <a href={`#${id}`} key={id}><span>{index}</span>{label}</a>)}</nav>
          <section><span>当前结论</span><strong>具备公开 Demo 评审条件</strong><p>工程合同已形成，用户价值和专业规则批准仍需后续验证。</p></section>
        </aside>

        <article className={styles.document}>
          <section className={styles.chapter} id="product">
            <header><span>01 · PRODUCT DEFINITION</span><h2>产品定义</h2><p>先说清用户问题，再判断哪些环节值得交给 Agent。</p></header>
            <div className={styles.statement}><small>一句话产品定义</small><p>面向希望把一件具体经历与当下感受说清楚的成年用户，MoodLens 通过受限、可校准、以用户原话为证据的多轮协作，形成一份由用户拥有并可修改的情绪结构记录。</p></div>
            <div className={styles.threeColumns}><section><span>01</span><h3>问题</h3><p>用户常从“很乱、很重、说不清”开始。自由日记的组织成本高，通用模型又容易补写原因、过度顺从或抢走解释权。</p></section><section><span>02</span><h3>目标用户</h3><p>18 岁以上、围绕一件具体事件进行自我整理的人。即时危机、临床诊断、治疗建议和替用户处理现实事务均超出产品范围。</p></section><section><span>03</span><h3>核心任务</h3><p>逐步分清“发生了什么、我如何体验、它对我意味着什么、我想保护什么”，同时保留否认、修改、暂停和结束的权利。</p></section></div>
            <div className={styles.contractGrid}><section><h3>北极星指标</h3><strong>有效澄清完成率</strong><p>用户保存至少一个具体情境和一项确认的体验或意义，并认可整理结果或完成一次有效纠正。</p></section><section><h3>反指标</h3><strong>回答负担与越权</strong><p>连续追问、纠正后复述旧判断、无证据因果、越权写入和跨会话读取均属于产品失败。</p></section></div>
          </section>

          <section className={styles.chapter} id="scope">
            <header><span>02 · SCOPE & DECISIONS</span><h2>范围与产品决策</h2><p>当前范围围绕验证核心价值收敛，避免用功能数量掩盖问题证据。</p></header>
            <div className={styles.scopeGrid}><section data-tone="current"><small>当前实现</small><h3>公开评审 Demo</h3><ul><li>中文核心对话入口</li><li>四个逻辑 Agent 的确定性 Harness</li><li>调查工作表、六层画布与用户确认</li><li>本机独立会话、导出与删除</li><li>运行日志、架构审计和评审证据页</li></ul></section><section data-tone="boundary"><small>明确边界</small><h3>当前不承诺</h3><ul><li>心理诊断、治疗或危机服务</li><li>账号体系、云端会话数据库与跨设备同步</li><li>跨会话长期画像和向量知识库</li><li>外部发送、预约、购买或联系他人的行动工具</li><li>把六层填满作为会话完成条件</li></ul></section><section data-tone="future"><small>后续演进</small><h3>证据驱动路线</h3><ul><li>先完成目标用户研究与盲评基线</li><li>专业知识卡经统一审核后按最小集放行</li><li>独立评审云端 Repository、隐私同意与同步</li><li>按真实失败分布决定模型、队列与重试策略</li><li>任何新 Agent 需通过职责独立性与收益证明</li></ul></section></div>
            <div className={styles.decisionNote}><strong>关键产品判断</strong><p>系统级路线采用确定性 Multi-Agent Harness。局部模型路径可以使用有上限的 Tool Loop；API 仅是调用接口，Agent 身份由独立目标、提示合同、工具权限、输出 Schema、状态边界和调度策略共同定义。</p></div>
          </section>

          <section className={styles.chapter} id="agents">
            <header><span>03 · AGENT OPERATING CONTRACT</span><h2>Agent 运行合同</h2><p>四个逻辑角色各自承担可测试的目标；只有咨询师拥有普通用户回复权。</p></header>
            <div className={styles.roleGrid}>{agentRoles.map((role) => <section key={role.index}><header><span>{role.index}</span><h3>{role.name}</h3></header><dl><div><dt>触发</dt><dd>{role.trigger}</dd></div><div><dt>任务</dt><dd>{role.task}</dd></div><div><dt>输出</dt><dd>{role.output}</dd></div><div><dt>边界</dt><dd>{role.boundary}</dd></div></dl></section>)}</div>
            <div className={styles.harnessStrip}><div><span>确定性入口</span><strong>命令 / 安全 / 会话隔离</strong></div><i>→</i><div><span>同步主链</span><strong>工作表 → 咨询师</strong></div><i>→</i><div><span>条件工具链</span><strong>检索 / 选码 / 总结</strong></div><i>→</i><div><span>用户控制</span><strong>继续 / 修改 / 提交画布</strong></div></div>
            <p className={styles.auditLine}>架构保持不变：本轮 PRD 更新只同步最新运行合同与验证证据，没有新增 Agent、服务、工具或耦合关系。</p>
          </section>

          <section className={styles.chapter} id="journey">
            <header><span>04 · CORE USER JOURNEY</span><h2>核心用户旅程</h2><p>普通轮、收敛交接与用户确认由同一条可追踪时序串联。</p></header>
            <ol className={styles.timeline}>{conversationSteps.map(([index, title, description]) => <li key={index}><b>{index}</b><div><strong>{title}</strong><p>{description}</p></div></li>)}</ol>
            <div className={styles.closurePanel}><header><span>DETERMINISTIC CLOSURE HANDOFF</span><h3>统一的 closure_offer</h3></header><div><section><b>工作表就绪</b><p>已有可用调查工作表，证据足以形成阶段整理。</p></section><i>+</i><section><b>轮次负担</b><p>达到六轮、重复追问或用户表现出低带宽与过载。</p></section><i>+</i><section><b>对话稳定</b><p>理解接近收敛、命题可验证，或工作表连续保持稳定。</p></section><i>→</i><section data-result><b>closure_offer</b><p>统一呈现“继续讨论 / 整理画布”的用户选择。</p></section></div><p>纠正、暂停、跳过话题、正在提交画布或用户询问画布机制时暂不发起交接；系统始终等待用户选择。</p></div>
          </section>

          <section className={styles.chapter} id="canvas">
            <header><span>05 · CANVAS RELIABILITY</span><h2>画布调用与协议收敛</h2><p>模型网关的结构化工具输出具有非确定性，可靠性由多级协议恢复与保守写入共同保证。</p></header>
            <div className={styles.recoveryFlow}><section><span>01</span><h3>聚焦工具合同</h3><p><code>select_theory_codes</code> 只接收 decisions 与可选 note，减少结构化输出负担。</p></section><section><span>02</span><h3>低随机度重试</h3><p>固定工具选择，先以 0.1、再以 0 的温度尝试原生函数调用。</p></section><section><span>03</span><h3>兼容输出通道</h3><p>原生工具编解码失败时，第三次尝试允许模型在内容通道返回同一 JSON 合同。</p></section><section><span>04</span><h3>Harness 保守收敛</h3><p>协议仍失败时，仅接纳用户原话中逐字出现且唯一匹配的候选，并执行用户明确要求的删除。</p></section><section><span>05</span><h3>安全部分结果</h3><p>不确定项保持空白，旧画布继续有效；同一请求仍可进入总结与确认流程。</p></section></div>
            <div className={styles.guardrailGrid}><section><strong>允许确定性恢复</strong><p>缺失工具调用、参数 JSON 损坏、空对象、截断等传输协议问题。</p></section><section><strong>继续阻断</strong><p>模型成功返回却没有任何语义决定、证据冲突或候选无法区分等内容问题。</p></section><section><strong>提交所有权</strong><p>咨询师负责发起整理，Harness 负责校验与恢复，用户负责最终确认；角色所有权没有变化。</p></section></div>
          </section>

          <section className={styles.chapter} id="dialogue">
            <header><span>06 · CONVERSATION EXPERIENCE</span><h2>对话体验合同</h2><p>自然度被定义为可测试的行为约束，避免只依赖“更像人”的主观要求。</p></header>
            <div className={styles.dialogueRules}><section><span>DO 01</span><h3>先贡献，再提问</h3><p>每轮先给出一项具体承接或区分；高认知负担问题最多一个，低带宽时可以不提问。</p></section><section><span>DO 02</span><h3>开放式探索</h3><p>避免强制二选一。问题允许多种解释、混合体验、暂时说不清与用户自定义表达。</p></section><section><span>DO 03</span><h3>纠正后收窄</h3><p>用户修改某个词条时，只处理发生分歧的部分；撤下相关暂定编码，禁止沿旧判断继续扩写。</p></section><section><span>DO 04</span><h3>禁止纠正式二分句型</h3><p>咨询师所有用户可见输出均遵守这一强约束，覆盖回应、问题、总结、画布说明与降级文案。</p></section><section><span>DO 05</span><h3>主动提出收敛选择</h3><p>条件成熟时由系统呈现继续讨论与整理画布，减少用户记忆命令和主动打断的负担。</p></section><section><span>DO 06</span><h3>六层允许缺失</h3><p>本体提供观察镜头，不构成问卷顺序；阶段整理可以只包含一到两个有证据的编码。</p></section></div>
          </section>

          <section className={styles.chapter} id="data">
            <header><span>07 · DATA & RUNTIME BOUNDARY</span><h2>数据、运行与知识边界</h2><p>公开 Demo 的边界被写入产品声明，避免把演示能力包装成生产基础设施。</p></header>
            <div className={styles.boundaryTable}><header><span>对象</span><span>当前实现</span><span>产品含义</span><span>明确限制</span></header><div><strong>Agent 运行</strong><span>站点服务端 API Route / Worker 调用外部模型网关</span><span>密钥留在服务端，浏览器只接收业务响应</span><span>模型供应商仍参与本轮数据处理</span></div><div><strong>会话与画布</strong><span>浏览器 localStorage</span><span>同一设备、同一浏览器内保留独立对话</span><span>无账号、无跨设备同步、清缓存可能丢失</span></div><div><strong>运行日志与图片</strong><span>浏览器 IndexedDB / 本机导出</span><span>支持开发复盘与评估证据</span><span>当前无后端监控库，不记录模型隐藏思维</span></div><div><strong>理论本体</strong><span>173 个版本化条目，本地确定性检索</span><span>限制候选范围，支持定义与边界核对</span><span>检索排名不等同于理论结论</span></div><div><strong>专业知识卡</strong><span>7 个来源、83 张卡片、72 个案例，批准规则为 0</span><span>作为离线审核资产保留</span><span>当前不注入运行时，不宣称已驱动对话</span></div><div><strong>生图能力</strong><span>混元生图与受控 Prompt Builder</span><span>从用户确认的正式编码生成意象图</span><span>公共站仅展示设计与状态，生成接口限本地</span></div></div>
          </section>

          <section className={styles.chapter} id="evidence">
            <header><span>08 · VERIFICATION & REVIEW CONCLUSION</span><h2>验证证据与评审结论</h2><p>自动化验证说明系统合同可重复，真实用户价值仍需独立研究。</p></header>
            <div className={styles.evidenceGrid}><section><span>CONTRACT TESTS</span><strong>163</strong><p>22 项 TypeScript 与 141 项 Node 测试，覆盖 Agent 路由、工具协议、会话状态、知识边界、画布收敛、构建和评审页面。</p><Link href="/evidence">查看证据账本</Link></section><section><span>RUNTIME TRACE</span><strong>可导出</strong><p>运行日志按 Agent、Harness、工具、状态和降级阶段记录实际行动，可用于失败定位、回归样本沉淀和后续绩效评估设计。</p><Link href="/runtime-log">查看运行日志</Link></section><section><span>ARCHITECTURE AUDIT</span><strong>33</strong><p>33 个真实装置已按 Agent、Harness、工具、状态、治理和基础设施分类，并展示直接耦合、输入输出与实现依据。</p><Link href="/architecture">查看系统架构</Link></section></div>
            <div className={styles.releaseGrid}><section><span>当前已成立</span><ul><li>核心对话、工作表、督察、氛围与画布链路已接入</li><li>画布协议失败可在同一请求内保守恢复</li><li>收敛交接由统一、确定性的 closure_offer 触发</li><li>数据隔离、工具权限与知识审核边界可验证</li></ul></section><section><span>仍需验证</span><ul><li>至少 15 名目标用户的问题与任务研究</li><li>中文自然度、帮助性和纠正承接的双人盲评</li><li>83 张知识卡的统一专业审核与最小放行集</li><li>真实模型的成本、延迟和长期协议稳定性</li></ul></section><section><span>发布阻断线</span><ul><li>越权写入与跨会话泄露必须为 0</li><li>安全阻断、候选白名单和用户确认不可绕过</li><li>无证据诊断、因果与事实补写必须为 0</li><li>任一阻断项失败都不能由均值掩盖</li></ul></section></div>
            <div className={styles.finalDecision}><span>PRODUCT REVIEW POSITION</span><div><h3>当前适合作为招聘评审 Demo</h3><p>它已经能够展示从问题定义、理论建构、Agent 分工、确定性编排到验证闭环的完整产品思路。若进入真实用户阶段，下一项投入应优先用于用户研究、人工盲评和专业规则审核。</p></div></div>
          </section>
        </article>
      </div>

      <footer className={styles.footer}><div><strong>MoodLens Agent PRD · 评审阅览稿</strong><p>本页只陈列当前实现、验证证据与已知边界；工作草稿、编辑器和本机修订状态已从评审入口移除。</p></div><nav><Link href="/">开始体验</Link><Link href="/architecture">核对架构</Link><Link href="/evidence">核对证据</Link></nav></footer>
    </main>
  );
}
