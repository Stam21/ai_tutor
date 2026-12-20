import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ParentSummaryController } from './parent-summary.controller';
import { ProgressController } from './progress.controller';

@Module({ imports: [IdentityModule], controllers: [ProgressController, ParentSummaryController] })
export class ProgressModule {}
