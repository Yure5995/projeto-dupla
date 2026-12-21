import { securityCopy } from "../../src/security/copy";
import { Security } from "../../src/security/security";

export default function SecurityPage() {
  return (
    <>
      <h1>{securityCopy.title}</h1>
      <Security />
    </>
  );
}
