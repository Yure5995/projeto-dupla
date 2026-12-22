import { Debts } from "../../src/debts/debts";
import { debtCopy } from "../../src/debts/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(debtCopy.title);

export default function DebtsPage() {
  return (
    <>
      <h1>{debtCopy.title}</h1>
      <Debts />
    </>
  );
}
