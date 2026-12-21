import { Reports } from "../../src/reports/reports";
import { reportsCopy } from "../../src/reports/copy";

export default function ReportsPage() {
  return (
    <>
      <h1>{reportsCopy.title}</h1>
      <Reports />
    </>
  );
}
