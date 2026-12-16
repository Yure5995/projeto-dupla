import Link from "next/link";
import { authCopy } from "../../src/auth/copy";
import { copy } from "../../src/copy";
import { Card } from "../../src/components";
import { debtCopy } from "../../src/debts/copy";
import { legalCopy } from "../../src/legal/content";

export default function Page() {
  const text = copy.sections.mais;
  return (
    <>
      <h1>{text.title}</h1>
      <div className="grid">
        <Card title={text.heading}>
          <p className="muted">{text.description}</p>
          <Link className="auth-link" href="/entrar">
            {authCopy.open}
          </Link>
        </Card>
        <Card title={debtCopy.title}>
          <Link className="auth-link" href="/dividas">
            {debtCopy.title}
          </Link>
        </Card>
        <Card title={text.privacy}>
          <ul className="rows">
            {legalCopy.links.map(({ href, label }) => (
              <li key={href}>
                <Link href={href}>{label}</Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
