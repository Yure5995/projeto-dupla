"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** O painel interno tem layout próprio (M7-04): o que é só do app some em /painel. */
export const isAdminPath = (pathname: string | null) =>
  pathname === "/painel" || (pathname?.startsWith("/painel/") ?? false);

export function AppOnly({ children }: { children: ReactNode }) {
  return isAdminPath(usePathname()) ? null : children;
}
