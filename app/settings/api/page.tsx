"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type AgentId = "consultant" | "worksheet" | "supervision" | "atmosphere";

type RuntimeAgent = {
  configured: boolean;
  enabled: boolean;
  provider: string;
  model: string;
  endpoint: string;
  source: "local_file" | "environment" | "none";
  availability?: "server" | "local_only";
};

type AgentRuntime = {
  checkedAt: string;
  execution: string;
  agents: Record<AgentId, RuntimeAgent>;
  services: { imageGeneration: RuntimeAgent };
};

const agentDefinitions: Array<{
  id: AgentId;
  index: string;
  name: string;
  role: string;
  task: string;
  input: string;
  output: string;
  relations: string[];
}> = [
  {
    id: "consultant",
    index: "01",
    name: "咨询师 Agent",
    role: "主链 · 面向用户",
    task: "理解当前表达、维持对话连续性、处理词条质疑，并在证据充分时调用画布工具。",
    input: "用户消息、当前对话上下文、旧画布、督察约束",
    output: "自然语言回应、工具调用、画布整理请求",
    relations: ["读取调查工作表的证据快照", "接受督察 Agent 的当轮约束", "触发画布与意象图工具链"],
  },
  {
    id: "worksheet",
    index: "02",
    name: "调查工作表 Agent",
    role: "后台旁路 · 不直接回复",
    task: "把用户原话整理为可核验的证据、未知项和候选编码，只向主链提供结构化快照。",
    input: "最近两轮用户证据、六层理论本体",
    output: "证据快照、候选编码、待澄清缺口",
    relations: ["向咨询师 Agent 提供候选", "向正式画布审计交接证据", "不读取其他对话"],
  },
  {
    id: "supervision",
    index: "03",
    name: "督察 Agent",
    role: "质量旁路 · 独立审阅",
    task: "按轮次与风险事件检查连续性、主动权、证据边界、风格和安全，不直接替咨询师作答。",
    input: "阶段性对话检查点、关系状态、风险信号",
    output: "当轮硬约束、质量告警、继续或暂停建议",
    relations: ["约束咨询师 Agent 的下一轮", "纠正或拒绝时即时介入", "结果写入运行账本"],
  },
  {
    id: "atmosphere",
    index: "04",
    name: "氛围观察 Agent",
    role: "只读旁路 · 环境反馈",
    task: "从用户证据识别低风险氛围信号，驱动界面色彩与动势，不参与正式情绪编码。",
    input: "用户原话、已验证的氛围码本候选",
    output: "颜色、亮度、动势、密度等环境参数",
    relations: ["与主对话 Agent 隔离运行", "只影响前端环境表现", "不能修改画布或用户证据"],
  },
];

function providerLabel(provider: string) {
  if (/tokenhub/i.test(provider)) return "腾讯 TokenHub";
  if (/deepseek/i.test(provider)) return "DeepSeek";
  if (/openai/i.test(provider)) return "OpenAI 兼容服务";
  return provider || "未指定服务商";
}

function sourceLabel(source: RuntimeAgent["source"]) {
  if (source === "local_file") return "本地项目配置";
  if (source === "environment") return "线上服务端环境";
  return "未配置";
}

function RuntimeStatus({ agent }: { agent?: RuntimeAgent }) {
  if (!agent) return <span className="agentConnection agentConnectionLoading">读取中</span>;
  if (agent.availability === "local_only") return <span className="agentConnection agentConnectionPaused">本地能力 · 线上未开放</span>;
  if (agent.configured && agent.enabled) return <span className="agentConnection agentConnectionReady">已接入</span>;
  if (agent.configured) return <span className="agentConnection agentConnectionPaused">已配置 · 当前关闭</span>;
  return <span className="agentConnection agentConnectionMissing">未配置</span>;
}

export default function AgentRuntimePage() {
  const [runtime, setRuntime] = useState<AgentRuntime | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadRuntime() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/agent-runtime", { cache: "no-store" });
      const body = await response.json().catch(() => ({})) as AgentRuntime & { error?: string };
      if (!response.ok || !body.agents) throw new Error(body.error || "暂时无法读取 Agent 运行状态");
      setRuntime(body);
    } catch (runtimeError) {
      setError(runtimeError instanceof Error ? runtimeError.message : "暂时无法读取 Agent 运行状态");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadRuntime(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <main className="apiSettingsPage agentRuntimePage">
      <header className="apiSettingsHeader agentRuntimeHeader">
        <div>
          <p className="eyebrow">Reviewer view · Agent system</p>
          <div className="reviewOnlyBadge">评审只读视图</div>
          <h1>Agent 运行架构</h1>
          <p>这里展示每个 Agent 的任务、协作边界和所连接的模型。所有模型调用都在网站服务端执行，浏览器不持有 API Key，也不提供配置修改入口。</p>
        </div>
        <nav aria-label="评审资料导航">
          <Link href="/">返回对话 Demo</Link>
          <Link href="/theory">查看理论与编码</Link>
          <Link href="/architecture">查看 Agent 系统架构</Link>
          <Link href="/prd">查看 Agent PRD</Link>
        </nav>
      </header>

      <section className="agentRuntimeSummary" aria-label="Agent 系统摘要">
        <div><span>运行位置</span><strong>网站服务端</strong><small>Cloudflare Worker 内执行</small></div>
        <div><span>主对话链</span><strong>1 个</strong><small>直接与评委交互</small></div>
        <div><span>独立旁路</span><strong>3 个</strong><small>证据、督察与氛围</small></div>
        <div><span>配置权限</span><strong>只读</strong><small>密钥不会进入浏览器</small></div>
      </section>

      <section className="agentRelationSection" aria-labelledby="agent-relation-title">
        <div className="agentSectionHeading">
          <div><p className="eyebrow">Collaboration map</p><h2 id="agent-relation-title">Agent 之间如何协作</h2></div>
          <span>主链负责回应，旁路只提供约束或环境信号</span>
        </div>
        <div className="agentRelationMap" role="img" aria-label="用户进入咨询师 Agent，调查工作表与督察 Agent 向咨询师提供证据和约束，氛围观察 Agent 独立驱动界面环境">
          <div className="relationMainline">
            <span className="relationEndpoint">用户原话</span><i aria-hidden="true">→</i><strong>咨询师 Agent</strong><i aria-hidden="true">→</i><span className="relationEndpoint">回应 · 画布</span>
          </div>
          <div className="relationSidecars">
            <article><span>调查工作表 Agent</span><i>证据快照 → 主链</i></article>
            <article><span>督察 Agent</span><i>质量约束 → 主链</i></article>
            <article><span>氛围观察 Agent</span><i>环境参数 → 前端</i></article>
          </div>
        </div>
      </section>

      <section className="agentRuntimeCards" aria-label="四个 Agent 的任务与连接情况">
        {agentDefinitions.map((definition) => {
          const agent = runtime?.agents[definition.id];
          return (
            <article className="agentRuntimeCard" key={definition.id}>
              <header>
                <span>{definition.index}</span>
                <div><small>{definition.role}</small><h2>{definition.name}</h2></div>
                <RuntimeStatus agent={agent} />
              </header>
              <p>{definition.task}</p>
              <dl>
                <div><dt>输入</dt><dd>{definition.input}</dd></div>
                <div><dt>输出</dt><dd>{definition.output}</dd></div>
                <div><dt>连接模型</dt><dd>{agent?.model || (loading ? "正在读取…" : "未配置")}</dd></div>
                <div><dt>模型服务</dt><dd>{agent ? providerLabel(agent.provider) : "正在读取…"}</dd></div>
                <div><dt>运行配置</dt><dd>{agent ? sourceLabel(agent.source) : "正在读取…"}</dd></div>
                <div><dt>服务地址</dt><dd>{agent?.endpoint || "—"}</dd></div>
              </dl>
              <div className="agentRelations">
                <strong>与其它 Agent 的关联</strong>
                <ul>{definition.relations.map((relation) => <li key={relation}>{relation}</li>)}</ul>
              </div>
            </article>
          );
        })}
      </section>

      <section className="agentServiceBand" aria-label="辅助模型服务">
        <div>
          <p className="eyebrow">Connected service</p>
          <h2>混元意象图服务</h2>
          <p>它不是对话 Agent，只接收已经确认的画布编码，在服务端生成意象图，不读取自由对话提示词。</p>
        </div>
        <dl>
          <div><dt>模型</dt><dd>{runtime?.services.imageGeneration.model || "hy-image-v3"}</dd></div>
          <div><dt>服务商</dt><dd>{providerLabel(runtime?.services.imageGeneration.provider || "tokenhub")}</dd></div>
          <div><dt>状态</dt><dd><RuntimeStatus agent={runtime?.services.imageGeneration} /></dd></div>
        </dl>
      </section>

      <footer className="agentRuntimeFooter">
        <p>{error || "页面只读取脱敏后的运行状态；模型密钥、完整请求与用户对话都不会在这里公开。"}</p>
        <button type="button" disabled={loading} onClick={() => void loadRuntime()}>{loading ? "正在读取状态…" : "刷新运行状态"}</button>
      </footer>
    </main>
  );
}
