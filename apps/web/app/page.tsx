import { Card, Money, MoneyList } from "../src/components";
import { copy } from "../src/copy";

export default function Home() {
  const text = copy.home;
  return (
    <>
      <h1>{text.title}</h1>
      <div className="grid">
        <Card title={text.balance} variant="hero">
          <Money cents={245000} className="total" />
          <small>{text.accounts}</small>
        </Card>
        <Card title={text.bill}>
          <Money cents={63820} className="total" />
          <small>{text.due}</small>
        </Card>
        <Card title={text.summary} variant="full">
          <MoneyList
            entries={[
              { label: text.income, cents: 420000, positive: true },
              { label: text.expense, cents: 277000 },
              { label: text.remaining, cents: 143000 },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
