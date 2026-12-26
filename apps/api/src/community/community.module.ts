import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { CommunityController, CommunityGuard } from './community.controller';

@Module({
  imports: [IdentityModule],
  controllers: [CommunityController],
  providers: [CommunityGuard],
})
export class CommunityModule {}
