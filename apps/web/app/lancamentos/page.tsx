import Link from "next/link";
import { calendarCopy } from "../../src/calendar/copy";
import { entriesCopy } from "../../src/entries/copy";
import { Entries } from "../../src/entries/entries";

export default function EntriesPage() {
  return (
    <>
      <h1>{entriesCopy.title}</h1>
      <Link className="auth-link" href="/calendario">
        {calendarCopy.title}
      </Link>
      <Entries />
    </>
  );
}
