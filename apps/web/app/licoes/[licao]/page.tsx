import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { lessonKeys } from "../../../src/lessons/copy";
import { Lesson } from "../../../src/lessons/lesson";
import { lessonBySlug, lessonSlugs, lessonText } from "../../../src/lessons/lesson-routes";
import { pageMetadata } from "../../../src/page-metadata";

// Só existem as 5 lições: qualquer outro endereço dá "página não encontrada".
export const dynamicParams = false;

export function generateStaticParams() {
  return lessonKeys.map((key) => ({ licao: lessonSlugs[key] }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ licao: string }>;
}): Promise<Metadata> {
  const lesson = lessonBySlug((await params).licao);
  return lesson ? pageMetadata(lessonText(lesson).title) : {};
}

export default async function LessonPage({ params }: { params: Promise<{ licao: string }> }) {
  const lesson = lessonBySlug((await params).licao);
  if (!lesson) notFound();
  return (
    <>
      <h1>{lessonText(lesson).title}</h1>
      <Lesson lesson={lesson} />
    </>
  );
}
