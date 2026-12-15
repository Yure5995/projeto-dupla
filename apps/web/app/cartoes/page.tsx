import { CardPreview } from "../../src/cards/preview";
import { cardCopy } from "../../src/cards/copy";

export default function CardsPage() {
  return (
    <>
      <h1>{cardCopy.title}</h1>
      <CardPreview />
    </>
  );
}
