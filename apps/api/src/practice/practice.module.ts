import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { PracticeController } from './practice.controller';

@Module({ imports: [IdentityModule], controllers: [PracticeController] })
export class PracticeModule {}
