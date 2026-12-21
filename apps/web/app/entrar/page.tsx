import { Login } from "../../src/auth/login";
import { authCopy } from "../../src/auth/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(authCopy.title);

export default function LoginPage() {
  return (
    <>
      <h1>{authCopy.title}</h1>
      <Login />
    </>
  );
}
