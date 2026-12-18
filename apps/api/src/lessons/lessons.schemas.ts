import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/** As 5 lições (RF-EDU-01), na ordem em que aparecem: juros, consórcio, lance, financiamento e entrada. */
export const LESSONS = ["interest", "consortium", "bid", "financing", "down_payment"] as const;

export const LessonParam = z.strictObject({ lesson: z.enum(LESSONS) });

export class LessonDto extends createZodDto(LessonParam) {}

export type Lesson = (typeof LESSONS)[number];

export interface LessonView {
  lesson: Lesson;
  /** Quando a pessoa concluiu; `null` se ainda não concluiu. */
  completedAt: string | null;
}
