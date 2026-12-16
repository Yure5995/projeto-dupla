import { Budget } from "../../src/budgets/budget";
import { budgetCopy } from "../../src/budgets/copy";

export default function BudgetPage() {
  return (
    <>
      <h1>{budgetCopy.title}</h1>
      <Budget />
    </>
  );
}
