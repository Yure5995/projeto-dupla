"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isAdminPath } from "./admin/outside-admin";
import { copy } from "./copy";
import { tabFor, type TabHref } from "./navigation-tabs";
import styles from "./navigation.module.css";

const icons: Record<TabHref, string> = {
  "/": "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20",
  "/controle": "M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 7l11-3v3M16 13.5h.01",
  "/planejar": "M6 21V4M6 5h12l-3 4 3 4H6",
  "/assistente":
    "M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  "/mais": "M4 7h16M4 12h16M4 17h16",
};

/** As 5 abas (RF-NAV-01): barra fixa embaixo no celular e menu lateral no computador. */
export function Navigation() {
  const pathname = usePathname();
  const current = tabFor(pathname);
  return (
    <nav className={styles.tabs} aria-label={copy.navigation}>
      {copy.navigationItems.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          // "page" só na própria aba; numa tela de dentro dela, "true" diz que a pessoa está nessa seção.
          aria-current={pathname === href ? "page" : current === href ? "true" : undefined}
        >
          <span className={styles.icon}>
            <svg
              viewBox="0 0 24 24"
              width="24"
              height="24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={icons[href]} />
            </svg>
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** O nome no topo leva ao Início. No painel interno, que não tem links para o app, é só texto (M7-04). */
export function Brand() {
  const pathname = usePathname();
  if (isAdminPath(pathname)) return <span className="brand">{copy.brand}</span>;
  return (
    <Link className="brand" href="/" aria-label={copy.brandLink}>
      {copy.brand}
    </Link>
  );
}
