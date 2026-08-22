import type { Metadata } from "next";
import RuntimeLogWorkbench from "../runtime-log/runtime-log-workbench";

export const metadata: Metadata = {
  title: "运行日志 | MoodLens AI",
  description: "检查系统各 Agent、装置、工具与状态写入的真实运行证据。",
};

export default function DebugPage() {
  return <RuntimeLogWorkbench />;
}
