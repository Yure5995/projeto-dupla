import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { OutsideAdmin } from "../src/admin/outside-admin";
import { CpfGate } from "../src/auth/cpf-gate";
import { ScreenSessionBoundary } from "../src/auth/session-boundary";
import { Brand, Navigation } from "../src/navigation";
import { OfflineSupport } from "../src/offline/offline-support";
import { copy } from "../src/copy";
import { entriesCopy } from "../src/entries/copy";
import { nunito } from "../src/fonts";
import { isPreview } from "../src/preview";
import { themeCookie, themeFrom } from "../src/theme-value";
import "./globals.css";
import "./theme.css";

export const metadata: Metadata = {
  title: copy.title,
  description: copy.description,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // A leitura do cookie mantém a renderização dinâmica exigida pelo nonce da CSP.
  const theme = themeFrom((await cookies()).get(themeCookie)?.value);
  return (
    <html lang="pt-BR" data-theme={theme} className={nunito.variable}>
      <body>
        <header className="site-header">
          <div className="top">
            <Brand />
            <OutsideAdmin>
              {isPreview && <span className="label">{copy.preview}</span>}
              <Link className="quick-entry" href="/lancamentos/novo" aria-label={entriesCopy.quick}>
                <span aria-hidden="true">+</span>
              </Link>
            </OutsideAdmin>
          </div>
        </header>
        <div className="shell">
          <OutsideAdmin>
            <Navigation />
          </OutsideAdmin>
          <main>
            <OfflineSupport />
            <CpfGate>
              <ScreenSessionBoundary>{children}</ScreenSessionBoundary>
            </CpfGate>
          </main>
        </div>
      </body>
    </html>
  );
}
