import { CompleteDiagnosisBody, DiagnosisResult } from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";

// Os formatos ficam em `packages/tipos/src/diagnosis.ts` (RNF-API-07). Aqui só as classes que o Nest usa.

export class CompleteDiagnosisDto extends createZodDto(CompleteDiagnosisBody) {}
export class DiagnosisResultDto extends createZodDto(DiagnosisResult) {}
