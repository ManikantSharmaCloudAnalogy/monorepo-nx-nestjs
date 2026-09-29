import { Connection } from 'mongoose';
import {
  DBHealthCheckResult,
  DBHealthMetrics,
  HealthStatus,
} from '@poster-parlor-api/shared';

export class HealthChecker {
  constructor(private readonly connection: Connection) {}

  async check(): Promise<DBHealthCheckResult> {
    const readyState = this.connection.readyState;
    const isConnected = readyState === 1;
    let latency: number | undefined;
    let serverVersion: string | undefined;
    const errors: string[] = [];

    if (isConnected) {
      try {
        const pingStart = Date.now();
        const database = this.connection.db;

        if (!database) {
          throw new Error('MongoDB database handle is unavailable');
        }

        const info = await database.admin().serverInfo();
        serverVersion = info['version'];
        latency = Date.now() - pingStart;
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }

    const readyStateText = this.stateText(readyState);
    const metrics: DBHealthMetrics = {
      isConnected,
      readyState: readyStateText,
      readyStateText,
      host: this.connection.host,
      port: this.connection.port,
      dbName: this.connection.name,
       serverVersion,
       latency,
      lastChecked: new Date(),
    };

   const status = this.resolveStatus(isConnected, latency, errors);

    return {
      status,
      metrics,
      errors,
    };
  }

  private stateText(code: number): string {
    return (
      ({
        0: 'disconnected',
        1: 'connected',
        2: 'connecting',
        3: 'disconnecting',
        99: 'uninitialized',
      } as Record<number, string>)[code] ?? 'unknown'
    );
  }

  private resolveStatus(
    connected: boolean,
    latency: number | undefined,
    errors: string[],
  ): HealthStatus {
    if (!connected) return 'unhealthy';
    if (errors.length > 0 || (latency !== undefined && latency > 1000)) {
      return 'degraded';
    }
    return 'healthy';
  }
}