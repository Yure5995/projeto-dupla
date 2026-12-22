import { entriesCopy } from "../../../src/entries/copy";
import { QuickEntry } from "../../../src/entries/quick-entry";
import { pageMetadata } from "../../../src/page-metadata";

export const metadata = pageMetadata(entriesCopy.quick);

export default function QuickEntryPage() {
  return (
    <>
      <h1>{entriesCopy.quick}</h1>
      <QuickEntry />
    </>
  );
}
