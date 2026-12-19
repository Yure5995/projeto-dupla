import { lessonScreenCopy } from "../../src/lessons/screen-copy";
import { LessonList } from "../../src/lessons/lessons";

export default function LessonsPage() {
  return (
    <>
      <h1>{lessonScreenCopy.title}</h1>
      <LessonList />
    </>
  );
}
