import { Cards } from "../../src/cards/cards";
import { cardCopy } from "../../src/cards/copy";

export default function CardsPage() {
  return (
    <>
      <h1>{cardCopy.title}</h1>
      <Cards />
    </>
  );
}
