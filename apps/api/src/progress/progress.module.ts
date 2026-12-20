import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { devProgressControllers } from './dev-seed.controller';
import { MasteryWorker } from './mastery-worker';
import { NextController } from './next.controller';
import { ParentSummaryController } from './parent-summary.controller';
import { ProgressController } from './progress.controller';
import { practiceFixtureControllers } from './practice-fixture.controller';
import { XpRunner } from './xp-runner';
import { devLeaderboardSeed } from './dev-leaderboard-seed';

@Module({
  imports: [IdentityModule],
  controllers: [
    ProgressController,
    ParentSummaryController,
    NextController,
    ...devProgressControllers(),
    ...devLeaderboardSeed(),
    ...practiceFixtureControllers(),
  ],
  providers: [MasteryWorker, XpRunner],
})
export class ProgressModule {}
