import Link from "next/link";
import { CashOrInstallmentsCalculator } from "../../src/calculators/cash-or-installments";
import { calculatorsCopy as text } from "../../src/calculators/copy";
import { FuelCalculator } from "../../src/calculators/fuel";
import { PropertyCalculator } from "../../src/calculators/property";
import styles from "../../src/calculators/calculators.module.css";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(text.title);

// Calculadoras abertas (RF-IDE-81): funcionam sem cadastro, e nada do que se digita é salvo ou enviado.
// Calculadora nova entra como mais um cartão.
export default function CalculatorsPage() {
  return (
    <>
      <h1>{text.title}</h1>
      <p>{text.intro}</p>
      <div className={styles.list}>
        <CashOrInstallmentsCalculator />
        <FuelCalculator />
        <PropertyCalculator />
      </div>
      <p className="muted">{text.account}</p>
      <Link className="auth-link" href="/entrar">
        {text.signUp}
      </Link>
    </>
  );
}
