import type { Metadata } from "next";
import { Epilogue, Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const displayFont = Epilogue({
  subsets: ["latin"],
  variable: "--font-display",
});

const bodyFont = Geist({
  subsets: ["latin"],
  variable: "--font-body",
});

const labelFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-label",
});

export const metadata: Metadata = {
  title: "Rato Music Dashboard",
  description: "Dashboard para controlar o RatoMusicBot no Discord.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html className={`${displayFont.variable} ${bodyFont.variable} ${labelFont.variable}`} lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
