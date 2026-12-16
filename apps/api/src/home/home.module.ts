import { Module } from "@nestjs/common";

import { AccountsModule } from "../accounts/accounts.module";
import { SpacesModule } from "../spaces/spaces.module";
import { HomeController } from "./home.controller";

@Module({ imports: [AccountsModule, SpacesModule], controllers: [HomeController] })
export class HomeModule {}
