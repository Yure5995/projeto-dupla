import { entriesCopy } from "../../../src/entries/copy";
import { QuickEntry } from "../../../src/entries/quick-entry";

export default function QuickEntryPage() {
  return (
    <>
      <h1>{entriesCopy.quick}</h1>
      <QuickEntry />
    </>
  );
}
