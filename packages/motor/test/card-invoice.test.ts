import { civilDateSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { invoiceForMonth, invoiceForPurchase, upcomingInvoices } from "../src/index.js";

// Casos conferidos à mão num calendário (RNF-MOT-04). 2028 é bissexto; 2027 não.
const d = (value: string) => civilDateSchema.parse(value);
const buy = (closingDay: number, dueDay: number, date: string) =>
  invoiceForPurchase({ closingDay, dueDay }, d(date));

describe("fatura certa (M1-01)", () => {
  it("compra antes do fechamento entra na fatura do mês; vencimento depois do fechamento no mesmo mês", () => {
    expect(buy(5, 15, "2027-03-04")).toEqual({
      month: "2027-03",
      opensOn: "2027-02-05",
      closesOn: "2027-03-05",
      dueOn: "2027-03-15",
    });
  });

  it("compra no dia do fechamento já vai para a fatura seguinte", () => {
    expect(buy(5, 15, "2027-03-05")).toMatchObject({ month: "2027-04", closesOn: "2027-04-05" });
    expect(buy(5, 15, "2027-03-06").month).toBe("2027-04");
  });

  it("vencimento antes do fechamento cai no mês seguinte", () => {
    expect(buy(25, 5, "2027-03-10")).toMatchObject({
      month: "2027-03",
      closesOn: "2027-03-25",
      dueOn: "2027-04-05",
    });
    // Mesmo dia de fechamento e vencimento: vence um mês depois.
    expect(buy(10, 10, "2027-03-01").dueOn).toBe("2027-04-10");
  });

  it("dia 31 vira o último dia em mês curto, e volta para 31 no mês seguinte", () => {
    expect(invoiceForMonth({ closingDay: 31, dueDay: 10 }, "2027-02")).toEqual({
      month: "2027-02",
      opensOn: "2027-01-31",
      closesOn: "2027-02-28",
      dueOn: "2027-03-10",
    });
    expect(invoiceForMonth({ closingDay: 31, dueDay: 10 }, "2027-03")).toMatchObject({
      opensOn: "2027-02-28",
      closesOn: "2027-03-31",
    });
    expect(invoiceForMonth({ closingDay: 30, dueDay: 10 }, "2027-04").closesOn).toBe("2027-04-30");
  });

  it("fevereiro: 28 no ano comum e 29 no bissexto", () => {
    expect(buy(30, 8, "2027-02-27").closesOn).toBe("2027-02-28");
    expect(buy(30, 8, "2027-02-28").month).toBe("2027-03");
    expect(buy(30, 8, "2028-02-28").closesOn).toBe("2028-02-29");
    expect(buy(30, 8, "2028-02-29").month).toBe("2028-03");
    // Vencimento dia 30 numa fatura que vence em fevereiro.
    expect(invoiceForMonth({ closingDay: 20, dueDay: 30 }, "2028-02").dueOn).toBe("2028-02-29");
    expect(invoiceForMonth({ closingDay: 31, dueDay: 30 }, "2027-01").dueOn).toBe("2027-02-28");
  });

  it("vencimento nunca cai no dia do fechamento, nem em fevereiro", () => {
    expect(invoiceForMonth({ closingDay: 28, dueDay: 30 }, "2027-01")).toMatchObject({
      closesOn: "2027-01-28",
      dueOn: "2027-01-30",
    });
    expect(invoiceForMonth({ closingDay: 28, dueDay: 30 }, "2027-02")).toMatchObject({
      closesOn: "2027-02-28",
      dueOn: "2027-03-30",
    });
    expect(invoiceForMonth({ closingDay: 29, dueDay: 31 }, "2027-02")).toMatchObject({
      closesOn: "2027-02-28",
      dueOn: "2027-03-31",
    });
    // No bissexto, 29 fecha em 29/02 e 31 vira 29/02 também: vai para março.
    expect(invoiceForMonth({ closingDay: 29, dueDay: 31 }, "2028-02").dueOn).toBe("2028-03-31");
    expect(invoiceForMonth({ closingDay: 28, dueDay: 30 }, "2028-02").dueOn).toBe("2028-02-29");
    for (const month of ["2027-01", "2027-02", "2027-04", "2028-02"]) {
      for (const [closingDay, dueDay] of [
        [28, 30],
        [29, 31],
        [30, 31],
        [31, 10],
      ] as const) {
        const invoice = invoiceForMonth({ closingDay, dueDay }, month);
        expect(invoice.dueOn > invoice.closesOn).toBe(true);
      }
    }
  });

  it("virada do ano", () => {
    expect(buy(28, 7, "2027-12-28")).toMatchObject({
      month: "2028-01",
      closesOn: "2028-01-28",
      dueOn: "2028-02-07",
    });
    expect(invoiceForMonth({ closingDay: 3, dueDay: 12 }, "2028-01").opensOn).toBe("2027-12-03");
  });

  it("cada dia de compra cai em exatamente uma fatura, sem buraco nem sobreposição", () => {
    const card = { closingDay: 31, dueDay: 9 };
    let day = new Date(Date.UTC(2027, 0, 1));
    for (let i = 0; i < 800; i += 1) {
      const date = d(day.toISOString().slice(0, 10));
      const invoice = invoiceForPurchase(card, date);
      expect(date >= invoice.opensOn && date < invoice.closesOn).toBe(true);
      day = new Date(day.getTime() + 86_400_000);
    }
  });

  it("lista a fatura aberta hoje e as próximas", () => {
    const list = upcomingInvoices({ closingDay: 5, dueDay: 15 }, d("2027-12-05"), 3);
    expect(list.map((i) => i.month)).toEqual(["2028-01", "2028-02", "2028-03"]);
    expect(() => upcomingInvoices({ closingDay: 5, dueDay: 15 }, d("2027-12-05"), 0)).toThrow(
      RangeError,
    );
  });

  it("recusa dia fora de 1 a 31 e mês inválido", () => {
    expect(() => buy(0, 10, "2027-01-01")).toThrow();
    expect(() => buy(10, 32, "2027-01-01")).toThrow();
    expect(() => invoiceForMonth({ closingDay: 5, dueDay: 15 }, "2027-13")).toThrow(RangeError);
  });

  it("mesma entrada, mesmo resultado", () => {
    expect(buy(12, 20, "2027-06-30")).toEqual(buy(12, 20, "2027-06-30"));
  });
});
