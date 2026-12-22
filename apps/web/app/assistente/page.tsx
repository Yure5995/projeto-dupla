import { Assistant } from "../../src/assistant/assistant";
import { assistantCopy } from "../../src/assistant/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(assistantCopy.title);

export default function Page() {
  return (
    <>
      <h1>{assistantCopy.title}</h1>
      <Assistant />
    </>
  );
}
