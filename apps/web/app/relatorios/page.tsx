import { Reports } from "../../src/reports/reports";
import { reportsCopy } from "../../src/reports/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(reportsCopy.title);

export default function ReportsPage() {
  return (
    <>
      <h1>{reportsCopy.title}</h1>
      <Reports />
    </>
  );
}
