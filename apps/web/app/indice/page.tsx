import { indexCopy } from "../../src/rumo-index/copy";
import { RumoIndexScreen } from "../../src/rumo-index/rumo-index";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(indexCopy.title);

export default function IndexPage() {
  return (
    <>
      <h1>{indexCopy.title}</h1>
      <RumoIndexScreen />
    </>
  );
}
