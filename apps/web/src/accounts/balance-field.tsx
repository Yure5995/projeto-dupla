import { useId } from "react";
import { accountsCopy as text } from "./copy";
import { parseBalance } from "./money";
import styles from "./accounts.module.css";

// Campo de saldo com a caixa "negativo": o teclado numérico do iPhone não tem o sinal de menos.

export function BalanceField({ label, hint }: { label: string; hint?: string }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name="balance"
        inputMode="decimal"
        autoComplete="off"
        placeholder={text.balancePlaceholder}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      {hint && (
        <small id={`${id}-hint`} className="muted">
          {hint}
        </small>
      )}
      <label className={styles.check}>
        <input type="checkbox" name="negative" />
        {text.negative}
      </label>
    </>
  );
}

export const readBalance = (data: FormData) =>
  parseBalance(String(data.get("balance") ?? ""), data.get("negative") !== null);
