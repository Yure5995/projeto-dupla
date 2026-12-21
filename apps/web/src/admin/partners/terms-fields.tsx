"use client";

import { maxFinancingMonths } from "@rumo/motor";
import styles from "../admin.module.css";
import { assetKinds, type PartnerKind, type TermsInput } from "./client";
import { assetLabels, partnersCopy } from "./copy";
import { parseFee, parseRate } from "./format";

const text = partnersCopy.partners;

/** Prazo máximo que a API aceita para cada tipo (consórcio: 240; financiamento: o do motor). */
export const maxMonthsFor = (kind: PartnerKind) =>
  kind === "consortium" ? 240 : maxFinancingMonths;

const rateFields = {
  consortium: [
    { name: "adminFeeRate", label: text.adminFee },
    { name: "reserveFundRate", label: text.reserveFund },
  ],
  financing: [
    { name: "monthlyRate", label: text.monthlyRate },
    { name: "iofRate", label: text.iof },
  ],
} as const;

const feeFields = [
  { name: "upfrontFees", label: text.upfrontFees },
  { name: "monthlyFees", label: text.monthlyFees },
] as const;

/**
 * Campos de uma linha de taxas. Os campos não são controlados: se a API recusar, o que foi digitado continua
 * na tela. `prefix` separa as linhas quando o formulário tem mais de uma.
 */
export function TermsFields({
  kind,
  prefix = "",
  today,
}: {
  kind: PartnerKind;
  prefix?: string;
  today: string;
}) {
  const field = (name: string) => `${prefix}${name}`;
  return (
    <div className={styles.fields}>
      <label>
        {text.asset}
        <select name={field("assetKind")} defaultValue="car">
          {assetKinds.map((kindOfAsset) => (
            <option key={kindOfAsset} value={kindOfAsset}>
              {assetLabels[kindOfAsset]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {text.validFrom}
        <input name={field("validFrom")} type="date" required defaultValue={today} />
      </label>
      <label>
        {`${text.maxMonths} (meses)`}
        <input
          name={field("maxMonths")}
          inputMode="numeric"
          required
          maxLength={3}
          pattern="[0-9]+"
        />
      </label>
      <label>
        {`${text.commission} (%)`}
        <input
          name={field("commissionRate")}
          inputMode="decimal"
          required
          placeholder={text.ratePlaceholder}
        />
      </label>
      {rateFields[kind].map(({ name, label }) => (
        <label key={name}>
          {`${label} (%)`}
          <input
            name={field(name)}
            inputMode="decimal"
            required
            placeholder={text.ratePlaceholder}
          />
        </label>
      ))}
      {kind === "financing" &&
        feeFields.map(({ name, label }) => (
          <label key={name}>
            {`${label} (R$)`}
            <input
              name={field(name)}
              inputMode="decimal"
              required
              placeholder={text.feePlaceholder}
            />
          </label>
        ))}
    </div>
  );
}

type Read<T> = { ok: true; value: T } | { ok: false; message: string };

/** Lê uma linha de taxas do formulário e converte % e R$ para o formato da API. */
export function readTerms(form: FormData, kind: PartnerKind, prefix = ""): Read<TermsInput> {
  const get = (name: string) => String(form.get(`${prefix}${name}`) ?? "");
  const validFrom = get("validFrom");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) return { ok: false, message: text.errors.date };
  const max = maxMonthsFor(kind);
  const maxMonths = Number(get("maxMonths"));
  if (!/^\d+$/.test(get("maxMonths").trim()) || maxMonths < 1 || maxMonths > max)
    return { ok: false, message: text.errors.months(max) };

  const rates: Record<string, number> = {};
  for (const { name, label } of [
    { name: "commissionRate", label: text.commission },
    ...rateFields[kind],
  ]) {
    const value = parseRate(get(name));
    if (value === null) return { ok: false, message: text.errors.rate(label) };
    rates[name] = value;
  }
  const assetKind = assetKinds.find((item) => item === get("assetKind")) ?? "car";
  const base = { assetKind, validFrom, maxMonths, commissionRate: rates.commissionRate! };
  if (kind === "consortium") {
    return {
      ok: true,
      value: {
        ...base,
        adminFeeRate: rates.adminFeeRate!,
        reserveFundRate: rates.reserveFundRate!,
      },
    };
  }
  const fees: Record<string, number> = {};
  for (const { name, label } of feeFields) {
    const value = parseFee(get(name));
    if (value === null) return { ok: false, message: text.errors.fee(label) };
    fees[name] = value;
  }
  return {
    ok: true,
    value: {
      ...base,
      monthlyRate: rates.monthlyRate!,
      iofRate: rates.iofRate!,
      upfrontFees: fees.upfrontFees!,
      monthlyFees: fees.monthlyFees!,
    },
  };
}
