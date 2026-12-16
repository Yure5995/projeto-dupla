import { Dashboard } from "../src/home/dashboard";
import { copy } from "../src/copy";

export default function Home() {
  return (
    <>
      <h1>{copy.home.title}</h1>
      <Dashboard />
    </>
  );
}
