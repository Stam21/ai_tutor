import { Module } from '@nestjs/common';
import { DbModule } from './db.module';
import { HealthController } from './health.controller';
import { CurriculumModule } from './curriculum/curriculum.module';
import { ContentModule } from './content/content.module';
import { IdentityModule } from './identity/identity.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { PracticeModule } from './practice/practice.module';
import { EventsModule } from './events/events.module';
import { ProgressModule } from './progress/progress.module';
import { GamesModule } from './games/games.module';
import { CommunityModule } from './community/community.module';
import { InsightsModule } from './insights/insights.module';
import { TutorModule } from './tutor/tutor.module';
import { AccountModule } from './account/account.module';

@Module({
  imports: [
    DbModule,
    IdentityModule,
    CurriculumModule,
    ContentModule,
    PracticeModule,
    ProgressModule,
    MarketplaceModule,
    EventsModule,
    GamesModule,
    CommunityModule,
    TutorModule,
    InsightsModule,
    AccountModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
