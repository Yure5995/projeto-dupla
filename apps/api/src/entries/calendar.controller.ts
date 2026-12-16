import { Body, Controller, Get, Param, Patch, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { EntryIdDto } from "./entries.schemas";
import { EntriesService } from "./entries.service";

class CalendarQuery extends createZodDto(
  z.strictObject({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().max(200).optional(),
  }),
) {}

class SettlementBody extends createZodDto(
  z.strictObject({
    version: z.int().min(1),
    paidOn: z.iso.date(),
  }),
) {}

@ApiTags("calendar")
@Controller("calendar")
export class CalendarController {
  constructor(private readonly entries: EntriesService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() query: CalendarQuery) {
    return this.entries.listCalendar(auth.userId, query);
  }

  @Patch(":id/settle")
  settle(
    @CurrentAuth() auth: AuthContext,
    @Param() params: EntryIdDto,
    @Body() body: SettlementBody,
  ) {
    return this.entries.update(
      auth.userId,
      params.id,
      { version: body.version, paid: true },
      body.paidOn,
    );
  }
}
