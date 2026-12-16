import type { Metadata } from "next";
import { privacy } from "../../src/legal/content";
import { LegalPage } from "../../src/legal/document";

export const metadata: Metadata = { title: privacy.title };

export default function PrivacyPage() {
  return <LegalPage document={privacy} />;
}
