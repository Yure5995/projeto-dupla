"use client";

import { formatBRL, fuelChoice } from "@rumo/motor";
import { Calculator, type Outcome } from "./calculator";
import { calculatorsCopy } from "./copy";
import { parseThousandths } from "./parse";

const text = calculatorsCopy.fuel;

/** Milésimos de real com as três casas da bomba: 4199 → "R$ 4,199". */
const liter = (thousandths: number) =>
  (thousandths / 1000).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 3,
  });

function compute(read: (name: string) => string): Outcome {
  const ethanolPrice = parseThousandths(read("ethanolPrice"));
  const gasolinePrice = parseThousandths(read("gasolinePrice"));
  const ethanolUse = parseThousandths(read("ethanolUse"));
  const gasolineUse = parseThousandths(read("gasolineUse"));
  if (ethanolPrice === null || gasolinePrice === null) return { error: text.badPrice };
  if (ethanolUse === null || gasolineUse === null) return { error: text.badUse };
  // km por litro em milésimos já é metros por litro, como o motor pede.
  const result = fuelChoice(
    { pricePerLiter: ethanolPrice, metersPerLiter: ethanolUse },
    { pricePerLiter: gasolinePrice, metersPerLiter: gasolineUse },
  );
  const savings = formatBRL(result.savingsPer100Km);
  const answer =
    result.better === "same"
      ? text.same
      : result.better === "ethanol"
        ? text.ethanol(savings)
        : text.gasoline(savings);
  return {
    lines: [
      answer,
      text.costs(formatBRL(result.ethanolPer100Km), formatBRL(result.gasolinePer100Km)),
      text.upTo(liter(result.ethanolWorthUpTo)),
    ],
  };
}

/** Álcool ou gasolina (RF-IDE-46). A conta é do motor. */
export function FuelCalculator() {
  const fields = [
    ["ethanolPrice", text.ethanolPrice, "4,199"],
    ["gasolinePrice", text.gasolinePrice, "5,899"],
    ["ethanolUse", text.ethanolUse, "8,5"],
    ["gasolineUse", text.gasolineUse, "12"],
  ] as const;
  return (
    <Calculator title={text.title} compute={compute}>
      {fields.map(([name, label, example]) => (
        <label key={name}>
          {label}
          <input name={name} inputMode="decimal" placeholder={example} />
        </label>
      ))}
    </Calculator>
  );
}
