import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { GamesController, InternalGamesController } from './games.controller';

@Module({ imports: [IdentityModule], controllers: [GamesController, InternalGamesController] })
export class GamesModule {}
