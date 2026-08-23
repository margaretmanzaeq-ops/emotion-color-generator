import type { Metadata } from "next";
import Link from "next/link";
import ArchitectureWorkbench from "./workbench";
import styles from "./architecture.module.css";
import { requestOrigin } from "@/lib/request-origin";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    title: "MoodLens Agent 系统架构与运行编排",
    description: "基于真实代码审计的四个逻辑 Agent 角色、确定性 Multi-Agent Harness、受限 Tool Loop、工具合同、状态存储与生产演进架构。",
    openGraph: {
      title: "MoodLens Agent 系统架构与运行编排",
      description: "点击查看每个逻辑 Agent、Harness 与装置的职责、执行时序、耦合关系和真实技术边界。",
      images: [{ url: `${origin}/og.png`, width: 1536, height: 805, alt: "MoodLens AI Agent 系统架构与运行编排" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MoodLens Agent 系统架构与运行编排",
      description: "四个逻辑 Agent 角色、确定性 Harness、受限工具循环与状态所有权的交互式审计视图。",
      images: [`${origin}/og.png`],
    },
  };
}

export default function ArchitecturePage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className="eyebrow">MoodLens · Code-audited multi-agent harness</p>
          <div className={styles.auditBadge}><span />基于当前运行代码重新审计</div>
          <h1>Agent 系统架构与运行编排</h1>
          <p>这不是概念图，而是一份围绕真实执行时序、工具权限、状态所有权和部署边界建立的交互式架构说明。点击任意逻辑 Agent、Harness 或装置，可以检查它与其它模块的直接耦合、输入输出和明确边界。</p>
        </div>
        <nav aria-label="架构页面导航">
          <Link href="/">体验对话 Demo</Link>
          <Link href="/theory">理论与编码</Link>
          <Link href="/settings/api">Agent 运行状态</Link>
          <Link href="/runtime-log">运行日志</Link>
          <Link href="/prd">Agent PRD</Link>
        </nav>
      </header>

      <section className={styles.metrics} aria-label="当前系统事实">
        <div><span>逻辑 Agent 角色</span><strong>4</strong><small>咨询师 · 记录表 · 督察 · 氛围</small></div>
        <div><span>函数工具合同</span><strong>12</strong><small>所有参数经服务端验证</small></div>
        <div><span>理论本体条目</span><strong>173</strong><small>六层共享语义源</small></div>
        <div><span>服务器数据库</span><strong>0</strong><small>当前为浏览器本地持久化</small></div>
        <div><span>自动化测试</span><strong>163</strong><small>行为、协议、构建与边界</small></div>
      </section>

      <section className={styles.truthBanner}>
        <strong>架构定性与术语边界</strong>
        <div>
          <p><span>01 · SYSTEM PATTERN</span>系统级路线是确定性 Multi-Agent Harness；只有咨询师与氛围观察的局部路径使用有上限的 Tool Loop。</p>
          <p><span>02 · AGENT CRITERIA</span>API 是调用接口，不是 Agent 身份。四个逻辑 Agent 由独立角色、提示合同、工具权限、输出 Schema、状态边界与调度策略定义。</p>
          <p><span>03 · NOT AUTONOMOUS SWARM</span>四个 Agent 不等于四个模型或四个自治服务；工作表与督察是 single-shot 专职 Agent，由 Harness 按确定时序调用。</p>
          <p><span>04 · NON-AGENT PARTS</span>安全督察是确定性状态机；混元生图与 Function Tool 也不是额外 Agent。检索、校验和写入仍由确定性代码执行。</p>
        </div>
      </section>

      <ArchitectureWorkbench />

      <footer className={styles.footer}>
        <div><strong>架构审计口径</strong><p>只陈列当前仓库中可定位的 Agent、工具、规则、状态和基础设施；未实现的数据库、队列、账户系统不会被包装成现有能力。</p></div>
        <div><Link href="/theory">查看理论与编码</Link><Link href="/prd">继续查看产品合同</Link><Link href="/runtime-log">查看真实运行轨迹</Link></div>
      </footer>
    </main>
  );
}
