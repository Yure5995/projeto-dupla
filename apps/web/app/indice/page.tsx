import { indexCopy } from "../../src/rumo-index/copy";
import { RumoIndexScreen } from "../../src/rumo-index/rumo-index";

export default function IndexPage() {
  return (
    <>
      <h1>{indexCopy.title}</h1>
      <RumoIndexScreen />
    </>
  );
}
