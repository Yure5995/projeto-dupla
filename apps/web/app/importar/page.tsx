import Link from "next/link";
import { importsCopy } from "../../src/imports/copy";
import { Imports } from "../../src/imports/imports";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(importsCopy.title);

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
