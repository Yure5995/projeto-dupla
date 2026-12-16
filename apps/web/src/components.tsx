import { formatBRL } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import type { ReactNode } from "react";

export function Card({
  title,
  variant,
  children,
}: {
  title: string;
  variant?: "hero" | "full";
  children: ReactNode;
}) {
  return (
    <article className={variant ? `card ${variant}` : "card"}>
      <h2>{title}</h2>
      {children}
    </article>
  );
}

export function Money({ cents, className }: { cents: number; className?: string }) {
  return <strong className={className}>{formatBRL(moneyCentsSchema.parse(cents))}</strong>;
}

export function MoneyList({
  entries,
}: {
  entries: { label: string; cents: number; positive?: boolean }[];
}) {
  return (
    <ul className="rows">
      {entries.map(({ label, cents, positive }) => (
        <li key={label}>
          {label}
          <Money cents={cents} className={positive ? "positive" : ""} />
        </li>
      ))}
    </ul>
  );
}
