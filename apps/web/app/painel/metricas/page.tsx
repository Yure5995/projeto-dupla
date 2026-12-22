import { AdminMetrics } from "../../../src/admin/admin-metrics";
import { adminCopy } from "../../../src/admin/copy";
import { pageMetadata } from "../../../src/page-metadata";

export const metadata = pageMetadata(adminCopy.metrics.tab);

export default function Page() {
  return <AdminMetrics />;
}
