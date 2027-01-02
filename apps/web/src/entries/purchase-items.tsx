"use client";

import { formatBRL, itemsTotal, itemTotal } from "@rumo/motor";
import {
  EntryItem,
  MAX_ENTRY_ITEMS,
  MAX_ITEM_NAME,
  MAX_STORE_NAME,
  moneyCentsSchema,
} from "@rumo/tipos";
import type { EntryItemView } from "@rumo/tipos";
import { useState } from "react";
import type { EntryView } from "./client";
import { entriesCopy as text } from "./copy";
import styles from "./entries.module.css";
import { centsToInput, parseCents, parseQuantity, quantityToInput } from "./money";

// Loja e itens de uma compra (#441), opcionais: quem não usa só vê um botão a mais no formulário.
// A soma dos itens pode ser diferente do valor do lançamento (desconto, taxa): a tela avisa e deixa salvar.

/** Um item como está na tela: a quantidade e o preço ainda são o texto digitado. */
interface ItemLine {
  key: number;
  name: string;
  quantity: string;
  price: string;
}

export interface Purchase {
  storeName: string;
  lines: ItemLine[];
}

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

const blankLine = (key: number): ItemLine => ({ key, name: "", quantity: "1", price: "" });
const isBlank = (line: ItemLine) => !line.name.trim() && !line.price.trim();

export const startPurchase = (): Purchase => ({ storeName: "", lines: [blankLine(1)] });

/** A loja e os itens de um lançamento salvo; `null` quando ele não tem nenhum dos dois. */
export function purchaseFrom(entry: EntryView | null): Purchase | null {
  const items = entry?.items ?? [];
  if (!entry?.store && items.length === 0) return null;
  return {
    storeName: entry?.store?.name ?? "",
    lines: items.map((item, index) => ({
      key: index + 1,
      name: item.name,
      quantity: quantityToInput(item.quantityMilli),
      price: centsToInput(item.unitPrice),
    })),
  };
}

/** O item pronto para a API; `null` enquanto faltar algo ou passar do limite. */
function readLine(line: ItemLine): EntryItemView | null {
  const item = EntryItem.safeParse({
    name: line.name,
    quantityMilli: parseQuantity(line.quantity),
    unitPrice: parseCents(line.price),
  });
  return item.success ? item.data : null;
}

/** Quanto deu a linha, mesmo antes de a pessoa dar nome ao item. */
const lineTotal = (line: ItemLine) => {
  const item = readLine({ ...line, name: line.name.trim() || "-" });
  return item && itemTotal(item);
};

/** A loja e os itens prontos para a API, ou a frase que diz o que falta. Linha em branco não conta. */
export function readPurchase(
  purchase: Purchase,
): { storeName?: string; items: EntryItemView[] } | string {
  const items: EntryItemView[] = [];
  for (const [index, line] of purchase.lines.entries()) {
    if (isBlank(line)) continue;
    const item = readLine(line);
    if (!item) return text.itemIncomplete(index + 1);
    items.push(item);
  }
  const storeName = purchase.storeName.trim();
  return { ...(storeName ? { storeName } : {}), items };
}

function sumText(lines: ItemLine[], total: number | null): string {
  const sum = lines.reduce((all, line) => all + (lineTotal(line) ?? 0), 0);
  if (sum === 0) return "";
  if (total === null) return text.itemsSum(brl(sum));
  if (sum === total) return text.itemsSumMatches(brl(sum));
  return sum > total
    ? text.itemsSumOver(brl(sum), brl(sum - total))
    : text.itemsSumUnder(brl(sum), brl(total - sum));
}

export function PurchaseItems({
  purchase,
  total,
  isNew,
  onChange,
  onRemove,
}: {
  purchase: Purchase;
  /** Valor do lançamento em centavos; `null` enquanto não for um valor válido. */
  total: number | null;
  /** A pessoa acabou de abrir esta parte: o foco vai para a loja, porque o botão que ela tocou sumiu. */
  isNew: boolean;
  onChange: (purchase: Purchase) => void;
  /** Tirar a loja e os itens do lançamento. */
  onRemove: () => void;
}) {
  const { lines } = purchase;
  const [added, setAdded] = useState<number | null>(null);
  const setLines = (next: ItemLine[]) => onChange({ ...purchase, lines: next });
  const change = (key: number, changes: Partial<ItemLine>) =>
    setLines(lines.map((line) => (line.key === key ? { ...line, ...changes } : line)));

  return (
    <fieldset className={styles.split}>
      <legend>{text.purchaseTitle}</legend>
      <label>
        {text.store}
        <input
          maxLength={MAX_STORE_NAME}
          autoComplete="off"
          placeholder={text.storePlaceholder}
          value={purchase.storeName}
          autoFocus={isNew}
          onChange={(event) => onChange({ ...purchase, storeName: event.target.value })}
        />
      </label>
      {lines.map((line, index) => {
        const sum = lineTotal(line);
        return (
          <div
            key={line.key}
            className={styles.itemLine}
            role="group"
            aria-label={text.itemPart(index + 1)}
          >
            <label>
              {text.itemName}
              <input
                maxLength={MAX_ITEM_NAME}
                autoComplete="off"
                placeholder={text.itemNamePlaceholder}
                value={line.name}
                autoFocus={line.key === added}
                onChange={(event) => change(line.key, { name: event.target.value })}
              />
            </label>
            <label>
              {text.itemQuantity}
              <input
                inputMode="decimal"
                autoComplete="off"
                value={line.quantity}
                onChange={(event) => change(line.key, { quantity: event.target.value })}
              />
            </label>
            <label>
              {text.itemPrice}
              <input
                inputMode="decimal"
                autoComplete="off"
                value={line.price}
                onChange={(event) => change(line.key, { price: event.target.value })}
              />
            </label>
            <span className="muted">{sum !== null && text.itemTotal(brl(sum))}</span>
            <button
              type="button"
              className={styles.button}
              aria-label={text.itemRemove(index + 1)}
              onClick={() => setLines(lines.filter((other) => other.key !== line.key))}
            >
              {text.remove}
            </button>
          </div>
        );
      })}
      <small className="muted">{text.itemsHint}</small>
      <p className={styles.splitBalance} aria-live="polite">
        {sumText(lines, total)}
      </p>
      <div className={styles.actions}>
        {lines.length < MAX_ENTRY_ITEMS && (
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              const key = Math.max(0, ...lines.map((line) => line.key)) + 1;
              setAdded(key);
              setLines([...lines, blankLine(key)]);
            }}
          >
            {text.itemAdd}
          </button>
        )}
        <button type="button" className={styles.button} onClick={onRemove}>
          {text.purchaseRemove}
        </button>
      </div>
    </fieldset>
  );
}

/** A loja e os itens no detalhe do lançamento. Sem nenhum dos dois, não mostra nada. */
export function PurchaseDetail({ entry }: { entry: EntryView }) {
  const items = entry.items ?? [];
  return (
    <>
      {entry.store && <p className={styles.store}>{text.storeOf(entry.store.name)}</p>}
      {items.length > 0 && (
        <details className={styles.items}>
          <summary>{text.itemsCount(items.length, brl(itemsTotal(items)))}</summary>
          <ul>
            {items.map((item, index) => (
              <li key={index}>
                <span>
                  {item.name}
                  {item.quantityMilli !== 1_000 && (
                    <small className="muted">
                      {text.itemMath(quantityToInput(item.quantityMilli), brl(item.unitPrice))}
                    </small>
                  )}
                </span>
                <span>{brl(itemTotal(item))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
