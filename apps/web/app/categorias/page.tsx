import { Categories } from "../../src/categories/categories";
import { categoriesCopy } from "../../src/categories/copy";

export default function CategoriesPage() {
  return (
    <>
      <h1>{categoriesCopy.title}</h1>
      <Categories />
    </>
  );
}
