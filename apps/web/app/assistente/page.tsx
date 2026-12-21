import { copy } from "../../src/copy";
import { Section } from "../../src/section";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(copy.sections.assistente.title);

export default function Page() {
  return <Section {...copy.sections.assistente} />;
}
