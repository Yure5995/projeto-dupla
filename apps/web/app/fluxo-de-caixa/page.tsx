import { CashFlow } from "../../src/cash-flow/cash-flow";
import { cashFlowCopy } from "../../src/cash-flow/copy";

export default function CashFlowPage() {
  return (
    <>
      <h1>{cashFlowCopy.title}</h1>
      <CashFlow />
    </>
  );
}
