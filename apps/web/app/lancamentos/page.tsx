import { entriesCopy } from "../../src/entries/copy";
import { Entries } from "../../src/entries/entries";

export default function EntriesPage() {
  return (
    <>
      <h1>{entriesCopy.title}</h1>
      <Entries />
    </>
  );
}
