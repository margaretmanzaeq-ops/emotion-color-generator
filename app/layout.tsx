import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "情绪图层色彩生成器",
  description: "将人工选择的情绪图层编号合成为可读的颜色结构。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
