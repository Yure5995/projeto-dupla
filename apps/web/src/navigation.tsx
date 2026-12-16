"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { copy } from "./copy";

export function Navigation() {
  const pathname = usePathname();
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
