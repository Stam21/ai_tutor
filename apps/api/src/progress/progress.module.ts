import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ProgressController } from './progress.controller';

@Module({ imports: [IdentityModule], controllers: [ProgressController] })
export class ProgressModule {}
