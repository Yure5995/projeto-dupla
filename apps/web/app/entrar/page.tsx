import { AuthPreview } from "../../src/auth/preview";
import { authCopy } from "../../src/auth/copy";

export default function LoginPage() {
  return (
    <>
      <h1>{authCopy.title}</h1>
      <AuthPreview />
    </>
  );
}
