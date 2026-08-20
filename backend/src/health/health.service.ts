import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { DataSource } from 'typeorm';
import { Queue } from 'bullmq';
import { PASS2_QUEUE } from '../analysis/pass2.constants';

export interface HealthResult {
  status: 'ok' | 'error';
  dependencies?: string[];
}

@Injectable()
export class HealthService implements OnApplicationShutdown {
  private shuttingDown = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectQueue(PASS2_QUEUE) private readonly queue: Queue,
  ) {}

  live(): Promise<HealthResult> {
    return Promise.resolve({ status: 'ok' });
  }

  async ready(): Promise<HealthResult> {
    if (this.shuttingDown) {
      return { status: 'error', dependencies: ['shutdown'] };
    }

    const dependencies: string[] = [];
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      dependencies.push('database');
    }
    try {
      await this.queue.waitUntilReady();
    } catch {
      dependencies.push('redis');
    }
    return dependencies.length > 0
      ? { status: 'error', dependencies }
      : { status: 'ok' };
  }

  beginShutdown(): void {
    this.shuttingDown = true;
  }

  onApplicationShutdown(): void {
    this.beginShutdown();
  }
}
