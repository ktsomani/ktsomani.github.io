import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
const display = localFont({
  src: "./fonts/DelaGothicOne.ttf",
  variable: "--font-display",
  display: "swap",
});
const body = localFont({
  src: "./fonts/Manrope.ttf",
  variable: "--font-body",
  display: "swap",
});
export const metadata: Metadata = {
  title: "Kartik Somani — Systems & web-crawling engineer",
  description:
    "I build polite, measured systems in Rust and TypeScript: crawl frontiers, renderers and consensus you can test.",
  authors: [{ name: "Kartik Somani", url: "https://github.com/ktsomani" }],
  creator: "Kartik Somani",
  metadataBase: new URL("https://ktsomani.github.io"),
  openGraph: {
    title: "Kartik Somani — Systems & web-crawling engineer",
    description: "Crawlers with good manners. Rust, TypeScript, measured on the real web.",
    url: "https://ktsomani.github.io",
    type: "website",
  },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
