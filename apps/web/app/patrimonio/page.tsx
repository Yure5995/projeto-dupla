import { NetWorth } from "../../src/net-worth/net-worth";
import { netWorthCopy } from "../../src/net-worth/copy";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(netWorthCopy.title);

export default function NetWorthPage() {
  return (
    <>
      <h1>{netWorthCopy.title}</h1>
      <NetWorth />
    </>
  );
}
