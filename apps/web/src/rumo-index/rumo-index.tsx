"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RumoIndexFactor } from "@rumo/motor";
import { Card } from "../components";
import type { Result } from "../entries/client";
import { brDate } from "../entries/money";
import { getIndex, indexApiOn, type RumoIndexView } from "./client";
import { indexCopy as text } from "./copy";
import styles from "./rumo-index.module.css";

function useRumoIndex(useApi: boolean) {
  const [index, setIndex] = useState<Result<RumoIndexView> | null>(null);
  useEffect(() => {
    let live = true;
    void getIndex(useApi).then((result) => {
      if (live) setIndex(result);
    });
    return () => {
      live = false;
    };
  }, [useApi]);
  return index;
}

/**
 * Quantos pontos da nota cada fator vale hoje. Fator sem dado fica de fora e os pesos dos outros são
 * refeitos na mesma proporção (regra do motor, M6-08); o arredondamento aqui é só para mostrar.
 */
function points(factor: RumoIndexFactor, factors: RumoIndexFactor[]): number {
  const total = factors
    .filter((item) => item.available)
    .reduce((sum, item) => sum + item.weight, 0);
  return total === 0 ? factor.weight : Math.round((factor.weight * 100) / total);
}

function detail(factor: RumoIndexFactor): string | null {
  if (!factor.available || factor.value === null) return null;
  if (factor.done !== null && factor.total !== null) {
    if (factor.key === "recording" || factor.key === "bills" || factor.key === "budget")
      return text.counts[factor.key](factor.done, factor.total);
  }
  if (factor.key === "forecast")
    return factor.value === 10_000 ? text.yesNo.forecast.yes : text.yesNo.forecast.no;
  if (factor.key === "goal")
    return factor.value === 10_000
      ? text.yesNo.goal.full
      : factor.value > 0
        ? text.yesNo.goal.half
        : text.yesNo.goal.zero;
  return null;
}

function Factor({ factor, factors }: { factor: RumoIndexFactor; factors: RumoIndexFactor[] }) {
  const name = text.names[factor.key];
  const percent = factor.value === null ? null : Math.floor(factor.value / 100);
  const facts = detail(factor);
  const action = text.actions[factor.key];
  return (
    <li className={factor.available ? undefined : styles.pending}>
      <div className={styles.rowHead}>
        <h3>{name}</h3>
        <strong>{percent === null ? text.noData : `${percent}%`}</strong>
      </div>
      <p className="muted">{text.explain[factor.key]}</p>
      {percent !== null && (
        <progress
          className={styles.bar}
          max={100}
          value={percent}
          aria-label={text.valueLabel(name)}
          aria-valuetext={`${percent}%`}
        />
      )}
      <small>
        {factor.available
          ? text.weight(points(factor, factors))
          : text.weightPending(factor.weight)}
        {facts && ` · ${facts}`}
      </small>
      <p className={styles.improve}>
        <strong>{factor.available ? text.improve : text.howToCount}:</strong>{" "}
        {factor.improve ?? text.allGood}
      </p>
      {factor.improve && (
        <Link className={`auth-link ${styles.action}`} href={action.href}>
          {action.label}
        </Link>
      )}
    </li>
  );
}

/** Tela própria do Índice (M6-10, RF-IND-01): a nota, o período e cada fator explicado. */
export function RumoIndexScreen() {
  const useApi = indexApiOn();
  const index = useRumoIndex(useApi);

  return (
    <>
      {!useApi && <p className="muted">{text.mockNotice}</p>}
      <p>{text.intro}</p>
      {!index ? (
        <p role="status">{text.loading}</p>
      ) : !index.ok ? (
        <p role="alert">{index.message}</p>
      ) : (
        <div className={styles.grid}>
          <Card title={text.title} variant="hero">
            {index.value.status === "ready" ? (
              <p className={styles.score}>
                <strong>{index.value.score}</strong> {text.outOf}
              </p>
            ) : (
              <>
                <p className={styles.notYet}>{text.notYet}</p>
                <p>{text.reasons[index.value.reason]}</p>
              </>
            )}
            <small>
              {text.period(brDate(index.value.period.from), brDate(index.value.period.to))}
            </small>
          </Card>
          <Card title={text.factors} variant="full">
            <ul className={styles.factors}>
              {index.value.factors.map((factor) => (
                <Factor key={factor.key} factor={factor} factors={index.value.factors} />
              ))}
            </ul>
          </Card>
          <p className="muted">{text.privacy}</p>
        </div>
      )}
    </>
  );
}

/** Cartão do Índice no Início (M3-13): só a nota, ou o aviso de que ainda não dá, com o link. */
export function RumoIndexCard() {
  const useApi = indexApiOn();
  const index = useRumoIndex(useApi);

  return (
    <Card title={text.title}>
      {!index ? (
        <p role="status">{text.loading}</p>
      ) : !index.ok ? (
        <p role="alert">{index.message}</p>
      ) : index.value.status === "ready" ? (
        <strong className="total">{text.score(index.value.score)}</strong>
      ) : (
        <p>{text.notYet}</p>
      )}
      <Link className="auth-link" href="/indice">
        {text.open}
      </Link>
    </Card>
  );
}
