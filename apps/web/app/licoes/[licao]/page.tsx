import { notFound } from "next/navigation";
import { LESSON_KEYS, lessonBySlug, lessonTexts } from "../../../src/lessons/content";
import { Lesson } from "../../../src/lessons/lesson";

// Só existem as 5 lições: qualquer outro endereço dá "página não encontrada".
export const dynamicParams = false;

export function generateStaticParams() {
  return LESSON_KEYS.map((key) => ({ licao: lessonTexts[key].slug }));
}

export default async function LessonPage({ params }: { params: Promise<{ licao: string }> }) {
  const lesson = lessonBySlug((await params).licao);
  if (!lesson) notFound();
  return (
    <>
      <h1>{lessonTexts[lesson].title}</h1>
      <Lesson lesson={lesson} />
    </>
  );
}
