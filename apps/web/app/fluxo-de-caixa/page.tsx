import { CashFlow } from "../../src/cash-flow/cash-flow";
import { cashFlowCopy } from "../../src/cash-flow/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(cashFlowCopy.title);

export default function CashFlowPage() {
  return (
    <>
      <h1>{cashFlowCopy.title}</h1>
      <CashFlow />
    </>
  );
}
