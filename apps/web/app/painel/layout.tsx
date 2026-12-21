import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminPanel } from "../../src/admin/admin-panel";
import { adminCopy } from "../../src/admin/copy";

// Painel interno (M7-04): fora das 5 abas, sem link no app e fora dos buscadores.
export const metadata: Metadata = {
  title: adminCopy.tab,
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminPanel>{children}</AdminPanel>;
}
