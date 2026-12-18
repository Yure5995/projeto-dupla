import { recurrencesCopy } from "../../src/recurrences/copy";
import { Recurrences } from "../../src/recurrences/recurrences";

export default function RecurrencesPage() {
  return (
    <>
      <h1>{recurrencesCopy.title}</h1>
      <Recurrences />
    </>
  );
}
