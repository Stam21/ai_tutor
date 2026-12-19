import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { PracticeController } from './practice.controller';

@Module({ imports: [IdentityModule, MarketplaceModule], controllers: [PracticeController] })
export class PracticeModule {}
