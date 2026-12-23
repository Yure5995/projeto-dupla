import { securityCopy } from "../../src/security/copy";
import { Security } from "../../src/security/security";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(securityCopy.title);

export default function SecurityPage() {
  return (
    <>
      <h1>{securityCopy.title}</h1>
      <Security />
    </>
  );
}
