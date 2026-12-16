import { Calendar } from "../../src/calendar/calendar";
import { calendarCopy } from "../../src/calendar/copy";

export default function CalendarPage() {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
  }).format(new Date());
  return (
    <>
      <h1>{calendarCopy.title}</h1>
      <Calendar today={today} />
    </>
  );
}
