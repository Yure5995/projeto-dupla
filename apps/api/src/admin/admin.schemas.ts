import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { Email, OneTimeCode } from "../auth/auth.schemas";

export class AdminLoginDto extends createZodDto(
  z.strictObject({ email: Email, code: OneTimeCode }),
) {}

export class SetupSecondFactorDto extends createZodDto(
  z.strictObject({ setupCode: z.string().min(1).max(64) }),
) {}

export class SecondFactorDto extends createZodDto(z.strictObject({ code: OneTimeCode })) {}
