import { reminderCopy } from "../../src/reminders/copy";
import { Reminders } from "../../src/reminders/reminders";

export default function RemindersPage() {
  return (
    <>
      <h1>{reminderCopy.title}</h1>
      <Reminders />
    </>
  );
}
