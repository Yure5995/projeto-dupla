import { describe, expect, it } from "vitest";
import { civilDateSchema, moneyCentsSchema, paginationSchema } from "../src/index.js";

describe("contratos compartilhados", () => {
  it("aceita apenas centavos inteiros representáveis no JSON", () => {
    expect(moneyCentsSchema.parse(-300)).toBe(-300);
    expect(moneyCentsSchema.safeParse(0.1).success).toBe(false);
    expect(moneyCentsSchema.safeParse(Number.MAX_SAFE_INTEGER + 1).success).toBe(false);
  });

  it("valida a data civil e a paginação", () => {
    expect(civilDateSchema.safeParse("2028-02-29").success).toBe(true);
    expect(civilDateSchema.safeParse("2027-02-29").success).toBe(false);
    expect(paginationSchema.safeParse({ page: 0, pageSize: 30 }).success).toBe(false);
  });
});
