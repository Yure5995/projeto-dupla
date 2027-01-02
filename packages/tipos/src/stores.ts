import { z } from "zod";
import { tagName } from "./tags.js";

// Contrato da loja e dos itens de uma compra (#441), usado pela API, pelo Swagger e pela web (RNF-API-07).
// Só vale o que a própria pessoa anotou: nada é compartilhado e nenhum preço vem de fora do Rumo (#438).

export const MAX_STORE_NAME = 60;
export const MAX_ITEM_NAME = 80;
/** Itens por compra. Uma compra grande de mercado cabe com folga. */
export const MAX_ENTRY_ITEMS = 100;
/** 9.999,999 unidades (ou quilos). */
export const MAX_ITEM_QUANTITY_MILLI = 9_999_999;
/** R$ 999.999,99 por unidade. */
export const MAX_ITEM_UNIT_PRICE = 99_999_999;

/**
 * Chave que impede duas lojas iguais no mesmo espaço: maiúscula, acento e espaço a mais contam igual.
 * "  PÃO  Bom" e "pao bom" são a mesma loja.
 */
export const storeKey = (name: string) =>
  tagName(name).normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC").toLowerCase();

/** O nome como a pessoa digitou, sem espaços sobrando. */
export const StoreName = z
  .string()
  .transform(tagName)
  .pipe(
    z
      .string()
      .max(MAX_STORE_NAME, `Use até ${MAX_STORE_NAME} letras no nome da loja`)
      .refine((name) => storeKey(name).length > 0, "Dê um nome para a loja"),
  );

/** Um item da compra. Números sempre inteiros: quantidade em milésimos e preço em centavos. */
export const EntryItem = z.strictObject({
  name: z
    .string()
    .transform(tagName)
    .pipe(
      z
        .string()
        .min(1, "Dê um nome para o item")
        .max(MAX_ITEM_NAME, `Use até ${MAX_ITEM_NAME} letras no nome do item`),
    ),
  /** 2 unidades = 2000; 0,532 kg = 532. */
  quantityMilli: z
    .int()
    .min(1, "A quantidade tem que ser maior que zero")
    .max(MAX_ITEM_QUANTITY_MILLI, "A quantidade é grande demais"),
  /** Preço de uma unidade (ou de um quilo, um litro), em centavos. */
  unitPrice: z
    .int()
    .min(1, "O preço tem que ser maior que zero")
    .max(MAX_ITEM_UNIT_PRICE, "O preço é grande demais"),
});

/**
 * Itens de uma compra, na ordem em que a pessoa escreveu. A lista vazia tira todos. O mesmo nome pode
 * repetir, e a soma pode ser diferente do valor do lançamento (desconto, taxa).
 */
export const EntryItems = z
  .array(EntryItem)
  .max(MAX_ENTRY_ITEMS, `Use até ${MAX_ENTRY_ITEMS} itens por compra`);

/** A loja como vem no lançamento. */
export const EntryStore = z.object({ id: z.uuid(), name: z.string() });

export type EntryItemView = z.infer<typeof EntryItem>;
export type EntryStoreView = z.infer<typeof EntryStore>;
