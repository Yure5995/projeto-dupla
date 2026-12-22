import { pageMetadata } from "../../src/page-metadata";
import { rightsCopy } from "../../src/rights/copy";
import { Rights } from "../../src/rights/rights";

export const metadata = pageMetadata(rightsCopy.title);

export default function RightsPage() {
  return (
    <>
      <h1>{rightsCopy.title}</h1>
      <Rights />
    </>
  );
}
