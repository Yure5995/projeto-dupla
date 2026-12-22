import { Cards } from "../../src/cards/cards";
import { cardCopy } from "../../src/cards/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(cardCopy.title);

export default function CardsPage() {
  return (
    <>
      <h1>{cardCopy.title}</h1>
      <Cards />
    </>
  );
}
