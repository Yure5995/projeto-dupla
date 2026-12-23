import { lessonScreenCopy } from "../../src/lessons/screen-copy";
import { LessonList } from "../../src/lessons/lessons";
import { pageMetadata } from "../../src/page-metadata";

export const metadata = pageMetadata(lessonScreenCopy.title);

export default function LessonsPage() {
  return (
    <>
      <h1>{lessonScreenCopy.title}</h1>
      <LessonList />
    </>
  );
}
