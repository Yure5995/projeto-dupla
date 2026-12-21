import "../load-env";

import { z } from "zod";

import { UsageEventsService } from "../analytics/usage-events.service";
import { PrismaService } from "../database/prisma.service";
import { listOpenLeads, MANUAL_STATUSES, setLeadStatus } from "./lead-status";
import { LEAD_STATUS_TEXTS as T } from "./partner-leads.texts";

// Estado dos pedidos pelo terminal (M4-12): `pnpm --filter @rumo/api leads:status [<código> <estado>]`.
// Sem nada, lista os abertos. Precisa do build antes.

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const change = z.tuple([z.uuid(), z.enum(MANUAL_STATUSES)]).safeParse(args);
  if (args.length > 0 && !change.success) throw new Error(T.usage);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(T.noDatabase);
  const prisma = new PrismaService(url);
  try {
    if (!change.success) {
      const lines = await listOpenLeads(prisma);
      process.stdout.write(`${lines.length > 0 ? lines.join("\n") : T.none}\n`);
      return;
    }
    const [id, status] = change.data;
    const { changed } = await setLeadStatus(prisma, new UsageEventsService(prisma), id, status);
    process.stdout.write(`${changed ? T.done(id, status) : T.unchanged(id, status)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
