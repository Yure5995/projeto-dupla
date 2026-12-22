import { Module } from "@nestjs/common";

import { AccountsModule } from "../../accounts/accounts.module";
import { CategoriesModule } from "../../categories/categories.module";
import { EntriesModule } from "../../entries/entries.module";
import { AiToolsModule } from "../tools/ai-tools.module";
import { EntryProposalsController } from "./entry-proposals.controller";
import { ProposeEntryTool } from "./propose-entry.tool";

/** Gasto por mensagem (M5-07): registra a ferramenta na `AiToolbox` e tem a rota de confirmar. */
@Module({
  imports: [AccountsModule, AiToolsModule, CategoriesModule, EntriesModule],
  controllers: [EntryProposalsController],
  providers: [ProposeEntryTool],
})
export class EntryProposalsModule {}
