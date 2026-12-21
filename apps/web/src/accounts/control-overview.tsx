"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, Money, MoneyList } from "../components";
import { entriesClient, type CategoryOption, type EntryView, type Result } from "../entries/client";
import { entriesCopy } from "../entries/copy";
import { addMonths, brDate } from "../entries/money";
import { accountsClient, type AccountList } from "./client";
import { accountsCopy as text } from "./copy";

// Resumo da aba Controle (M2-17): saldo das contas e os últimos lançamentos, com dados de verdade.

const RECENT = 5;

interface RecentEntry {
  entry: EntryView;
  label: string;
}

async function recentEntries(): Promise<Result<RecentEntry[]>> {
  const today = todayInSaoPaulo(new Date());
  const client = entriesClient(today);
  // Até hoje, para parcela e conta futura não passarem na frente; três meses bastam para "últimos".
  const from = `${addMonths(today.slice(0, 7), -2)}-01`;
  const [page, categories] = await Promise.all([client.list(from, today), client.categories()]);
  if (!page.ok) return page;
  const all: CategoryOption[] = categories.ok
    ? categories.value.flatMap((category) => [category, ...category.children])
    : [];
  return {
    ok: true,
    value: page.value.items.slice(0, RECENT).map((entry) => ({
      entry,
      label:
        entry.description ??
        all.find((category) => category.id === entry.categoryId)?.name ??
        entriesCopy.kinds[entry.kind],
    })),
  };
}

export function ControlOverview() {
  const [accounts, setAccounts] = useState<Result<AccountList> | null>(null);
  const [recent, setRecent] = useState<Result<RecentEntry[]> | null>(null);

  useEffect(() => {
    let live = true;
    void accountsClient()
      .list(false)
      .then((result) => {
        if (live) setAccounts(result);
      });
    void recentEntries().then((result) => {
      if (live) setRecent(result);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="grid">
      <Card title={text.title}>
        {!accounts ? (
          <p role="status">{text.loading}</p>
        ) : !accounts.ok ? (
          <p role="alert">{accounts.message}</p>
        ) : accounts.value.items.length === 0 ? (
          <>
            <p>{text.empty}</p>
            <Link className="auth-link" href="/contas">
              {text.addFirst}
            </Link>
          </>
        ) : (
          <>
            <MoneyList
              entries={accounts.value.items.map(({ name, balance }) => ({
                label: name,
                cents: balance,
              }))}
            />
            <p>
              {text.total}: <Money cents={accounts.value.total} />
            </p>
            <Link className="auth-link" href="/contas">
              {text.viewAll}
            </Link>
          </>
        )}
      </Card>
      <Card title={text.recent}>
        {!recent ? (
          <p role="status">{text.loading}</p>
        ) : !recent.ok ? (
          <p role="alert">{recent.message}</p>
        ) : (
          <>
            {recent.value.length === 0 ? (
              <p>{text.noRecent}</p>
            ) : (
              <ul className="rows">
                {recent.value.map(({ entry, label }) => (
                  <li key={entry.id}>
                    <span>
                      {label}
                      <small>
                        {" · "}
                        {brDate(entry.date)}
                        {!entry.paid &&
                          ` · ${entry.kind === "income" ? entriesCopy.toReceive(null) : entriesCopy.toPay(null)}`}
                      </small>
                    </span>
                    <Money
                      cents={entry.kind === "expense" ? -entry.amount : entry.amount}
                      className={entry.kind === "income" ? "positive" : ""}
                    />
                  </li>
                ))}
              </ul>
            )}
            <Link className="auth-link" href="/lancamentos">
              {text.viewEntries}
            </Link>
          </>
        )}
      </Card>
    </div>
  );
}
