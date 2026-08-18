import type { Metadata } from "next";
import DebugWorkbench from "./debug-workbench";

export const metadata: Metadata = {
  title: "调试日志 | MoodLens AI",
  description: "检查本机保存的对话、咨询师调用、督查检查点和状态变化。",
};

export default function DebugPage() {
  return <DebugWorkbench />;
}
