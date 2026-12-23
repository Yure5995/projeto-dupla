import { CreateTagBody, Tag, TagList, UpdateTagBody } from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

// Os formatos ficam em `packages/tipos/src/tags.ts` (RNF-API-07). Aqui só as classes que o Nest usa.

export const TagIdParam = z.strictObject({ id: z.uuid() });

export class CreateTagDto extends createZodDto(CreateTagBody) {}
export class UpdateTagDto extends createZodDto(UpdateTagBody) {}
export class TagIdDto extends createZodDto(TagIdParam) {}
export class TagDto extends createZodDto(Tag) {}
export class TagListDto extends createZodDto(TagList) {}
