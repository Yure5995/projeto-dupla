import type { Metadata } from "next";
import { storedData as text } from "../../src/legal/content";
import { LegalFrame } from "../../src/legal/document";

export const metadata: Metadata = { title: text.title };

export default function StoredDataPage() {
  return (
    <LegalFrame title={text.title} summary={text.summary}>
      {text.items.map(({ name, purpose, detail, retention }) => (
        <section key={name} className="card">
          <h2>{name}</h2>
          <dl className="data-facts">
            <dt>{text.labels.purpose}</dt>
            <dd>{purpose}</dd>
            <dt>{text.labels.detail}</dt>
            <dd>{detail}</dd>
            <dt>{text.labels.retention}</dt>
            <dd>{retention}</dd>
          </dl>
        </section>
      ))}
    </LegalFrame>
  );
}
