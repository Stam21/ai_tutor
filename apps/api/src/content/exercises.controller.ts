import {
  BadRequestException,
  Body,
  ConflictException,
  ForbiddenException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { DB } from '../db.module';
import type { Db } from '../db';
import { WriterGuard } from './writer.guard';
import {
  addComment,
  createExercise,
  getExercise,
  listComments,
  listExercises,
  transitionExercise,
  updateExercise,
  type Result,
} from './exercises';
import { importDrafts, MAX_UPLOAD } from './import';

async function readUpload(req: IncomingMessage) {
  if (Number(req.headers['content-length']) > MAX_UPLOAD)
    throw new BadRequestException('file too large');
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > MAX_UPLOAD) throw new BadRequestException('file too large');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

type Req = { user: { id: string }; ownerId?: string };
const uid = (req: Req) => req.user.id;

export function unwrap<T>(r: Result<T>): T {
  if (r.ok) return r.value;
  if (r.status === 403) throw new ForbiddenException(r.error);
  if (r.status === 404) throw new NotFoundException();
  if (r.status === 409) throw new ConflictException(r.error);
  throw new BadRequestException({ message: 'Validation failed', errors: r.error });
}

// Raw-body upload: POST /api/cms/import?format=docx|tex&subject=...; body is the file bytes.
@Controller('cms/import')
@UseGuards(WriterGuard)
export class ImportController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Post() async import(@Query() q: unknown, @Req() req: IncomingMessage & Req) {
    return importDrafts(this.db, q, await readUpload(req), uid(req), req.ownerId).then(unwrap);
  }
}

@Controller('cms/exercises')
@UseGuards(WriterGuard)
export class ExercisesController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Post() create(@Body() raw: unknown, @Req() req: Req) {
    return createExercise(this.db, raw, uid(req), req.ownerId).then(unwrap);
  }

  @Get() list(@Query() q: unknown, @Req() req: Req) {
    return listExercises(this.db, q, req.ownerId).then(unwrap);
  }

  @Get(':id') async get(@Param('id', ParseIntPipe) id: number) {
    const ex = await getExercise(this.db, id);
    if (!ex) throw new NotFoundException();
    return ex;
  }

  @Patch(':id') update(
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
    @Req() req: never,
  ) {
    return updateExercise(this.db, id, raw, uid(req)).then(unwrap);
  }

  @Post(':id/transition') transition(
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
    @Req() req: never,
  ) {
    return transitionExercise(this.db, id, raw, uid(req)).then(unwrap);
  }

  @Post(':id/versions/:versionId/comments') comment(
    @Param('id', ParseIntPipe) id: number,
    @Param('versionId', ParseIntPipe) versionId: number,
    @Body() raw: unknown,
    @Req() req: never,
  ) {
    return addComment(this.db, id, versionId, raw, uid(req)).then(unwrap);
  }

  @Get(':id/versions/:versionId/comments') comments(
    @Param('id', ParseIntPipe) id: number,
    @Param('versionId', ParseIntPipe) versionId: number,
  ) {
    return listComments(this.db, id, versionId).then(unwrap);
  }
}
