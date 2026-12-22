"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cardsClient, type CardView } from "./client";
import { cardCopy as text } from "./copy";
import { PurchaseForm } from "./invoices";

/** Compra no cartão pelo lançamento rápido (#351): escolhe o cartão e usa o formulário das faturas. */
export function QuickPurchase() {
  const client = useMemo(() => cardsClient(), []);
  const [cards, setCards] = useState<CardView[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void client.list().then((result) => {
      if (result.ok) setCards(result.value);
      else setError(result.message);
    });
  }, [client]);

  if (error)
    return (
      <p className="card-error" role="alert">
        {error}
      </p>
    );
  if (!cards) return <p className="muted">{text.loadingCards}</p>;
  if (cards.length === 0)
    return (
      <>
        <p>{text.empty}</p>
        <Link className="auth-link" href="/cartoes">
          {text.add}
        </Link>
      </>
    );
  return <PurchaseForm client={client} cards={cards} showCard />;
}
