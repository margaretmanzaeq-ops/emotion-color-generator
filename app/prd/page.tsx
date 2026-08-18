import type { Metadata } from "next";
import PrdWorkbench from "./prd-workbench";

export const metadata: Metadata = {
  title: "AI Agent PRD 工作台 | MoodLens",
  description: "面向 AI 产品经理的 Agent PRD 填写、评审与导出工作台。",
};

export default function PrdPage() {
  return <PrdWorkbench />;
}

