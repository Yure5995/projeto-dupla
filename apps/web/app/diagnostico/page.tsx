import { Diagnosis } from "../../src/diagnosis/flow";
import { diagnosisCopy } from "../../src/diagnosis/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(diagnosisCopy.title);

export default function DiagnosisPage() {
  return (
    <>
      <h1>{diagnosisCopy.title}</h1>
      <Diagnosis />
    </>
  );
}
