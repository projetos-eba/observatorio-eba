import type { Metadata } from "next";
import "./globals.css";
import "./workspace/tokens.css";
import { WorkspaceCapture } from "./workspace/capture";
import { WorkspaceCommand } from "./workspace/command";

export const metadata: Metadata = {
  title: "Radar de performance · EBA Growth",
  description: "Observatório de marketing de performance e conversão da EBA Aceleradora Digital.",
  icons: { icon: "/favicon.svg" }
};

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="pt-BR"><head>
    <link rel="preload" href="/manrope.ttf" as="font" type="font/ttf" crossOrigin="anonymous" />
    <link rel="stylesheet" href="/radar.css" />
    <link rel="stylesheet" href="/dialogs.css" />
    <link rel="stylesheet" href="/eba-theme.css" />
  </head><body>{children}<WorkspaceCommand /><WorkspaceCapture /></body></html>;
}
