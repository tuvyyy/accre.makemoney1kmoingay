import type { Metadata } from "next";
import { Be_Vietnam_Pro, IBM_Plex_Mono, Lora } from "next/font/google";
import "./globals.css";
import "../styles/vintage-tokens.css";

const vintageHeading = Lora({
  display: "swap",
  subsets: ["latin", "vietnamese"],
  variable: "--font-vintage-heading",
  weight: "variable",
});

const vintageBody = Be_Vietnam_Pro({
  display: "swap",
  preload: false,
  subsets: ["latin", "vietnamese"],
  variable: "--font-vintage-body",
  weight: ["400", "500", "600", "700"],
});

const vintageMono = IBM_Plex_Mono({
  display: "swap",
  preload: false,
  subsets: ["latin", "vietnamese"],
  variable: "--font-vintage-mono",
  weight: ["400", "600"],
});

import { Suspense } from "react";
import { NavigationProgressBar } from "@/components/layout/NavigationProgressBar";

export const metadata: Metadata = {
  title: "acc re",
  description: "Digital accounts, curated for you.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/brand/acc-re-logo.png" },
      { url: "/icon.png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { url: "/brand/acc-re-logo.png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "acc re",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html data-scroll-behavior="smooth" lang="vi">
      <head>
        <meta charSet="utf-8" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="apple-touch-icon-precomposed" href="/apple-touch-icon.png" />
      </head>
      <body className={`${vintageHeading.variable} ${vintageBody.variable} ${vintageMono.variable}`}>
        <Suspense fallback={null}>
          <NavigationProgressBar />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
