import { copy } from "../../src/copy";
import { Section } from "../../src/section";

export default function Page() {
  return <Section {...copy.sections.assistente} />;
}
