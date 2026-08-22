import type { Metadata } from "next";
import Link from "next/link";
import ArchitectureWorkbench from "./workbench";
import styles from "./architecture.module.css";
import { requestOrigin } from "@/lib/request-origin";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    title: "MoodLens Agent 协同与后端装置架构",
    description: "基于真实代码审计的四 Agent、工具链、确定性装置、状态存储、技术栈与生产演进架构。",
    openGraph: {
      title: "MoodLens Agent 协同与后端装置架构",
      description: "点击查看每个 Agent 和装置的职责、输入输出、耦合关系与真实技术边界。",
      images: [{ url: `${origin}/og.png`, width: 1536, height: 805, alt: "MoodLens AI Agent 协同与后端装置架构" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MoodLens Agent 协同与后端装置架构",
      description: "四 Agent、受限工具、确定性护栏与状态所有权的交互式审计视图。",
      images: [`${origin}/og.png`],
    },
  };
}

export default function ArchitecturePage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className="eyebrow">MoodLens · Code-audited system architecture</p>
          <div className={styles.auditBadge}><span />基于当前运行代码重新审计</div>
          <h1>Agent 协同与后端装置架构</h1>
          <p>这不是概念图，而是一份围绕真实调用顺序、工具权限、状态所有权和部署边界建立的交互式架构说明。点击任意 Agent 或装置，可以检查它与其它模块的直接耦合、输入输出和明确边界。</p>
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
        <div><span>模型 Agent</span><strong>4</strong><small>咨询师 · 记录表 · 督察 · 氛围</small></div>
        <div><span>函数工具合同</span><strong>12</strong><small>所有参数经服务端验证</small></div>
        <div><span>理论本体条目</span><strong>173</strong><small>六层共享语义源</small></div>
        <div><span>服务器数据库</span><strong>0</strong><small>当前为浏览器本地持久化</small></div>
        <div><span>自动化测试</span><strong>159</strong><small>行为、协议、构建与边界</small></div>
      </section>

      <section className={styles.truthBanner}>
        <strong>先澄清三个容易误判的结构</strong>
        <div>
          <p><span>01</span>安全督察是确定性状态机，不是第五个模型 Agent。</p>
          <p><span>02</span>混元生图是受控模型服务，不拥有对话与状态决策权。</p>
          <p><span>03</span>Function Tool 由模型选择调用，但实际检索、校验和写入由本地服务端代码完成。</p>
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
