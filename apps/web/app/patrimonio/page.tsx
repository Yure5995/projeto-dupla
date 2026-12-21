import { NetWorth } from "../../src/net-worth/net-worth";
import { netWorthCopy } from "../../src/net-worth/copy";

export default function NetWorthPage() {
  return (
    <>
      <h1>{netWorthCopy.title}</h1>
      <NetWorth />
    </>
  );
}
