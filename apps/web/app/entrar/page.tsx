import { Login } from "../../src/auth/login";
import { authCopy } from "../../src/auth/copy";
import { ReturnAfterLogin } from "../../src/auth/return-after-login";

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  const { voltar } = await searchParams;
  return (
    <>
      <h1>{authCopy.title}</h1>
      <Login />
      <ReturnAfterLogin to={typeof voltar === "string" ? voltar : undefined} />
    </>
  );
}
