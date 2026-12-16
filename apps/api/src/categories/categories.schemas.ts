import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const Name = z.string().trim().min(1, "Dê um nome para a categoria").max(60);
const Icon = z.string().trim().min(1).max(40);
const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor no formato #RRGGBB");

/** Criar categoria (RF-CAT-02). Com `parentId` vira subcategoria e herda o tipo da principal. */
export const CreateCategoryBody = z
  .strictObject({
    name: Name,
    kind: z.enum(["expense", "income"]).optional(),
    parentId: z.uuid().optional(),
    icon: Icon.optional(),
    color: Color.optional(),
  })
  .refine((body) => body.kind !== undefined || body.parentId !== undefined, {
    message: "Diga se é categoria de gasto ou de entrada",
    path: ["kind"],
  });

/** Renomear, trocar ícone e cor, ocultar ou mostrar de novo (RF-CAT-02). `version` evita sobrescrever outro aparelho. */
export const UpdateCategoryBody = z.strictObject({
  version: z.int().min(1),
  name: Name.optional(),
  icon: Icon.nullable().optional(),
  color: Color.nullable().optional(),
  hidden: z.boolean().optional(),
});

export const CategoryIdParam = z.strictObject({ id: z.uuid() });

export class CreateCategoryDto extends createZodDto(CreateCategoryBody) {}
export class UpdateCategoryDto extends createZodDto(UpdateCategoryBody) {}
export class CategoryIdDto extends createZodDto(CategoryIdParam) {}

export interface CategoryView {
  id: string;
  parentId: string | null;
  kind: "expense" | "income";
  name: string;
  systemKey: string | null;
  icon: string | null;
  color: string | null;
  hidden: boolean;
  version: number;
  children: CategoryView[];
}
