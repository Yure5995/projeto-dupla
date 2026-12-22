"use client";

import { formatBRL, invoiceForPurchase, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useReady } from "../ready";
import { Card, Money } from "../components";
import { parseReais } from "../entries/money";
import { cardsClient, type CardView } from "./client";
import { cardCopy as text } from "./copy";
import { Invoices } from "./invoices";
import styles from "./cards.module.css";

// Cadastro e lista de cartões (M2-08, RF-CAR-01). As faturas e o limite disponível abrem por cartão (M2-10).

const brDate = (date: string) => date.split("-").reverse().join("/");

function parseDay(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^\d{1,2}$/.test(value)) return null;
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
}

const billingDays = [
  { name: "closingDay", label: text.closing },
  { name: "dueDay", label: text.due },
];

function NextInvoice({ card }: { card: CardView }) {
  const invoice = invoiceForPurchase(
    { closingDay: card.closingDay, dueDay: card.dueDay },
    todayInSaoPaulo(new Date()),
  );
  return <small>{text.invoice(brDate(invoice.closesOn), brDate(invoice.dueOn))}</small>;
}

/** `openCard`: o cartão que já abre com as faturas à vista. */
export function Cards({ openCard = null }: { openCard?: string | null }) {
  const client = useMemo(() => cardsClient(), []);
  const [cards, setCards] = useState<CardView[]>([]);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [listStatus, setListStatus] = useState("");
  const [undoId, setUndoId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(openCard);
  const open = cards.find((card) => card.id === openId) ?? null;
  const ready = useReady();

  useEffect(() => {
    void client.list(true).then((result) => {
      if (result.ok) setCards(result.value);
      else setListError(result.message);
    });
  }, [client]);

  // Quem veio de um lançamento cai direto nas faturas, que ficam abaixo da lista de cartões.
  const arrived = openCard !== null && cards.some((card) => card.id === openCard);
  useEffect(() => {
    if (arrived) document.getElementById("faturas")?.focus();
  }, [arrived]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const creditLimit = parseReais(String(data.get("limit") ?? ""));
    const closingDay = parseDay(data.get("closingDay"));
    const dueDay = parseDay(data.get("dueDay"));
    if (!name) return setError(text.badName);
    if (creditLimit === null) return setError(text.badLimit);
    if (closingDay === null || dueDay === null) return setError(text.badDay);
    setBusy(true);
    const result = await client.create({ name, creditLimit, closingDay, dueDay });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setCards((current) => [...current, result.value]);
    setError("");
    setStatus(text.saved(result.value.name));
    form.reset();
  }

  async function setArchived(card: CardView, archived: boolean) {
    setListError("");
    setListStatus("");
    setUndoId(null);
    setBusy(true);
    const result = await client.setArchived(card, archived);
    setBusy(false);
    if (!result.ok) {
      setListError(result.message);
      // Mudou em outro aparelho: traz a versão nova para a pessoa tentar de novo.
      const fresh = await client.list(true);
      if (fresh.ok) setCards(fresh.value);
      return;
    }
    setConfirmingId(null);
    // Fora da lista, as faturas dele também saem da tela.
    if (archived && !showArchived && openId === card.id) setOpenId(null);
    setCards((current) => current.map((item) => (item.id === card.id ? result.value : item)));
    setListStatus(archived ? text.archived(card.name) : text.unarchived(card.name));
    setUndoId(archived ? card.id : null);
  }

  function cancelArchive(card: CardView) {
    setConfirmingId(null);
    document.getElementById(`arquivar-${card.id}`)?.focus();
  }

  const archivedCount = cards.filter((card) => card.archived).length;
  const visible = cards.filter((card) => showArchived || !card.archived);
  const undoCard = cards.find((card) => card.id === undoId && card.archived);

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <div className="grid cards-grid">
        <Card title={text.list} variant="full">
          {listError && (
            <p className="card-error" role="alert">
              {listError}
            </p>
          )}
          <p className={styles.status} role="status">
            {listStatus}
            {undoCard && (
              <button
                type="button"
                className={styles.undo}
                disabled={busy}
                autoFocus
                onClick={() => void setArchived(undoCard, false)}
              >
                {text.undo}
              </button>
            )}
          </p>
          {archivedCount > 0 && (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) => {
                  setShowArchived(event.target.checked);
                  if (!event.target.checked && open?.archived) setOpenId(null);
                }}
              />
              {text.showArchived(archivedCount)}
            </label>
          )}
          {visible.length === 0 ? (
            <p>{archivedCount > 0 ? text.onlyArchived : text.empty}</p>
          ) : (
            <ul className="card-list">
              {visible.map((card) => (
                <li key={card.id}>
                  <div>
                    <strong>{card.name}</strong>
                    <small>{text.dates(card.closingDay, card.dueDay)}</small>
                    {card.archived ? (
                      <small>{text.archivedTag}</small>
                    ) : (
                      <NextInvoice card={card} />
                    )}
                  </div>
                  <div className="card-list-side">
                    <span className="muted">{text.creditLimit}</span>
                    <Money cents={card.creditLimit} />
                    <button
                      type="button"
                      aria-expanded={openId === card.id}
                      onClick={() => setOpenId(openId === card.id ? null : card.id)}
                    >
                      {openId === card.id ? text.hideInvoices : text.showInvoices}
                    </button>
                    <button
                      type="button"
                      id={`arquivar-${card.id}`}
                      disabled={busy}
                      aria-label={
                        card.archived
                          ? text.unarchiveLabel(card.name)
                          : text.archiveLabel(card.name)
                      }
                      onClick={() =>
                        card.archived ? void setArchived(card, false) : setConfirmingId(card.id)
                      }
                    >
                      {card.archived ? text.unarchive : text.archive}
                    </button>
                  </div>
                  {confirmingId === card.id && !card.archived && (
                    <div
                      className={styles.confirm}
                      role="group"
                      aria-label={text.archiveQuestion(card.name)}
                    >
                      <strong>{text.archiveQuestion(card.name)}</strong>
                      <p>{text.archiveHint}</p>
                      <div className={styles.actions}>
                        <button
                          type="button"
                          className={styles.danger}
                          disabled={busy}
                          onClick={() => void setArchived(card, true)}
                        >
                          {text.archiveConfirm}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          autoFocus
                          onClick={() => cancelArchive(card)}
                        >
                          {text.cancel}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {open && (
          <div id="faturas" className="full" tabIndex={-1}>
            <Invoices key={open.id} card={open} client={client} />
          </div>
        )}
        <Card title={text.add} variant="full">
          <form
            className="auth-form card-form"
            method="post"
            onSubmit={(event) => void add(event)}
            onInput={() => setError("")}
          >
            <label>
              {text.name}
              <input name="name" required maxLength={80} placeholder={text.namePlaceholder} />
            </label>
            <label>
              {text.limit}
              <input
                name="limit"
                required
                inputMode="decimal"
                placeholder={text.limitPlaceholder}
                onBlur={({ currentTarget }) => {
                  const cents = parseReais(currentTarget.value);
                  if (cents !== null)
                    currentTarget.value = formatBRL(moneyCentsSchema.parse(cents));
                }}
              />
            </label>
            <div className="card-days">
              {billingDays.map(({ name, label }) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    pattern="0?[1-9]|[12][0-9]|3[01]"
                    placeholder={text.dayPlaceholder}
                    aria-describedby="card-days-hint"
                    required
                    onInput={({ currentTarget }) => {
                      currentTarget.value = currentTarget.value.replace(/\D/g, "");
                    }}
                    onPaste={(event) => {
                      event.preventDefault();
                      const day = event.clipboardData.getData("text").trim();
                      if (parseDay(day) === null) return setError(text.badDay);
                      event.currentTarget.value = day;
                      setError("");
                    }}
                    onBlur={({ currentTarget }) => {
                      const day = parseDay(currentTarget.value);
                      if (day !== null) currentTarget.value = String(day).padStart(2, "0");
                    }}
                  />
                </label>
              ))}
            </div>
            <small id="card-days-hint" className="muted">
              {text.daysHint}
            </small>
            {error && (
              <p className="card-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="auth-link" disabled={!ready || busy}>
              {busy ? text.saving : text.add}
            </button>
            <p className="auth-status" role="status">
              {status}
            </p>
          </form>
        </Card>
      </div>
    </>
  );
}
