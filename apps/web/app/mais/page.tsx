import Link from "next/link";
import { AccountCard } from "../../src/auth/account-card";
import { copy } from "../../src/copy";
import { Card } from "../../src/components";
import { legalCopy } from "../../src/legal/content";

export default function Page() {
  const text = copy.sections.mais;
  return (
    <>
      <h1>{text.title}</h1>
      <div className="grid">
        <AccountCard />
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
