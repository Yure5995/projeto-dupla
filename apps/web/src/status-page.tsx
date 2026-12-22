import Link from "next/link";
import { Card } from "./components";

// Página de aviso com uma saída clara: endereço que não existe e erro inesperado.
export function StatusPage({
  title,
  heading,
  description,
  home,
  again,
  retry,
}: {
  title: string;
  heading: string;
  description: string;
  home: string;
  again?: string;
  retry?: () => void;
}) {
  return (
    <>
      <h1>{title}</h1>
      <Card title={heading}>
        <p role={retry ? "alert" : undefined}>{description}</p>
        {retry && (
          <button className="auth-link" type="button" onClick={retry}>
            {again}
          </button>
        )}{" "}
        <Link className="auth-link" href="/">
          {home}
        </Link>
      </Card>
    </>
  );
}
