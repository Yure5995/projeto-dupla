"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** O que é só do app comum (as 5 abas, o lançamento rápido). No painel interno não aparece (M7-04). */
export function OutsideAdmin({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname === "/painel" || pathname.startsWith("/painel/") ? null : children;
}
