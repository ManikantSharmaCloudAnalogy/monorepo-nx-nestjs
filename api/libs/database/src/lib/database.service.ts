import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseHealthMonitor } from './health/health.monitor';
import { HealthChecker } from './health/health.checker';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

@Injectable()
export class DatabseHealthService implements OnModuleDestroy, OnModuleInit {
  private monitor!: DatabaseHealthMonitor;
  private checker!: HealthChecker;

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onModuleInit() {
    this.checker = new HealthChecker(this.connection);
    await this.waitForConnection();
    this.monitor = new DatabaseHealthMonitor(this.checker, 30000);
    this.monitor.start();
  }
  async onModuleDestroy() {
    this.monitor.stop();
    await this.connection.close();
  }
  async checkHealth() {
    const res = await this.checker.check();
    return res;
  }
  private waitForConnection(): Promise<void> {
    return new Promise((resolve) => {
      if (this.connection.readyState === 1) {
        resolve();
        return;
      }

      this.connection.once('connected', () => resolve());
    });
  }
}
