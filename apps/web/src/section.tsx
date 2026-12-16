import { Card } from "./components";

export function Section({
  title,
  heading,
  description,
}: {
  title: string;
  heading: string;
  description: string;
}) {
  return (
    <>
      <h1>{title}</h1>
      <Card title={heading}>
        <p className="muted">{description}</p>
      </Card>
    </>
  );
}
