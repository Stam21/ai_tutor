import { Module } from '@nestjs/common';
import { AuthorGuard } from '../identity/author.guard';
import { IdentityModule } from '../identity/identity.module';
import {
  EscapeRoomsController,
  GamesController,
  InternalGamesController,
} from './games.controller';

@Module({
  imports: [IdentityModule],
  controllers: [GamesController, InternalGamesController, EscapeRoomsController],
  providers: [AuthorGuard],
})
export class GamesModule {}
