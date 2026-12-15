import Link from "next/link";
import { authCopy } from "../../src/auth/copy";
import { copy } from "../../src/copy";
import { Card } from "../../src/components";

export default function Page() {
  const text = copy.sections.mais;
  return (
    <>
      <h1>{text.title}</h1>
      <Card title={text.heading}>
        <p className="muted">{text.description}</p>
        <Link className="auth-link" href="/entrar">
          {authCopy.open}
        </Link>
      </Card>
    </>
  );
}
