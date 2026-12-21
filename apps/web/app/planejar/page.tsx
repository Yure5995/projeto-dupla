import Link from "next/link";
import { Card } from "../../src/components";
import { copy } from "../../src/copy";
import { diagnosisCopy } from "../../src/diagnosis/copy";
import { goalCopy } from "../../src/goals/copy";
import { Goal } from "../../src/goals/goal";
import { lessonScreenCopy } from "../../src/lessons/screen-copy";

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
      <Card title={lessonScreenCopy.heading}>
        <p className="muted">{lessonScreenCopy.intro}</p>
        <Link className="auth-link" href="/licoes">
          {lessonScreenCopy.open}
        </Link>
      </Card>
    </>
  );
}
