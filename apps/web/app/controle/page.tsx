import Link from "next/link";
import { budgetCopy } from "../../src/budgets/copy";
import { cardCopy } from "../../src/cards/copy";
import { categoriesCopy } from "../../src/categories/copy";
import { cashFlowCopy } from "../../src/cash-flow/copy";
import { Card, MoneyList } from "../../src/components";
import { copy } from "../../src/copy";
import { entriesCopy } from "../../src/entries/copy";
import { recurrencesCopy } from "../../src/recurrences/copy";

export default function Control() {
  const text = copy.control;
  return (
    <>
      <h1>{text.title}</h1>
      <Link className="auth-link" href="/lancamentos">
        {entriesCopy.open}
      </Link>
      <Link className="auth-link" href="/orcamento">
        {budgetCopy.open}
      </Link>
      <Link className="auth-link card-entry-link" href="/cartoes">
        {cardCopy.open}
      </Link>
      <Link className="auth-link" href="/categorias">
        {categoriesCopy.open}
      </Link>
      <Link className="auth-link" href="/fluxo-de-caixa">
        {cashFlowCopy.open}
      </Link>
      <Link className="auth-link" href="/recorrentes">
        {recurrencesCopy.open}
      </Link>
      <div className="grid">
        <Card title={text.accounts}>
          <MoneyList
            entries={[
              { label: text.bank, cents: 210000 },
              { label: text.wallet, cents: 35000 },
            ]}
          />
        </Card>
        <Card title={text.recent}>
          <MoneyList
            entries={[
              { label: text.market, cents: -18240 },
              { label: text.transport, cents: -3600 },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
