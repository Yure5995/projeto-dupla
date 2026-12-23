import Link from "next/link";
import { Card } from "../../src/components";
import { offlineCopy as text } from "../../src/offline/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(text.fallbackTitle);

// Página que o service worker mostra quando falta internet e a tela pedida nunca foi aberta (M7-19).
export default function OfflinePage() {
  return (
    <>
      <h1>{text.fallbackTitle}</h1>
      <Card title={text.fallbackHeading}>
        <p>{text.fallbackDescription}</p>
        <Link className="auth-link" href="/">
          {text.fallbackHome}
        </Link>
      </Card>
    </>
  );
}
