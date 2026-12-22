import { adminCopy } from "../../../src/admin/copy";
import { AdminLeads } from "../../../src/admin/partners/admin-leads";
import { partnersCopy } from "../../../src/admin/partners/copy";
import { pageMetadata } from "../../../src/page-metadata";

export const metadata = pageMetadata(`${partnersCopy.leads.title} · ${adminCopy.title}`);

export default function Page() {
  return <AdminLeads />;
}
