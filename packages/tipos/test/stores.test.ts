import { describe, expect, it } from "vitest";
import {
  EntryItem,
  EntryItems,
  MAX_ENTRY_ITEMS,
  MAX_ITEM_QUANTITY_MILLI,
  MAX_STORE_NAME,
  StoreName,
  storeKey,
} from "../src/index.js";

const rice = { name: "Arroz 5kg", quantityMilli: 2_000, unitPrice: 2_790 };

describe("contrato da loja", () => {
  it("limpa os espaços do nome e confere o tamanho depois", () => {
    expect(StoreName.parse("  Pão   Bom ")).toBe("Pão Bom");
    expect(StoreName.safeParse("   ").success).toBe(false);
    expect(StoreName.safeParse("\u0301").success).toBe(false);
    expect(StoreName.safeParse(` ${"x".repeat(MAX_STORE_NAME)} `).success).toBe(true);
    expect(StoreName.safeParse("x".repeat(MAX_STORE_NAME + 1)).success).toBe(false);
  });

  it("maiúscula, acento e espaço a mais dão a mesma chave; outro nome, não", () => {
    expect(storeKey("  PÃO   Bom ")).toBe("pao bom");
    expect(storeKey("Pa\u0303o bom")).toBe(storeKey("pão bom"));
    expect(storeKey("C&A")).not.toBe(storeKey("CA"));
  });
});

describe("contrato dos itens da compra", () => {
  it("aceita quantidade quebrada em milésimos e limpa o nome", () => {
    expect(
      EntryItem.parse({ name: " Queijo  prato ", quantityMilli: 532, unitPrice: 5_490 }),
    ).toEqual({ name: "Queijo prato", quantityMilli: 532, unitPrice: 5_490 });
  });

  it("recusa nome vazio, zero, número quebrado, exagero e campo a mais", () => {
    for (const wrong of [
      { name: "  " },
      { quantityMilli: 0 },
      { quantityMilli: 0.5 },
      { quantityMilli: MAX_ITEM_QUANTITY_MILLI + 1 },
      { unitPrice: 0 },
      { unitPrice: -1 },
      { extra: 1 },
    ])
      expect(EntryItem.safeParse({ ...rice, ...wrong }).success, JSON.stringify(wrong)).toBe(false);
  });

  it("vai de nenhum item ao limite, e o mesmo nome pode repetir", () => {
    expect(EntryItems.safeParse([]).success).toBe(true);
    expect(EntryItems.safeParse(Array(MAX_ENTRY_ITEMS).fill(rice)).success).toBe(true);
    expect(EntryItems.safeParse(Array(MAX_ENTRY_ITEMS + 1).fill(rice)).success).toBe(false);
  });
});
