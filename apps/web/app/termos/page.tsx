import type { Metadata } from "next";
import { terms } from "../../src/legal/content";
import { LegalPage } from "../../src/legal/document";

export const metadata: Metadata = { title: terms.title };

export default function TermsPage() {
  return <LegalPage document={terms} />;
}
