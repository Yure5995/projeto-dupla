import { privacy } from "../../src/legal/content";
import { LegalPage } from "../../src/legal/document";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(privacy.title);

export default function PrivacyPage() {
  return <LegalPage document={privacy} />;
}
