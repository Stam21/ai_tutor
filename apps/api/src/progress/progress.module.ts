import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ParentSummaryController } from './parent-summary.controller';
import { ProgressController } from './progress.controller';
import { MasteryWorker } from './mastery-worker';

@Module({
  imports: [IdentityModule],
  controllers: [ProgressController, ParentSummaryController],
  providers: [MasteryWorker],
})
export class ProgressModule {}
