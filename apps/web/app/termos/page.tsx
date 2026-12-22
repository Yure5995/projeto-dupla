import { terms } from "../../src/legal/content";
import { LegalPage } from "../../src/legal/document";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(terms.title);

export default function TermsPage() {
  return <LegalPage document={terms} />;
}
