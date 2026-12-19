"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card, Money } from "../components";
import { addMonths, brDate, monthLabel } from "../entries/money";
import type { GoalView } from "../goals/client";
import { PartnerRequest } from "../partners/partner-request";
import { AssumptionsForm } from "./assumptions-form";
import {
  planClient,
  type CompareInput,
  type Comparison,
  type PlanOption,
  type PlanView,
} from "./client";
import { planCopy as text } from "./copy";
import styles from "./plans.module.css";

// Tela do comparador (M4-05, RF-CMP-01 a 09), na aba Planejar, depois da meta. Os caminhos vêm
// prontos da API (M4-03), já na ordem do menor custo total, com o "cabe" e a comissão; a tela só
// mostra, deixa mudar as premissas e escolher o plano (M4-04). Nenhum número sai daqui para a API.

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

const percent = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** Pontos-base em porcentagem: 50 → "0,50%". */
export const rate = (points: number) => `${percent.format(points / 100)}%`;

const sameOption = (a: PlanOption, b: PlanOption) =>
  a.path === b.path && (a.partner?.id ?? null) === (b.partner?.id ?? null);

const optionKey = (option: PlanOption) => `${option.path}:${option.partner?.id ?? "rumo"}`;

/** "novembro de 2026, outubro de 2026 e setembro de 2026". */
function monthList(months: readonly string[]): string {
  const labels = months.map(monthLabel);
  return labels.length > 1
    ? `${labels.slice(0, -1).join(", ")} e ${labels.at(-1)}`
    : (labels[0] ?? "");
}

function Fit({ option }: { option: PlanOption }) {
  if (!option.reachable) {
    return (
      <div className={`${styles.badge} ${styles.no}`}>
        <strong>{text.unreachable}</strong>
        <p>{text.unreachableHint}</p>
      </div>
    );
  }
  const { fits, margin } = option.fit;
  if (fits === null || margin === null) return null;
  return fits ? (
    <div className={`${styles.badge} ${styles.yes}`}>
      <strong>{text.fits}</strong>
      <p>{text.fitsMargin(brl(margin))}</p>
    </div>
  ) : (
    <div className={`${styles.badge} ${styles.no}`}>
      <strong>{text.doesNotFit}</strong>
      <p>{text.missing(brl(-margin))}</p>
    </div>
  );
}

function assetWhen(option: PlanOption, today: string): string {
  if (option.monthsToAsset === 0) return text.assetNow;
  if (option.monthsToAsset === null) return text.assetLottery;
  if (option.path === "consortium_bid") return text.assetBid(option.monthsToAsset);
  return text.assetIn(
    option.monthsToAsset,
    monthLabel(addMonths(today.slice(0, 7), option.monthsToAsset)),
  );
}

function Assumptions({ option, comparison }: { option: PlanOption; comparison: Comparison }) {
  const [open, setOpen] = useState(false);
  const a = option.assumptions;
  const rows: [string, string][] = [];
  if (option.path === "savings") {
    rows.push([text.savingsRate, rate(comparison.assumptions.savingsMonthlyRate)]);
    rows.push([text.savingsDeposit, brl(comparison.assumptions.savingsMonthlyDeposit)]);
  }
  if (a.adminFeeRate !== null) rows.push([text.adminFee, rate(a.adminFeeRate)]);
  if (a.reserveFundRate !== null) rows.push([text.reserveFund, rate(a.reserveFundRate)]);
  if (a.monthlyRate !== null) rows.push([text.monthlyRate, rate(a.monthlyRate)]);
  if (a.downPayment !== null) rows.push([text.downPayment, brl(a.downPayment)]);
  if (a.upfrontFees !== null) rows.push([text.upfrontFees, brl(a.upfrontFees)]);
  if (a.monthlyFees !== null) rows.push([text.monthlyFees, brl(a.monthlyFees)]);
  if (a.iofRate !== null) rows.push([text.iof, rate(a.iofRate)]);
  if (a.termMonths !== null) rows.push([text.termUsed, text.termValue(a.termMonths)]);
  if (a.validFrom !== null) rows.push([text.validFrom, brDate(a.validFrom)]);
  return (
    <details className={styles.details} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{text.assumptions}</summary>
      {/* A lista só entra na página quando a pessoa abre: a tela fica mais leve com muitos parceiros. */}
      {open && (
        <>
          <ul className="rows">
            {rows.map(([label, value]) => (
              <li key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </li>
            ))}
          </ul>
          {a.termLimited && a.termMonths !== null && <p>{text.termLimited(a.termMonths)}</p>}
          {option.path === "savings" && <p className="muted">{text.savingsNote}</p>}
        </>
      )}
    </details>
  );
}

function Commission({ option }: { option: PlanOption }) {
  if (!option.commission) return <p className={styles.commission}>{text.noCommission}</p>;
  const base = option.path.startsWith("consortium")
    ? text.commissionConsortium
    : text.commissionFinancing;
  return (
    <p className={styles.commission}>
      {text.commission(brl(option.commission.amount), rate(option.commission.rate), base)}
    </p>
  );
}

function OptionCard({
  option,
  comparison,
  chosen,
  busy,
  onChoose,
}: {
  option: PlanOption;
  comparison: Comparison;
  chosen: boolean;
  busy: boolean;
  onChoose: () => void;
}) {
  const title = text.paths[option.path];
  const partner = option.partner
    ? `${option.partner.name}${option.partner.fictitious && !option.partner.name.includes(text.fictitious) ? ` (${text.fictitious})` : ""}`
    : null;
  const { firstPayment, lastPayment, extraCost } = option;
  return (
    <li className={chosen ? `${styles.option} ${styles.chosen}` : styles.option}>
      <h3>{title}</h3>
      {partner && <p className={styles.partner}>{partner}</p>}
      {chosen && <p className={styles.tag}>{text.yourPlan}</p>}
      <Fit option={option} />
      {option.reachable && (
        <ul className="rows">
          <li>
            <span>{option.path === "savings" ? text.deposit : text.payment}</span>
            {firstPayment !== null && lastPayment !== null && firstPayment !== lastPayment ? (
              <strong>{text.paymentRange(brl(firstPayment), brl(lastPayment))}</strong>
            ) : (
              <Money cents={firstPayment ?? 0} />
            )}
          </li>
          {option.termMonths !== null && (
            <li>
              <span>{text.term}</span>
              <strong>{text.termValue(option.termMonths)}</strong>
            </li>
          )}
          <li>
            <span>{text.asset}</span>
            <strong>{assetWhen(option, comparison.today)}</strong>
          </li>
          <li>
            <span>
              {text.lumpSum}
              <br />
              <small className="muted">{text.lumpSumHint}</small>
            </span>
            <Money cents={option.lumpSum ?? 0} />
          </li>
          <li>
            <span>{text.totalCost}</span>
            <Money cents={option.totalCost ?? 0} />
          </li>
          {extraCost !== null && (
            <li>
              <span>{extraCost < 0 ? text.lessCost : text.extraCost}</span>
              <Money cents={Math.abs(extraCost)} className={extraCost < 0 ? "positive" : ""} />
            </li>
          )}
          {option.effectiveRate && (
            <li>
              <span>{text.effectiveRate}</span>
              <strong>
                {text.effectiveRateValue(
                  rate(option.effectiveRate.monthly),
                  rate(option.effectiveRate.yearly),
                )}
              </strong>
            </li>
          )}
        </ul>
      )}
      <Commission option={option} />
      <Assumptions option={option} comparison={comparison} />
      {option.reachable && !chosen && (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            aria-label={text.chooseLabel(title, partner)}
            onClick={onChoose}
          >
            {busy ? text.choosing : text.choose}
          </button>
        </div>
      )}
    </li>
  );
}

export function Comparator({ goal }: { goal: GoalView | null | undefined }) {
  const client = useMemo(() => planClient(), []);
  const [input, setInput] = useState<CompareInput>({});
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // O rendimento padrão de "juntar", da última conta feita sem premissa de rendimento.
  const [defaultRate, setDefaultRate] = useState<number | null>(null);
  // Só vale a resposta da última conta pedida.
  const request = useRef(0);
  // A mesma chave numa nova tentativa da mesma escolha: um clique duplo não salva duas vezes.
  const chooseKey = useRef<{ option: string; key: string } | null>(null);

  useEffect(() => {
    if (!goal) {
      setComparison(null);
      return;
    }
    const id = ++request.current;
    setBusy(true);
    void Promise.all([client.compare(input, goal), client.current()]).then(([result, current]) => {
      if (id !== request.current) return;
      setBusy(false);
      if (!result.ok) return setError(result.message);
      if (!current.ok) return setError(current.message);
      setError("");
      setComparison(result.value);
      if (input.savingsRate === undefined) {
        setDefaultRate(result.value.assumptions.savingsMonthlyRate);
      }
      // O plano é preso à meta: o de uma meta apagada não vale mais.
      setPlan(current.value && current.value.goal.id === goal.id ? current.value : null);
    });
  }, [client, goal, input, attempt]);

  async function choose(option: PlanOption) {
    if (!goal) return;
    setStatus("");
    const key = optionKey(option);
    if (chooseKey.current?.option !== key) {
      chooseKey.current = { option: key, key: crypto.randomUUID() };
    }
    setBusy(true);
    const result = await client.choose(
      { path: option.path, partnerId: option.partner?.id ?? null, inputs: input },
      chooseKey.current.key,
      goal,
    );
    setBusy(false);
    if (!result.ok) return setError(result.message);
    chooseKey.current = null;
    setError("");
    setPlan(result.value);
    setStatus(text.chosen);
  }

  function recalculate(next: CompareInput) {
    setStatus(text.recalculated);
    chooseKey.current = null;
    setInput(next);
  }

  if (goal === undefined) return null;
  if (goal === null) {
    return (
      <Card title={text.heading} variant="full">
        <p className="muted">{text.noGoal}</p>
      </Card>
    );
  }

  const surplus = comparison?.surplus;
  return (
    <section className={styles.section} aria-labelledby="plan-heading">
      <h2 id="plan-heading" className={styles.heading}>
        {text.heading}
      </h2>
      <p>{text.intro}</p>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <div className={styles.disclaimer}>
        <strong>{text.disclaimerTitle}</strong>
        <p>{text.disclaimer}</p>
      </div>
      {error && (
        <div className={styles.problem}>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            onClick={() => setAttempt((count) => count + 1)}
          >
            {text.retry}
          </button>
        </div>
      )}
      {plan && (
        <Card title={text.planHeading} variant="full">
          <p>
            {text.planSummary(
              text.paths[plan.path],
              brDate(todayInSaoPaulo(new Date(plan.chosenAt))),
            )}{" "}
            {plan.option.partner && text.planPartner(plan.option.partner.name)}
          </p>
          <p className="muted">
            {text.planVersion(plan.motorVersion)} {text.planOld}
          </p>
          {plan.option.partner && (
            <PartnerRequest key={plan.id} plan={plan} goalValue={goal.target} />
          )}
        </Card>
      )}
      {!comparison ? (
        !error && <p className="muted">{text.loading}</p>
      ) : (
        <>
          <div className={`grid ${styles.grid}`}>
            <Card title={text.surplus}>
              <p className={styles.big}>{brl(comparison.surplus.available)}</p>
              <p className="muted">
                {surplus && surplus.months.length > 0
                  ? text.surplusHint(monthList(surplus.months))
                  : text.surplusNoMonths}
              </p>
              {comparison.surplus.available < 0 && (
                <p className={styles.warning}>{text.surplusNegative}</p>
              )}
            </Card>
            <Card title={text.change}>
              <AssumptionsForm
                busy={busy}
                savedHint={brl(comparison.goal.saved)}
                rateHint={rate(defaultRate ?? comparison.assumptions.savingsMonthlyRate)}
                onSubmit={recalculate}
              />
            </Card>
          </div>
          <p className="muted">{text.order}</p>
          <ol className={styles.options}>
            {comparison.options.map((option) => (
              <OptionCard
                key={optionKey(option)}
                option={option}
                comparison={comparison}
                chosen={plan !== null && sameOption(plan.option, option)}
                busy={busy}
                onChoose={() => void choose(option)}
              />
            ))}
          </ol>
          <p className="muted">
            {text.computedOn(brDate(comparison.today), comparison.motorVersion)} {text.outside}
          </p>
        </>
      )}
      <p aria-live="polite" className={styles.status}>
        {status}
      </p>
    </section>
  );
}
