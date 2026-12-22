import Link from "next/link";
import { Categories } from "../../src/categories/categories";
import { categoriesCopy } from "../../src/categories/copy";
import { pageMetadata } from "../../src/page-metadata";
import { tagsRulesCopy } from "../../src/tags-rules/copy";

export const metadata = pageMetadata(categoriesCopy.title);

export default function CategoriesPage() {
  return (
    <>
      <h1>{categoriesCopy.title}</h1>
      <Categories />
      <p>
        <Link className="auth-link" href="/tags-e-regras">
          {tagsRulesCopy.open}
        </Link>
      </p>
    </>
  );
}
