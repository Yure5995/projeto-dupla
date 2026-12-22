import { Dashboard } from "../src/home/dashboard";
import { copy } from "../src/copy";
import { pageMetadata } from "../src/page-metadata";

export const metadata = pageMetadata(copy.home.title);

export default function Home() {
  return (
    <>
      <h1>{copy.home.title}</h1>
      <Dashboard />
    </>
  );
}
