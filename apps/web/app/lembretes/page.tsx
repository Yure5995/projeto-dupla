import { reminderCopy } from "../../src/reminders/copy";
import { Reminders } from "../../src/reminders/reminders";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(reminderCopy.title);

export default function RemindersPage() {
  return (
    <>
      <h1>{reminderCopy.title}</h1>
      <Reminders />
    </>
  );
}
