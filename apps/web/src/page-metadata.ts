import type { Metadata } from "next";
import { copy } from "./copy";

/** Título da aba do navegador: "Lançamentos · Rumo" (#350, WCAG 2.4.2). Toda página nova usa isto. */
export function pageMetadata(title: string): Metadata {
  return { title: `${title} · ${copy.brand}` };
}
