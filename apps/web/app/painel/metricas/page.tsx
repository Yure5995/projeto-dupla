import type { Metadata } from "next";
import { AdminMetrics } from "../../../src/admin/admin-metrics";
import { adminCopy } from "../../../src/admin/copy";

export const metadata: Metadata = { title: adminCopy.metrics.tab };

export default function Page() {
  return <AdminMetrics />;
}
