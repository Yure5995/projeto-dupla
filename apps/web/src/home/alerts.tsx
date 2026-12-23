import Link from "next/link";
import { copy } from "../copy";
import styles from "./alerts.module.css";

/** O que o Início usa da rota de alertas (M3-03). A mensagem já vem pronta da API. */
export interface Alert {
  kind: string;
  level: "danger" | "warning";
  message: string;
}

const text = copy.home;

/** Aonde resolver cada alerta. O que não está aqui é do orçamento. */
const actions: Record<string, { href: string; label: string } | undefined> = {
  negative_balance: { href: "/fluxo-de-caixa", label: text.viewCashFlow },
  unusual_bill: { href: "/lancamentos", label: text.viewEntries },
};

function AlertIcon({ level }: { level: Alert["level"] }) {
  return (
    <svg
      className={styles.icon}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {level === "danger" ? (
        <path d="M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 8v4.5M12 16h.01" />
      ) : (
        <path d="M12 4 2.5 20h19zM12 10v4M12 17h.01" />
      )}
    </svg>
  );
}

/** Alertas do Início (#344): o grave e o aviso têm cor, ícone e nome diferentes. */
export function Alerts({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null;
  return (
    <section aria-label={text.alerts}>
      <ul className={styles.list}>
        {alerts.map((alert) => {
          const action = actions[alert.kind] ?? { href: "/orcamento", label: text.viewBudget };
          return (
            <li key={alert.kind + alert.message} className={styles[alert.level]}>
              <AlertIcon level={alert.level} />
              {/* O papel de alerta fica dentro do item: no próprio <li>, ele deixaria de ser item da lista. */}
              <p role={alert.level === "danger" ? "alert" : undefined}>
                <strong className={styles.level}>{text.alertLevels[alert.level]}</strong>{" "}
                {alert.message}
              </p>
              <Link className={`auth-link ${styles.action}`} href={action.href}>
                {action.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
