import { Debts } from "../../src/debts/debts";
import { debtCopy } from "../../src/debts/copy";

export default function DebtsPage() {
  return (
    <>
      <h1>{debtCopy.title}</h1>
      <Debts />
    </>
  );
}
