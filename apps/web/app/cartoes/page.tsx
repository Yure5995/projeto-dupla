import { Cards } from "../../src/cards/cards";
import { cardCopy } from "../../src/cards/copy";

export default async function CardsPage({
  searchParams,
}: {
  searchParams: Promise<{ cartao?: string | string[] }>;
}) {
  // "Ver na fatura", na lista de lançamentos, chega aqui com o cartão da compra.
  const { cartao } = await searchParams;
  return (
    <>
      <h1>{cardCopy.title}</h1>
      <Cards openCard={typeof cartao === "string" ? cartao : null} />
    </>
  );
}
