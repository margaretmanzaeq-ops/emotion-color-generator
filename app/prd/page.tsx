import type { Metadata } from "next";
import PrdWorkbench from "./prd-workbench";

export const metadata: Metadata = {
  title: "当前产品 PRD | MoodLens AI",
  description: "MoodLens AI 当前完整 PRD 快照；默认只读，编辑与导出作为次级能力。",
};

export default function PrdPage() {
  return <PrdWorkbench />;
}
