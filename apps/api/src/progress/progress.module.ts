import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { NextController } from './next.controller';
import { ParentSummaryController } from './parent-summary.controller';
import { ProgressController } from './progress.controller';
import { MasteryWorker } from './mastery-worker';

@Module({
  imports: [IdentityModule],
  controllers: [ProgressController, ParentSummaryController, NextController],
  providers: [MasteryWorker],
})
export class ProgressModule {}
