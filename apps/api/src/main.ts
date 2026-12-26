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
import { setClientIp } from './identity/client-ip';
import { assertEmailConfig } from './identity/email';

async function bootstrap() {
  assertEmailConfig();
  // Better Auth must read the raw body, so JSON parsing is added after its handler.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production' }),
  });
  const authHandler = toNodeHandler(app.get<Auth>(AUTH));
  app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/auth/')) return next();
    setClientIp(req);
    return authHandler(req, res);
  });
  // the Stripe webhook signature covers the exact bytes, so keep them for that route only
  app.useBodyParser('json', {
    verify: (req: IncomingMessage & { rawBody?: Buffer }, _res: unknown, buf: Buffer) => {
      if (req.url === '/api/billing/webhook') req.rawBody = buf;
    },
  } as object); // Nest's option type omits body-parser's `verify`, which it passes through
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 4000);
}
void bootstrap();
