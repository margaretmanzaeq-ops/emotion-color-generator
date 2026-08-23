import type { Metadata } from "next";
import RuntimeLogWorkbench from "./runtime-log-workbench";
import { requestOrigin } from "@/lib/request-origin";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    title: "运行日志 | MoodLens AI",
    description: "按 Agent 系统架构中的角色与装置标识，还原每轮调用、工具、状态、错误和异步协同证据。",
    openGraph: {
      title: "MoodLens 系统运行日志",
      description: "从真实运行事件到系统迭代、Agent 评估与绩效治理的数据底座。",
      images: [{ url: `${origin}/og.png`, width: 1536, height: 805, alt: "MoodLens 系统运行日志" }],
    },
  };
}

export default function RuntimeLogPage() {
  return <RuntimeLogWorkbench />;
}
