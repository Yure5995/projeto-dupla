"use client";

import { revolvingCost, todayInSaoPaulo } from "@rumo/motor";
import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Money } from "../components";
import { entriesClient, type AccountOption } from "../entries/client";
import { centsToInput, parseCents } from "../entries/money";
import type { CardView, CardsClient, InvoiceView, Settlement } from "./client";

export function InvoiceSettlement({
  card,
  client,
  invoice,
  onSaved,
}: {
  card: CardView;
  client: CardsClient;
  invoice: InvoiceView;
  onSaved: () => Promise<void>;
}) {
  const [mode, setMode] = useState<Settlement["kind"]>("payment");
  const [today] = useState(() => todayInSaoPaulo(new Date()));
  const [accountsClient] = useState(() => entriesClient(today));
  const [accounts, setAccounts] = useState<AccountOption[] | null>(null);
  const [accountError, setAccountError] = useState("");
  const [amountText, setAmountText] = useState(centsToInput(invoice.total));
  const [rateText, setRateText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<{ signature: string; key: string } | null>(null);
  const amount = parseCents(amountText);
  const partial = mode === "payment" && amount !== null && amount < invoice.total;
  const rate = basisPointsSchema.safeParse(rateText.trim() === "0" ? 0 : parseCents(rateText));
  const quote =
    partial && rate.success && amount > 0
      ? revolvingCost({
          card: { closingDay: card.closingDay, dueDay: card.dueDay },
          month: invoice.month,
          invoiceTotal: moneyCentsSchema.parse(invoice.total),
          payment: moneyCentsSchema.parse(amount),
          monthlyRate: rate.data,
        })
      : null;

  useEffect(() => {
    void accountsClient.accounts().then((result) => {
      if (result.ok) setAccounts(result.value);
      else setAccountError(result.message);
    });
  }, [accountsClient]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const date = String(data.get("date") ?? "");
    if (amount === null || amount <= 0 || amount > invoice.total)
      return setError("Informe um valor maior que zero e até o total da fatura.");
    if (!date || date > today) return setError("Escolha a data do pagamento ou do crédito.");
    const fromAccountId = String(data.get("fromAccountId") ?? "");
    const description = String(data.get("description") ?? "").trim();
    if (mode === "payment" && !fromAccountId) return setError("Escolha a conta de origem.");
    if (partial && (!quote || data.get("acceptEstimate") !== "on"))
      return setError("Informe a taxa mensal e confirme a estimativa do rotativo.");
    if (mode === "credit" && !description) return setError("Descreva o estorno ou crédito.");

    const input: Settlement =
      mode === "payment"
        ? { kind: mode, amount, date, fromAccountId }
        : { kind: mode, amount, date, description };
    const signature = JSON.stringify(input);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setNotice("");
    const result = await client.settle(card, invoice.month, input, request.current.key);
    if (result.ok) {
      request.current = null;
      setNotice(mode === "payment" ? "Pagamento registrado." : "Crédito registrado.");
      setAmountText(centsToInput(invoice.total - amount));
      await onSaved();
    } else setError(result.message);
    setBusy(false);
  }

  return (
    <details>
      <summary>Pagar fatura ou registrar crédito</summary>
      <form className="auth-form card-form" onSubmit={(event) => void save(event)}>
        <fieldset className="auth-form" disabled={busy}>
          <label>
            Operação
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value === "credit" ? "credit" : "payment")}
            >
              <option value="payment">Pagamento</option>
              <option value="credit">Estorno ou crédito</option>
            </select>
          </label>
          {mode === "payment" ? (
            <label>
              Conta de origem
              <select name="fromAccountId" required defaultValue="">
                <option value="">{accounts ? "Escolha a conta" : "Carregando…"}</option>
                {accounts?.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
              {accountError && <small role="alert">{accountError}</small>}
            </label>
          ) : (
            <label>
              Descrição <input name="description" required maxLength={140} />
            </label>
          )}
          <label>
            Valor (R$){" "}
            <input
              required
              inputMode="decimal"
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
            />
          </label>
          <label>
            Data <input name="date" type="date" defaultValue={today} max={today} required />
          </label>
          {partial && (
            <>
              <label>
                Taxa mensal do rotativo (%){" "}
                <input
                  inputMode="decimal"
                  required
                  placeholder="14,50"
                  value={rateText}
                  onChange={(event) => setRateText(event.target.value)}
                />
              </label>
              {quote && (
                <>
                  <p>
                    Saldo que fica em aberto: <Money cents={quote.unpaid} />. Juros e IOF estimados:{" "}
                    <Money cents={quote.cost} />.
                  </p>
                  <label className="auth-check" key={`${amount}-${rateText}`}>
                    <input name="acceptEstimate" type="checkbox" required /> Li a estimativa do
                    rotativo.
                  </label>
                </>
              )}
            </>
          )}
          <button type="submit" disabled={mode === "payment" && !accounts?.length}>
            {busy ? "Salvando…" : "Registrar"}
          </button>
        </fieldset>
        {error && (
          <p className="card-error" role="alert">
            {error}
          </p>
        )}
        <p role="status">{notice}</p>
      </form>
    </details>
  );
}
