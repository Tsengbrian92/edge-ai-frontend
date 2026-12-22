import "./globals.css";
import "./fleet.css";
import React from "react";

export const metadata = {
  title: "SAR Mission Control",
  description: "多機搜救任務控制、即時遙測與操作追蹤",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): JSX.Element {
  return (
    <html lang="zh-Hant" className="dark">
      <body>{children}</body>
    </html>
  );
}
