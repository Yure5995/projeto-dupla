import { recurrencesCopy } from "../../src/recurrences/copy";
import { Recurrences } from "../../src/recurrences/recurrences";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(recurrencesCopy.title);

export default function RecurrencesPage() {
  return (
    <>
      <h1>{recurrencesCopy.title}</h1>
      <Recurrences />
    </>
  );
}
