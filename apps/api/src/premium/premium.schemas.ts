import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { PREMIUM_PLAN_IDS } from "./premium.offer";

/** O plano que a pessoa quer. O preço não vem do aparelho: a API usa o da D-19. */
export const PremiumInterestBody = z.strictObject({ plan: z.enum(PREMIUM_PLAN_IDS) });

export class PremiumInterestDto extends createZodDto(PremiumInterestBody) {}
