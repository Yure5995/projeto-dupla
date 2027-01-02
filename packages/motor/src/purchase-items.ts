import { moneyCentsSchema } from "@rumo/tipos";
import type { MoneyCents } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";

// Itens de uma compra (#441): quanto deu cada um e a soma. A quantidade vem em milésimos, para aceitar
// 0,532 kg sem número quebrado. Cada item arredonda para o centavo sozinho, como na nota do mercado.

export interface PurchaseItem {
  /** 2 unidades = 2000; 0,532 kg = 532. */
  quantityMilli: number;
  /** Preço de uma unidade (ou de um quilo, um litro), em centavos. */
  unitPrice: number;
}

/** Quanto deu um item: quantidade × preço. */
export function itemTotal({ quantityMilli, unitPrice }: PurchaseItem): MoneyCents {
  if (!Number.isSafeInteger(quantityMilli) || quantityMilli <= 0)
    throw new RangeError("A quantidade deve ser maior que zero.");
  if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0)
    throw new RangeError("O preço deve ser maior que zero.");
  return moneyCentsSchema.parse(
    Number(roundRatio(BigInt(quantityMilli) * BigInt(unitPrice), 1_000n)),
  );
}

/** A soma dos itens. Pode ser diferente do valor da compra, por causa de desconto ou taxa. */
export function itemsTotal(items: PurchaseItem[]): MoneyCents {
  return moneyCentsSchema.parse(items.reduce((sum, item) => sum + itemTotal(item), 0));
}
