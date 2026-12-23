import Link from "next/link";
import { ControlOverview } from "../../src/accounts/control-overview";
import { accountsCopy } from "../../src/accounts/copy";
import { budgetCopy } from "../../src/budgets/copy";
import { cardCopy } from "../../src/cards/copy";
import { categoriesCopy } from "../../src/categories/copy";
import { cashFlowCopy } from "../../src/cash-flow/copy";
import { copy } from "../../src/copy";
import { entriesCopy } from "../../src/entries/copy";
import { recurrencesCopy } from "../../src/recurrences/copy";
import { reportsCopy } from "../../src/reports/copy";
import styles from "./control.module.css";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(copy.control.title);

const shortcuts = [
  { href: "/contas", label: accountsCopy.open },
  { href: "/lancamentos", label: entriesCopy.open },
  { href: "/orcamento", label: budgetCopy.open },
  { href: "/cartoes", label: cardCopy.open },
  { href: "/categorias", label: categoriesCopy.open },
  { href: "/fluxo-de-caixa", label: cashFlowCopy.open },
  { href: "/recorrentes", label: recurrencesCopy.open },
  { href: "/relatorios", label: reportsCopy.open },
];

export default function Control() {
  return (
    <>
      <h1>{copy.control.title}</h1>
      <ul className={styles.shortcuts} aria-label="Atalhos do Controle">
        {shortcuts.map(({ href, label }) => (
          <li key={href}>
            <Link className="auth-link" href={href}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <ControlOverview />
    </>
  );
}
