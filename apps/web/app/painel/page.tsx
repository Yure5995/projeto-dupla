import type { Metadata } from "next";
import { AdminPanel } from "../../src/admin/panel";
import { adminCopy } from "../../src/admin/copy";

export const metadata: Metadata = {
  title: adminCopy.title,
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <>
      <h1>{adminCopy.title}</h1>
      <AdminPanel />
    </>
  );
}
