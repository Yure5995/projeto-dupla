import Link from "next/link";
import { SessionBoundary } from "../../src/auth/session-boundary";
import { calculatorsCopy } from "../../src/calculators/copy";
import { Card } from "../../src/components";
import { copy } from "../../src/copy";
import { diagnosisCopy } from "../../src/diagnosis/copy";
import { lessonScreenCopy } from "../../src/lessons/screen-copy";
import { partnerCopy } from "../../src/partners/copy";
import { planCopy } from "../../src/plans/copy";
import { PlanTab } from "../../src/plans/plan-tab";
import { pageMetadata } from "../../src/page-metadata";
import { WorkPrice } from "../../src/work-price/work-price";

export const metadata = pageMetadata(copy.sections.planejar.title);

// Aba Planejar: a meta vem primeiro (M4-10) e o comparador de caminhos depois (M4-05).
export default function Page() {
  const text = copy.sections.planejar;
  return (
    <>
      <h1>{text.title}</h1>
      <SessionBoundary>
        <PlanTab />
      </SessionBoundary>
      <Card title={text.heading}>
        <p className="muted">{planCopy.diagnosis}</p>
        <Link className="auth-link" href="/diagnostico">
          {diagnosisCopy.open}
        </Link>
      </Card>
      <WorkPrice />
      <Card title={calculatorsCopy.cardTitle}>
        <p className="muted">{calculatorsCopy.cardText}</p>
        <Link className="auth-link" href="/calculadoras">
          {calculatorsCopy.open}
        </Link>
      </Card>
      <Card title={partnerCopy.listTitle}>
        <p className="muted">{partnerCopy.listCard}</p>
        <Link className="auth-link" href="/encaminhamentos">
          {partnerCopy.listLink}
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
