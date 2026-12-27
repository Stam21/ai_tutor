import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { BillingController } from './billing.controller';
import { EntitlementGuard } from './entitlement.guard';
import { AuthorGuard } from '../identity/author.guard';
import {
  MarketController,
  MarketDeskController,
  MarketOnGuard,
  MarketStateController,
  ShopController,
  SignedInGuard,
} from './shop.controller';
import { devMarketplaceControllers } from './dev-seed-premium.controller';

@Module({
  imports: [IdentityModule],
  controllers: [
    BillingController,
    MarketStateController,
    ShopController,
    MarketController,
    MarketDeskController,
    ...devMarketplaceControllers(),
  ],
  providers: [EntitlementGuard, AuthorGuard, MarketOnGuard, SignedInGuard],
  exports: [EntitlementGuard],
})
export class MarketplaceModule {}
