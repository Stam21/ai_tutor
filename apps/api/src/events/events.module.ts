import { Module } from '@nestjs/common';

// Library module: emit/readBatch/ack are plain functions taking the caller's db or tx.
@Module({})
export class EventsModule {}
