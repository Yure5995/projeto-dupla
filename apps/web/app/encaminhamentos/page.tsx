import { partnerCopy } from "../../src/partners/copy";
import { LeadsList } from "../../src/partners/leads-list";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(partnerCopy.listTitle);

// Quem recebeu meus dados (M4-13, RNF-SEG-33).
export default function PartnerLeadsPage() {
  return (
    <>
      <h1>{partnerCopy.listTitle}</h1>
      <LeadsList />
    </>
  );
}
