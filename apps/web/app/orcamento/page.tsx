import { Budget } from "../../src/budgets/budget";
import { budgetCopy } from "../../src/budgets/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(budgetCopy.title);

export default function BudgetPage() {
  return (
    <>
      <h1>{budgetCopy.title}</h1>
      <Budget />
    </>
  );
}
