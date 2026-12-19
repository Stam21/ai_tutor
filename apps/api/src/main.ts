import './instrument';
import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import { AppModule } from './app.module';
import type { Auth } from './identity/auth';
import { AUTH } from './identity/auth.token';

async function bootstrap() {
  // Better Auth must read the raw body, so JSON parsing is added after its handler.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production' }),
  });
  const authHandler = toNodeHandler(app.get<Auth>(AUTH));
  app.use((req: IncomingMessage, res: ServerResponse, next: () => void) =>
    req.url?.startsWith('/api/auth/') ? authHandler(req, res) : next(),
  );
  app.useBodyParser('json');
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 4000);
}
void bootstrap();
