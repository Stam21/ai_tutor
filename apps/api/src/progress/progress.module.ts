import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { MasteryWorker } from './mastery-worker';
import { NextController } from './next.controller';
import { ParentSummaryController } from './parent-summary.controller';
import { ProgressController } from './progress.controller';
import { XpRunner } from './xp-runner';

@Module({
  imports: [IdentityModule],
  controllers: [ProgressController, ParentSummaryController, NextController],
  providers: [MasteryWorker, XpRunner],
})
export class ProgressModule {}
