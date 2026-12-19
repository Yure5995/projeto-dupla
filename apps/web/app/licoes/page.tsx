import { lessonsCopy } from "../../src/lessons/copy";
import { LessonList } from "../../src/lessons/lessons";

export default function LessonsPage() {
  return (
    <>
      <h1>{lessonsCopy.title}</h1>
      <LessonList />
    </>
  );
}
