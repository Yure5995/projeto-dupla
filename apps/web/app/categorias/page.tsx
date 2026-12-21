import Link from "next/link";
import { Categories } from "../../src/categories/categories";
import { categoriesCopy } from "../../src/categories/copy";
import { tagsRulesCopy } from "../../src/tags-rules/copy";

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
