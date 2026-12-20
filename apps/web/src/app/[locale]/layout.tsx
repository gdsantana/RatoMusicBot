import type { Metadata } from "next";
import { JetBrains_Mono, Space_Mono } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { routing } from "@/i18n/routing";
import { NavigationLoader } from "@/components/navigation-loader";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";
import "../globals.css";

const displayFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["400", "600", "700", "800"],
});

const bodyFont = Space_Mono({
  subsets: ["latin"],
  variable: "--font-body",
  weight: ["400", "700"],
});

const labelFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-label",
  weight: ["400", "600", "700", "800"],
});

type LocaleLayoutProps = Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Pick<LocaleLayoutProps, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });

  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function LocaleLayout({ children, params }: LocaleLayoutProps) {
  await connection();
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const publicConfig = JSON.stringify(getPublicSupabaseConfig()).replace(/</g, "\\u003c");

  return (
    <html className={`dark ${displayFont.variable} ${bodyFont.variable} ${labelFont.variable}`} lang={locale}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: `window.__RATO_PUBLIC_CONFIG__=${publicConfig}` }} />
        <NextIntlClientProvider>
          <TooltipProvider>
            <NavigationLoader />
            {children}
          </TooltipProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
