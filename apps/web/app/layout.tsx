import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppOnly } from "../src/admin/app-only";
import { Navigation } from "../src/navigation";
import { copy } from "../src/copy";
import { entriesCopy } from "../src/entries/copy";
import { ThemePicker, type Theme } from "../src/theme";
import "./globals.css";
import "./theme.css";

export const metadata: Metadata = {
  title: copy.title,
  description: copy.description,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // A leitura do cookie mantém a renderização dinâmica exigida pelo nonce da CSP.
  const savedTheme = (await cookies()).get("rumo_theme")?.value;
  const theme: Theme = savedTheme === "light" || savedTheme === "dark" ? savedTheme : "system";
  return (
    <html lang="pt-BR" data-theme={theme}>
      <body>
        <header className="site-header">
          <div className="top">
            <span className="brand">{copy.brand}</span>
            <span className="label">{copy.preview}</span>
            <AppOnly>
              <Link className="quick-entry" href="/lancamentos/novo" aria-label={entriesCopy.quick}>
                <span aria-hidden="true">+</span>
              </Link>
            </AppOnly>
            <ThemePicker initialTheme={theme} />
          </div>
        </header>
        <main>
          <Navigation />
          {children}
        </main>
      </body>
    </html>
  );
}
