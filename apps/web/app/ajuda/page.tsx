import { helpCopy } from "../../src/help/copy";
import { Help } from "../../src/help/help";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(helpCopy.title);

export default function Page() {
  return <Help />;
}
