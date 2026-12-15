import { z } from "zod";

export const moneyCentsSchema = z.number().int().brand<"MoneyCents">();
export const basisPointsSchema = z.number().int().brand<"BasisPoints">();
export const civilDateSchema = z.iso.date().brand<"CivilDate">();
export const paginationSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
});

export type MoneyCents = z.infer<typeof moneyCentsSchema>;
export type BasisPoints = z.infer<typeof basisPointsSchema>;
export type CivilDate = z.infer<typeof civilDateSchema>;
export type Pagination = z.infer<typeof paginationSchema>;

export * from "./auth.js";
export * from "./recurrence.js";
