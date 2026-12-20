import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { BillingController } from './billing.controller';
import { EntitlementGuard } from './entitlement.guard';
import { devMarketplaceControllers } from './dev-seed-premium.controller';

@Module({
  imports: [IdentityModule],
  controllers: [BillingController, ...devMarketplaceControllers()],
  providers: [EntitlementGuard],
  exports: [EntitlementGuard],
})
export class MarketplaceModule {}
