import { Module } from '@nestjs/common';
import { ClickhouseRelay } from './clickhouse-relay';

// emit/readBatch/ack are plain functions taking the caller's db or tx; the module only hosts the relay.
@Module({ providers: [ClickhouseRelay], exports: [ClickhouseRelay] })
export class EventsModule {}
