import { civilDateSchema } from "@rumo/tipos";
import type { MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { detectSubscriptions, subscriptionKey } from "../src/index.js";
import type { DetectionCharge } from "../src/index.js";

// Possíveis assinaturas nos lançamentos importados (M3-28, RF-ASS-02).

const date = (value: string) => civilDateSchema.parse(value);
const today = date("2026-12-18");
let next = 1;
const charge = (day: string, amount: number, description: string): DetectionCharge => ({
  id: `c${String(next++).padStart(3, "0")}`,
  date: date(day),
  amount: amount as MoneyCents,
  description,
});

describe("chave da assinatura", () => {
  it("tira acento, pontuação e as palavras com número", () => {
    expect(subscriptionKey("PAG*Netflix 12/11")).toBe("pag netflix");
    expect(subscriptionKey("Academia Corpo São   José - parc 03")).toBe(
      "academia corpo sao jose parc",
    );
    expect(subscriptionKey("123456 / 11-2026")).toBe("");
  });
});

describe("possíveis assinaturas", () => {
  it("mensal: duas cobranças com um mês entre elas, mesmo com data e código diferentes na descrição", () => {
    const first = charge("2026-11-12", 3_990, "NETFLIX.COM 12/11 8812");
    const second = charge("2026-12-12", 3_990, "NETFLIX.COM 12/12 9913");
    const [found, ...rest] = detectSubscriptions([second, first], today);
    expect(rest).toEqual([]);
    expect(found).toEqual({
      key: "netflix com",
      frequency: "monthly",
      amount: 3_990,
      description: "NETFLIX.COM 12/12 9913",
      lastDate: "2026-12-12",
      nextDate: "2027-01-12",
      chargeIds: [first.id, second.id],
    });
  });

  it("anual: duas cobranças com um ano entre elas", () => {
    const found = detectSubscriptions(
      [
        charge("2025-12-01", 12_000, "Programa anual"),
        charge("2026-12-02", 12_900, "Programa anual"),
      ],
      today,
    );
    expect(found.map((f) => [f.frequency, f.amount, f.nextDate])).toEqual([
      ["yearly", 12_900, "2027-12-02"],
    ]);
  });

  it("uma cobrança só não basta", () => {
    expect(detectSubscriptions([charge("2026-12-05", 8_990, "Academia")], today)).toEqual([]);
  });

  it("várias no mesmo mês (mercado, comida) não são assinatura", () => {
    const found = detectSubscriptions(
      [
        charge("2026-10-20", 4_500, "iFood"),
        charge("2026-11-02", 4_500, "iFood"),
        charge("2026-11-20", 4_500, "iFood"),
        charge("2026-12-02", 4_500, "iFood"),
      ],
      today,
    );
    expect(found).toEqual([]);
  });

  it("valor muito diferente quebra a sequência; reajuste de até 20% não", () => {
    const reajuste = detectSubscriptions(
      [charge("2026-11-05", 3_990, "Música"), charge("2026-12-05", 4_590, "Música")],
      today,
    );
    expect(reajuste).toHaveLength(1);
    const diferente = detectSubscriptions(
      [charge("2026-11-05", 2_000, "Loja"), charge("2026-12-05", 9_000, "Loja")],
      today,
    );
    expect(diferente).toEqual([]);
  });

  it("compra avulsa na mesma loja, com outro valor, não atrapalha", () => {
    const found = detectSubscriptions(
      [
        charge("2026-10-08", 1_490, "Amazon"),
        charge("2026-10-21", 25_000, "Amazon"),
        charge("2026-11-08", 1_490, "Amazon"),
        charge("2026-12-08", 1_490, "Amazon"),
      ],
      today,
    );
    expect(found.map((f) => f.chargeIds.length)).toEqual([3]);
  });

  it("a sequência para quando o intervalo muda", () => {
    const found = detectSubscriptions(
      [
        charge("2026-08-10", 5_000, "Clube"),
        charge("2026-10-10", 5_000, "Clube"),
        charge("2026-11-10", 5_000, "Clube"),
        charge("2026-12-10", 5_000, "Clube"),
      ],
      today,
    );
    expect(found[0]!.chargeIds).toHaveLength(3);
  });

  it("parou de cobrar faz tempo: não pergunta", () => {
    const found = detectSubscriptions(
      [charge("2026-08-03", 2_990, "Revista"), charge("2026-09-03", 2_990, "Revista")],
      today,
    );
    expect(found).toEqual([]);
  });

  it("a próxima data é de hoje em diante, mesmo se a cobrança deste mês ainda não chegou", () => {
    const found = detectSubscriptions(
      [charge("2026-10-10", 2_990, "Nuvem"), charge("2026-11-10", 2_990, "Nuvem")],
      today,
    );
    expect(found[0]!.nextDate).toBe("2027-01-10");
    const hoje = detectSubscriptions(
      [charge("2026-10-18", 2_990, "Jogo"), charge("2026-11-18", 2_990, "Jogo")],
      today,
    );
    expect(hoje[0]!.nextDate).toBe("2026-12-18");
  });

  it("ignora valor zero e descrição sem letras, e ordena da mais recente para a mais antiga", () => {
    const found = detectSubscriptions(
      [
        charge("2026-11-01", 0, "Grátis"),
        charge("2026-12-01", 0, "Grátis"),
        charge("2026-11-02", 1_000, "0001"),
        charge("2026-12-02", 1_000, "0002"),
        charge("2026-11-03", 1_000, "Antiga"),
        charge("2026-12-03", 1_000, "Antiga"),
        charge("2026-11-15", 1_000, "Nova"),
        charge("2026-12-15", 1_000, "Nova"),
      ],
      today,
    );
    expect(found.map((f) => f.key)).toEqual(["nova", "antiga"]);
  });
});
