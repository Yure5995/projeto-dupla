import { describe, expect, it } from "vitest";
import {
  CreateRuleBody,
  CreateTagBody,
  EntryTagIds,
  MAX_TAG_NAME,
  normalizeDescription,
  normalizePattern,
  tagKey,
  UpdateRuleBody,
  UpdateTagBody,
} from "../src/index.js";

const id = (n: number) => `0197f0a0-0000-7000-8000-${String(n).padStart(12, "0")}`;

describe("contrato das tags", () => {
  it("limpa os espaços do nome e confere o tamanho depois", () => {
    expect(CreateTagBody.parse({ name: "  Viagem   praia " })).toEqual({ name: "Viagem praia" });
    expect(CreateTagBody.safeParse({ name: "   " }).success).toBe(false);
    expect(CreateTagBody.safeParse({ name: ` ${"x".repeat(MAX_TAG_NAME)} ` }).success).toBe(true);
    expect(CreateTagBody.safeParse({ name: "x".repeat(MAX_TAG_NAME + 1) }).success).toBe(false);
    expect(tagKey(" REFORMA ")).toBe(tagKey("reforma"));
  });

  it("renomear exige a versão e recusa campo a mais", () => {
    expect(UpdateTagBody.safeParse({ name: "Casa" }).success).toBe(false);
    expect(UpdateTagBody.safeParse({ version: 1, name: "Casa", extra: 1 }).success).toBe(false);
  });

  it("um lançamento leva até 10 tags, sem repetir", () => {
    expect(EntryTagIds.safeParse([]).success).toBe(true);
    expect(EntryTagIds.safeParse(Array.from({ length: 11 }, (_, i) => id(i))).success).toBe(false);
    expect(EntryTagIds.safeParse([id(1), id(1)]).success).toBe(false);
  });
});

describe("contrato das regras de categoria", () => {
  it("normaliza o trecho e corta em 60 letras", () => {
    expect(normalizeDescription("  PAG*iFood  São Paulo ")).toBe("pag ifood sao paulo");
    expect(normalizePattern("a".repeat(70))).toHaveLength(60);
    expect(CreateRuleBody.parse({ pattern: " iFóod ", categoryId: id(1) }).pattern).toBe("ifood");
  });

  it("recusa trecho com menos de 2 letras ou números", () => {
    const result = CreateRuleBody.safeParse({ pattern: "é!", categoryId: id(1) });
    expect(result.error?.issues[0]?.message).toBe("Escreva pelo menos 2 letras ou números.");
  });

  it("mudar aceita só o que mudou, com a versão", () => {
    expect(UpdateRuleBody.safeParse({ version: 1 }).success).toBe(true);
    expect(UpdateRuleBody.safeParse({ pattern: "ifood" }).success).toBe(false);
  });
});
