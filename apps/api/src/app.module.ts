import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { ZodValidationPipe } from "nestjs-zod";

import { AccountsModule } from "./accounts/accounts.module";
import { AdminModule } from "./admin/admin.module";
import { AiModule } from "./ai/ai.module";
import { ConversationSampleModule } from "./ai/conversation-sample/conversation-sample.module";
import { ConversationsModule } from "./ai/conversations/conversations.module";
import { EntryProposalsModule } from "./ai/entry-proposals/entry-proposals.module";
import { AiToolsModule } from "./ai/tools/ai-tools.module";
import { AlertsModule } from "./alerts/alerts.module";
import { AnalyticsModule } from "./analytics/analytics.module";
import { AuthModule } from "./auth/auth.module";
import { BudgetsModule } from "./budgets/budgets.module";
import { CardsModule } from "./cards/cards.module";
import { CashFlowModule } from "./cash-flow/cash-flow.module";
import { CategoriesModule } from "./categories/categories.module";
import { CategoryRulesModule } from "./category-rules/category-rules.module";
import { CsrfGuard } from "./common/csrf.guard";
import { AllErrorsFilter } from "./common/error.filter";
import { buildLoggerParams } from "./common/logging";
import { DEFAULT_LIMIT } from "./common/throttle-limits";
import { readEnv } from "./config/env";
import { DatabaseModule } from "./database/database.module";
import { DebtsModule } from "./debts/debts.module";
import { DiagnosisModule } from "./diagnosis/diagnosis.module";
import { EntriesModule } from "./entries/entries.module";
import { GoalsModule } from "./goals/goals.module";
import { HomeModule } from "./home/home.module";
import { HealthController } from "./health/health.controller";
import { ImportsModule } from "./imports/imports.module";
import { LessonsModule } from "./lessons/lessons.module";
import { MailModule } from "./mail/mail.module";
import { MetricsModule } from "./metrics/metrics.module";
import { NetWorthModule } from "./net-worth/net-worth.module";
import { AdminPartnersModule } from "./partners/admin-partners.module";
import { PartnerLeadsModule } from "./partners/partner-leads.module";
import { PlansModule } from "./plans/plans.module";
import { PremiumModule } from "./premium/premium.module";
import { PrivacyModule } from "./privacy/privacy.module";
import { ProfileModule } from "./profile/profile.module";
import { RecurrencesModule } from "./recurrences/recurrences.module";
import { RemindersModule } from "./reminders/reminders.module";
import { RumoIndexModule } from "./rumo-index/rumo-index.module";
import { ReportsModule } from "./reports/reports.module";
import { SchedulerModule } from "./scheduler/scheduler.module";
import { SecurityAuditModule } from "./security-audit/security-audit.module";
import { TagsModule } from "./tags/tags.module";

const env = readEnv();

@Module({
  imports: [
    LoggerModule.forRoot(buildLoggerParams(env)),
    // Limite geral por IP (RNF-API-09). Rotas sensíveis terão limites próprios (RNF-SEG-42).
    ThrottlerModule.forRoot([{ name: "default", ...DEFAULT_LIMIT }]),
    DatabaseModule,
    // Cada área nova entra aqui, uma linha por módulo, sempre no fim da lista.
    AnalyticsModule,
    MailModule,
    AuthModule,
    CategoriesModule,
    AccountsModule,
    EntriesModule,
    SchedulerModule,
    RecurrencesModule,
    DiagnosisModule,
    BudgetsModule,
    CardsModule,
    CashFlowModule,
    AlertsModule,
    DebtsModule,
    HomeModule,
    RemindersModule,
    ImportsModule,
    CategoryRulesModule,
    TagsModule,
    ProfileModule,
    GoalsModule,
    LessonsModule,
    PremiumModule,
    MetricsModule,
    AdminModule,
    NetWorthModule,
    PlansModule,
    SecurityAuditModule,
    PrivacyModule,
    RumoIndexModule,
    ReportsModule,
    AiModule,
    AiToolsModule,
    ConversationsModule,
    EntryProposalsModule,
    PartnerLeadsModule,
    AdminPartnersModule,
    ConversationSampleModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_FILTER, useClass: AllErrorsFilter },
  ],
})
export class AppModule {}
