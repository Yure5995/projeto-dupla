import Link from "next/link";
import { budgetCopy } from "../../src/budgets/copy";
import { cardCopy } from "../../src/cards/copy";
import { categoriesCopy } from "../../src/categories/copy";
import { cashFlowCopy } from "../../src/cash-flow/copy";
import { Card, MoneyList } from "../../src/components";
import { copy } from "../../src/copy";
import { entriesCopy } from "../../src/entries/copy";
import { recurrencesCopy } from "../../src/recurrences/copy";
import { reportsCopy } from "../../src/reports/copy";
import styles from "./control.module.css";

const shortcuts = [
  { href: "/lancamentos", label: entriesCopy.open },
  { href: "/orcamento", label: budgetCopy.open },
  { href: "/cartoes", label: cardCopy.open },
  { href: "/categorias", label: categoriesCopy.open },
  { href: "/fluxo-de-caixa", label: cashFlowCopy.open },
  { href: "/recorrentes", label: recurrencesCopy.open },
  { href: "/relatorios", label: reportsCopy.open },
];

export default function Control() {
  const text = copy.control;
  return (
    <>
      <h1>{text.title}</h1>
      <ul className={styles.shortcuts} aria-label="Atalhos do Controle">
        {shortcuts.map(({ href, label }) => (
          <li key={href}>
            <Link className="auth-link" href={href}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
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
