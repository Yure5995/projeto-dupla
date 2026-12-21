import Link from "next/link";
import { Card } from "../../src/components";
import { copy } from "../../src/copy";
import { diagnosisCopy } from "../../src/diagnosis/copy";
import { goalCopy } from "../../src/goals/copy";
import { Goal } from "../../src/goals/goal";

// Aba Planejar: a meta vem primeiro (M4-10); o comparador (M4-05) entra depois.
export default function Page() {
  const text = copy.sections.planejar;
  return (
    <>
      <h1>{text.title}</h1>
      <Goal />
      <Card title={text.heading}>
        <p className="muted">{goalCopy.compareSoon}</p>
        <Link className="auth-link" href="/diagnostico">
          {diagnosisCopy.open}
        </Link>
      </Card>
    </>
  );
}
