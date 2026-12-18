import Link from "next/link";
import { importsCopy } from "../../src/imports/copy";
import { Imports } from "../../src/imports/imports";

export default function ImportPage() {
  return (
    <>
      <h1>{importsCopy.title}</h1>
      <Link className="auth-link" href="/lancamentos">
        {importsCopy.back}
      </Link>
      <Imports />
    </>
  );
}
