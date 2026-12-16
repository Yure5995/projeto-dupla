import { Login } from "../../src/auth/login";
import { authCopy } from "../../src/auth/copy";

export default function LoginPage() {
  return (
    <>
      <h1>{authCopy.title}</h1>
      <Login />
    </>
  );
}
