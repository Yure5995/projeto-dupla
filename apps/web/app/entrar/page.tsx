import Link from "next/link";
import { Login } from "../../src/auth/login";
import { authCopy } from "../../src/auth/copy";
import { helpCopy } from "../../src/help/copy";
import { ReturnAfterLogin } from "../../src/auth/return-after-login";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(authCopy.title);

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  const { voltar } = await searchParams;
  return (
    <>
      <h1>{authCopy.title}</h1>
      <Login />
      <Link className="auth-link" href="/ajuda">
        {helpCopy.openFromLogin}
      </Link>
      <ReturnAfterLogin to={typeof voltar === "string" ? voltar : undefined} />
    </>
  );
}
