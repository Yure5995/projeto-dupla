import Link from "next/link";
import type { ReactNode } from "react";
import { BackToSignup } from "./back-to-signup";
import { legalCopy, type LegalDocument } from "./content";

export function LegalFrame({
  title,
  version,
  summary,
  children,
}: {
  title: string;
  version?: string;
  summary: string;
  children: ReactNode;
}) {
  return (
    <article className="legal">
      <h1>{title}</h1>
      {version && (
        <p className="legal-version">
          {legalCopy.version} {version}
        </p>
      )}
      <p className="legal-draft" role="note">
        {legalCopy.draft}
      </p>
      <p>{summary}</p>
      <BackToSignup />
      {children}
      <BackToSignup />
      <nav className="legal-links" aria-label={legalCopy.related}>
        {legalCopy.links.map(({ href, label }) => (
          <Link key={href} href={href}>
            {label}
          </Link>
        ))}
      </nav>
    </article>
  );
}

export function LegalPage({ document }: { document: LegalDocument }) {
  return (
    <LegalFrame title={document.title} version={document.version} summary={document.summary}>
      {document.sections.map(({ heading, paragraphs, items }) => (
        <section key={heading} className="card">
          <h2>{heading}</h2>
          {paragraphs?.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {items && (
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </LegalFrame>
  );
}
