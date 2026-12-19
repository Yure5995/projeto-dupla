"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isAdminPath } from "./admin/app-only";
import { copy } from "./copy";

export function Navigation() {
  const pathname = usePathname();
  // O painel interno fica fora do menu de 5 abas (M7-04).
  if (isAdminPath(pathname)) return null;
  return (
    <nav aria-label={copy.navigation}>
      {copy.navigationItems.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
