import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ExercisesController, ImportController } from './exercises.controller';
import { WriterGuard } from './writer.guard';
import { PublicContentController } from './public.controller';
import { MediaController, MediaServeController } from './media.controller';

@Module({
  imports: [IdentityModule],
  controllers: [
    ExercisesController,
    ImportController,
    PublicContentController,
    MediaController,
    MediaServeController,
  ],
  providers: [WriterGuard],
})
export class ContentModule {}
