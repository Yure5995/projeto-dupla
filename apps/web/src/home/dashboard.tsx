"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { InvoiceView } from "../cards/client";
import { cardsClient, httpCardsClient } from "../cards/client";
import { Card, Money, MoneyList } from "../components";
import { copy } from "../copy";
import { call, type Result } from "../entries/client";
import { brDate } from "../entries/money";

interface Summary {
  balance: number;
  income: number;
  expense: number;
  surplus: number;
  owed: number;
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

export function Dashboard() {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  const [summary, setSummary] = useState<Result<Summary> | null>(null);
  const [bill, setBill] = useState<Result<Bill | null> | null>(null);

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
          },
        });
    void data.then((result) => {
      if (live) setSummary(result);
    });
    void nextBill(useApi).then((result) => {
      if (live) setBill(result);
    });
    return () => {
      live = false;
    };
  }, [useApi]);

  const loading = "Carregando…";
  return (
    <>
      {!useApi && <p className="muted">Prévia com dados de exemplo.</p>}
      <div className="grid">
        <Card title={text.balance} variant="hero">
          {!summary ? (
            <p role="status">{loading}</p>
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
            <p role="status">{loading}</p>
          ) : bill.ok ? (
            bill.value ? (
              <>
                <Money cents={bill.value.total} className="total" />
                <p>
                  {bill.value.name} · vence em {brDate(bill.value.dueOn)}
                </p>
                <Link className="auth-link" href="/cartoes">
                  Ver cartões
                </Link>
              </>
            ) : (
              <p>Nenhuma fatura em aberto.</p>
            )
          ) : (
            <p role="alert">{bill.message}</p>
          )}
        </Card>
        <Card title={text.summary} variant="full">
          {!summary ? (
            <p role="status">{loading}</p>
          ) : summary.ok ? (
            <MoneyList
              entries={[
                { label: text.income, cents: summary.value.income, positive: true },
                { label: text.expense, cents: summary.value.expense },
                { label: text.remaining, cents: summary.value.surplus },
                { label: "Quanto deve", cents: summary.value.owed },
              ]}
            />
          ) : (
            <Link className="auth-link" href="/entrar">
              Entrar
            </Link>
          )}
        </Card>
      </div>
    </>
  );
}
