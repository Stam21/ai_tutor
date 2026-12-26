import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { AuthorGuard } from '../identity/author.guard';
import { PracticeController } from './practice.controller';
import { QualityController } from './quality.controller';

@Module({
  imports: [IdentityModule, MarketplaceModule],
  controllers: [PracticeController, QualityController],
  providers: [AuthorGuard],
})
export class PracticeModule {}
