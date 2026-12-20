import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Response } from 'express';
import { DB } from '../db.module';
import type { Db } from '../db';
import { AuthorGuard } from '../identity/author.guard';
import { createMedia, localDir, MAX_BYTES, MIME_BY_EXT, storeLocal } from './media';

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > MAX_BYTES) throw new BadRequestException('file too large');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

@Controller('cms/media')
@UseGuards(AuthorGuard)
export class MediaController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Post() async create(@Body() raw: unknown) {
    const r = await createMedia(this.db, raw);
    if (!r.ok) throw new BadRequestException({ message: 'Validation failed', errors: r.error });
    return r.value;
  }

  // Local dev driver upload target (only meaningful when S3_BUCKET is unset).
  @Put(':id/file') async upload(@Param('id') id: string, @Req() req: IncomingMessage) {
    if (process.env.S3_BUCKET) throw new NotFoundException();
    const declared = Number(req.headers['content-length']);
    if (declared > MAX_BYTES) throw new BadRequestException('file too large');
    const r = await storeLocal(this.db, id, req.headers['content-type'], await readBody(req));
    if (!r.ok) throw r.status === 404 ? new NotFoundException() : new BadRequestException(r.error);
    return { ok: true };
  }
}

@Controller('media')
export class MediaServeController {
  @Get(':file') async serve(@Param('file') file: string, @Res() res: Response) {
    const m = /^[0-9a-f-]{36}\.(png|jpg|webp|svg)$/.exec(file);
    if (!m) throw new NotFoundException();
    const buf = await readFile(path.join(localDir(), file)).catch(() => null);
    if (!buf) throw new NotFoundException();
    // sandbox + nosniff so an uploaded SVG cannot run script on our origin
    res.set({
      'Content-Type': MIME_BY_EXT[m[1]],
      'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(buf);
  }
}
