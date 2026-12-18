import type { Metadata } from "next";
import { rightsCopy } from "../../src/rights/copy";
import { Rights } from "../../src/rights/rights";

export const metadata: Metadata = { title: rightsCopy.title };

export default function RightsPage() {
  return (
    <>
      <h1>{rightsCopy.title}</h1>
      <Rights />
    </>
  );
}
