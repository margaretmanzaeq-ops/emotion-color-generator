import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Agent 运行架构 | MoodLens AI",
  description: "面向评审的 MoodLens AI Agent 任务、协作关系与模型连接只读视图。",
};

export default function AgentRuntimeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
