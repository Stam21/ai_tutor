import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { EntitlementGuard } from './entitlement.guard';

@Module({ imports: [IdentityModule], providers: [EntitlementGuard], exports: [EntitlementGuard] })
export class MarketplaceModule {}
