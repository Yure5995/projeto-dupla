import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { Navigation } from "../src/navigation";
import { copy } from "../src/copy";
import { entriesCopy } from "../src/entries/copy";
import "./globals.css";

export const metadata: Metadata = {
  title: copy.title,
  description: copy.description,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // A CSP usa um nonce novo a cada renderização.
  await headers();
  return (
    <html lang="pt-BR">
      <body>
        <header className="site-header">
          <div className="top">
            <span className="brand">{copy.brand}</span>
            <span className="label">{copy.preview}</span>
            <Link className="quick-entry" href="/lancamentos/novo" aria-label={entriesCopy.quick}>
              <span aria-hidden="true">+</span>
            </Link>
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
