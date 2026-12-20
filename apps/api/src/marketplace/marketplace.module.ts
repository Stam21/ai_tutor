import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { BillingController } from './billing.controller';
import { EntitlementGuard } from './entitlement.guard';

@Module({
  imports: [IdentityModule],
  controllers: [BillingController],
  providers: [EntitlementGuard],
  exports: [EntitlementGuard],
})
export class MarketplaceModule {}
