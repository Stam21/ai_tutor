import { Module } from '@nestjs/common';
import { AuthorGuard } from '../identity/author.guard';
import { IdentityModule } from '../identity/identity.module';
import { TutorController, TutorDeskController } from './tutor.controller';

@Module({
  imports: [IdentityModule],
  controllers: [TutorController, TutorDeskController],
  providers: [AuthorGuard],
})
export class TutorModule {}
