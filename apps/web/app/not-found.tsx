import { pageMetadata } from "../src/page-metadata";
import { StatusPage } from "../src/status-page";
import { copy } from "../src/copy";

const text = copy.notFound;

export const metadata = pageMetadata(text.title);

// Endereço que não existe (#349). O Next responde com o código 404.
export default function NotFound() {
  return <StatusPage {...text} />;
}
