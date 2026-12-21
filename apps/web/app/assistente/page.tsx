import { Assistant } from "../../src/assistant/assistant";
import { assistantCopy } from "../../src/assistant/copy";

export default function Page() {
  return (
    <>
      <h1>{assistantCopy.title}</h1>
      <Assistant />
    </>
  );
}
