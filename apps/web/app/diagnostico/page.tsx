import { Diagnosis } from "../../src/diagnosis/flow";
import { diagnosisCopy } from "../../src/diagnosis/copy";

export default function DiagnosisPage() {
  return (
    <>
      <h1>{diagnosisCopy.title}</h1>
      <Diagnosis />
    </>
  );
}
