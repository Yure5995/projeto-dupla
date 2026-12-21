"use client";

import Link from "next/link";
import { formatBRL } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useState } from "react";
import { createMockBudgetClient, httpBudgetClient, type FreeToSpend } from "../budgets/client";
import type { InvoiceView } from "../cards/client";
import { cardsClient, httpCardsClient } from "../cards/client";
import { Card, Money, MoneyList } from "../components";
import { copy } from "../copy";
import { call, type Result } from "../entries/client";
import { brDate } from "../entries/money";
import { RumoIndexCard } from "../rumo-index/rumo-index";

interface UpcomingBill {
  id: string;
  kind: "income" | "expense";
  description: string | null;
  dueOn: string;
  amount: number;
  overdue: boolean;
}

interface Summary {
  balance: number;
  income: number;
  expense: number;
  surplus: number;
  owed: number;
  debtsWithoutBalance: number;
  upcoming: UpcomingBill[];
}

/** O que o Início usa da rota de alertas (M3-03). A mensagem já vem pronta da API. */
interface Alert {
  kind: string;
  level: "danger" | "warning";
  message: string;
}

type Bill = Pick<InvoiceView, "dueOn" | "total"> & { name: string };
const text = copy.home;

async function nextBill(useApi: boolean): Promise<Result<Bill | null>> {
  const client = useApi ? httpCardsClient : cardsClient();
  const cards = await client.list();
  if (!cards.ok) return cards;
  const bills = await Promise.all(
    cards.value
      .filter((card) => !card.archived)
      .map(async (card) => ({
        card,
        result: await client.invoices(card, 1),
      })),
  );
  const open: Bill[] = [];
  for (const { card, result } of bills) {
    if (!result.ok) return result;
    for (const invoice of result.value.invoices) {
      if (invoice.status !== "paid" && invoice.total > 0) {
        open.push({ name: card.name, dueOn: invoice.dueOn, total: invoice.total });
      }
    }
  }
  open.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  return { ok: true, value: open[0] ?? null };
}

function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

async function freeToSpend(useApi: boolean): Promise<Result<FreeToSpend>> {
  const today = todayIso();
  const client = useApi ? httpBudgetClient : createMockBudgetClient(today);
  const budget = await client.get(today.slice(0, 7));
  return budget.ok ? { ok: true, value: budget.value.free } : budget;
}

async function alerts(useApi: boolean): Promise<Result<Alert[]>> {
  if (!useApi) {
    return {
      ok: true,
      value: [
        {
          kind: "budget_warning",
          level: "warning",
          message: "Mercado já usou 85% do limite do mês.",
        },
      ],
    };
  }
  const result = await call<{ items: Alert[] }>("GET", "/alerts");
  return result.ok ? { ok: true, value: result.value.items } : result;
}

export function Dashboard() {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  const [summary, setSummary] = useState<Result<Summary> | null>(null);
  const [bill, setBill] = useState<Result<Bill | null> | null>(null);
  const [free, setFree] = useState<Result<FreeToSpend> | null>(null);
  const [warnings, setWarnings] = useState<Result<Alert[]> | null>(null);

  useEffect(() => {
    let live = true;
    const data = useApi
      ? call<Summary>("GET", "/home/summary")
      : Promise.resolve<Result<Summary>>({
          ok: true,
          value: {
            balance: 245_000,
            income: 420_000,
            expense: 277_000,
            surplus: 143_000,
            owed: 63_820,
            debtsWithoutBalance: 0,
            upcoming: [
              {
                id: "luz",
                kind: "expense",
                description: "Conta de luz",
                dueOn: todayIso(),
                amount: 18_990,
                overdue: false,
              },
            ],
          },
        });
    void data.then((result) => {
      if (live) setSummary(result);
    });
    void nextBill(useApi).then((result) => {
      if (live) setBill(result);
    });
    void freeToSpend(useApi).then((result) => {
      if (live) setFree(result);
    });
    void alerts(useApi).then((result) => {
      if (live) setWarnings(result);
    });
    return () => {
      live = false;
    };
  }, [useApi]);

  return (
    <>
      {!useApi && <p className="muted">{text.preview}</p>}
      {warnings?.ok && warnings.value.length > 0 && (
        <section aria-label={text.alerts}>
          <ul className="rows">
            {warnings.value.map((alert) => (
              <li
                key={alert.kind + alert.message}
                role={alert.level === "danger" ? "alert" : undefined}
              >
                {alert.message}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid">
        <Card title={text.balance} variant="hero">
          {!summary ? (
            <p role="status">{text.loading}</p>
          ) : summary.ok ? (
            <>
              <Money cents={summary.value.balance} className="total" />
              <small>{text.accounts}</small>
            </>
          ) : (
            <p role="alert">{summary.message}</p>
          )}
        </Card>
        <Card title={text.bill}>
          {!bill ? (
            <p role="status">{text.loading}</p>
          ) : bill.ok ? (
            bill.value ? (
              <>
                <Money cents={bill.value.total} className="total" />
                <p>{text.due(bill.value.name, brDate(bill.value.dueOn))}</p>
                <Link className="auth-link" href="/cartoes">
                  {text.viewCards}
                </Link>
              </>
            ) : (
              <p>{text.noBill}</p>
            )
          ) : (
            <p role="alert">{bill.message}</p>
          )}
        </Card>
        <Card title={text.free}>
          {!free ? (
            <p role="status">{text.loading}</p>
          ) : free.ok ? (
            <>
              <Money cents={free.value.free} className="total" />
              <p>
                {text.perDay(
                  formatBRL(moneyCentsSchema.parse(free.value.perDay)),
                  free.value.daysLeft,
                )}
              </p>
              <Link className="auth-link" href="/orcamento">
                {text.viewBudget}
              </Link>
            </>
          ) : (
            <p role="alert">{free.message}</p>
          )}
        </Card>
        <RumoIndexCard />
        <Card title={text.upcoming}>
          {!summary ? (
            <p role="status">{text.loading}</p>
          ) : summary.ok ? (
            summary.value.upcoming.length > 0 ? (
              <>
                <ul className="rows">
                  {summary.value.upcoming.map((item) => (
                    <li key={item.id}>
                      <span>
                        {item.description ?? text.noDescription}
                        <small>
                          {" · "}
                          {item.overdue ? text.overdue : text.dueOn(brDate(item.dueOn))}
                          {" · "}
                          {item.kind === "income" ? text.toReceive : text.toPay}
                        </small>
                      </span>
                      <Money
                        cents={item.amount}
                        className={item.kind === "income" ? "positive" : ""}
                      />
                    </li>
                  ))}
                </ul>
                <Link className="auth-link" href="/lancamentos">
                  {text.viewEntries}
                </Link>
              </>
            ) : (
              <p>{text.noUpcoming}</p>
            )
          ) : (
            <p role="alert">{summary.message}</p>
          )}
        </Card>
        <Card title={text.summary} variant="full">
          {!summary ? (
            <p role="status">{text.loading}</p>
          ) : summary.ok ? (
            <>
              <MoneyList
                entries={[
                  { label: text.income, cents: summary.value.income, positive: true },
                  { label: text.expense, cents: summary.value.expense },
                  { label: text.remaining, cents: summary.value.surplus },
                  // Só dívidas sem saldo informado: zero seria mentira.
                  ...(summary.value.owed === 0 && summary.value.debtsWithoutBalance > 0
                    ? []
                    : [{ label: text.owed, cents: summary.value.owed }]),
                ]}
              />
              {summary.value.owed === 0 && summary.value.debtsWithoutBalance > 0 && (
                <p>
                  {text.owed}: <strong>{text.owedUnknown}</strong>
                </p>
              )}
              {summary.value.debtsWithoutBalance > 0 && (
                <p>{text.debtsWithoutBalance(summary.value.debtsWithoutBalance)}</p>
              )}
            </>
          ) : (
            <Link className="auth-link" href="/entrar">
              {text.signIn}
            </Link>
          )}
        </Card>
      </div>
    </>
  );
}
