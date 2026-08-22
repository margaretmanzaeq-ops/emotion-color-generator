import type { Metadata } from "next";
import "./globals.css";
import { requestOrigin } from "@/lib/request-origin";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    metadataBase: new URL(origin),
    title: "MoodLens AI · 可修正的自我理解对话",
    description: "帮助想把一件事说清楚、又不想被 AI 定义的人，区分原话、暂定理解、确认与未知。非医疗研究原型。",
    openGraph: {
      title: "MoodLens AI · 可修正的自我理解对话",
      description: "一款强调证据边界、用户纠正与不确定性的自我理解研究原型。",
      images: [{ url: `${origin}/og.png`, width: 1728, height: 910, alt: "MoodLens AI 可修正的自我理解对话" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MoodLens AI · 可修正的自我理解对话",
      description: "一款强调证据边界、用户纠正与不确定性的自我理解研究原型。",
      images: [`${origin}/og.png`],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
