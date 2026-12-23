import { adminCopy } from "../../../src/admin/copy";
import { AdminPartners } from "../../../src/admin/partners/admin-partners";
import { partnersCopy } from "../../../src/admin/partners/copy";
import { pageMetadata } from "../../../src/page-metadata";

export const metadata = pageMetadata(`${partnersCopy.partners.title} · ${adminCopy.title}`);

export default function Page() {
  return <AdminPartners />;
}
