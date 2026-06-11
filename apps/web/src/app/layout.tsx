import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rato Music Dashboard",
  description: "Dashboard para controlar o RatoMusicBot no Discord.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
