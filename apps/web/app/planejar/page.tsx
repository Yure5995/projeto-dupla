import Link from "next/link";
import { Card } from "../../src/components";
import { copy } from "../../src/copy";
import { diagnosisCopy } from "../../src/diagnosis/copy";
import { lessonsCopy } from "../../src/lessons/copy";

export default function Page() {
  const text = copy.sections.planejar;
  return (
    <>
      <h1>{text.title}</h1>
      <Card title={text.heading}>
        <p className="muted">{text.description}</p>
        <Link className="auth-link" href="/diagnostico">
          {diagnosisCopy.open}
        </Link>
      </Card>
      <Card title={lessonsCopy.heading}>
        <p className="muted">{lessonsCopy.intro}</p>
        <Link className="auth-link" href="/licoes">
          {lessonsCopy.open}
        </Link>
      </Card>
    </>
  );
}
