import type { Metadata } from "next";
import "./globals.css";
import { requestOrigin } from "@/lib/request-origin";

export async function generateMetadata(): Promise<Metadata> {
  const origin = await requestOrigin();
  return {
    metadataBase: new URL(origin),
    title: "MoodLens AI · 情绪画布实验室",
    description: "通过开放对话和用户可控的工具调用，逐步整理情绪、需要与下一步行动。",
    openGraph: {
      title: "MoodLens AI · 情绪画布实验室",
      description: "通过开放对话和用户可控的工具调用，逐步整理情绪、需要与下一步行动。",
      images: [{ url: `${origin}/og.png`, width: 1536, height: 805, alt: "MoodLens AI 情绪解释系统" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MoodLens AI · 情绪画布实验室",
      description: "通过开放对话和用户可控的工具调用，逐步整理情绪、需要与下一步行动。",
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
