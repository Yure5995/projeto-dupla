import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Navigation } from "../src/navigation";
import { copy } from "../src/copy";
import { ThemePicker, type Theme } from "../src/theme";
import "./globals.css";
import "./theme.css";

export const metadata: Metadata = {
  title: copy.title,
  description: copy.description,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const savedTheme = (await cookies()).get("rumo_theme")?.value;
  const theme: Theme = savedTheme === "light" || savedTheme === "dark" ? savedTheme : "system";
  return (
    <html lang="pt-BR" data-theme={theme}>
      <body>
        <header className="site-header">
          <div className="top">
            <span className="brand">{copy.brand}</span>
            <span className="label">{copy.preview}</span>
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
