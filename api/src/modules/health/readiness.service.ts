import healthConfig from '@/config/health.config';
import { RedisService } from '@/database/redis/redis.service';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  HealthCheckStatus,
  HealthCheckStatuses,
  READINESS_HEAP_LIMIT_BYTES,
  READINESS_PROBE_TIMEOUT_MS,
  REDIS_PONG_REPLY,
} from './constants/health.constants';
import { ReadinessResponseDto } from './dto/readiness.response.dto';

interface CachedReadiness {
  result: ReadinessResponseDto;
  expiresAt: number;
}

/**
 * Verifica as dependências críticas para a readiness (RR-01..RR-03).
 *
 * O resultado fica em cache por `HEALTH_READINESS_CACHE_TTL_MS` e chamadas simultâneas
 * sem cache válido compartilham uma única verificação. Falhas das sondas nunca saem
 * deste serviço: viram apenas `down`.
 */
@Injectable()
export class ReadinessService {
  private cached?: CachedReadiness;
  private inFlight?: Promise<ReadinessResponseDto>;

  constructor(
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
    @Inject(healthConfig.KEY) private readonly config: ConfigType<typeof healthConfig>,
  ) {}

  check(): Promise<ReadinessResponseDto> {
    if (this.cached && Date.now() < this.cached.expiresAt) {
      return Promise.resolve(this.cached.result);
    }

    this.inFlight ??= this.runChecks().finally(() => {
      this.inFlight = undefined;
    });

    return this.inFlight;
  }

  private async runChecks(): Promise<ReadinessResponseDto> {
    const [postgres, redis] = await Promise.all([
      this.probe(async () => {
        await this.dataSource.query('SELECT 1');
        return true;
      }),
      this.probe(async () => (await this.redisService.getClient().ping()) === REDIS_PONG_REPLY),
    ]);

    const result = ReadinessResponseDto.fromChecks({
      postgres,
      redis,
      memory_heap:
        process.memoryUsage().heapUsed <= READINESS_HEAP_LIMIT_BYTES
          ? HealthCheckStatuses.UP
          : HealthCheckStatuses.DOWN,
    });
    this.cached = { result, expiresAt: Date.now() + this.config.readiness.cacheTtlMs };

    return result;
  }

  private async probe(run: () => Promise<boolean>): Promise<HealthCheckStatus> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<false>(resolve => {
      timer = setTimeout(() => resolve(false), READINESS_PROBE_TIMEOUT_MS);
      timer.unref();
    });

    try {
      const healthy = await Promise.race([run().catch(() => false), timeout]);
      return healthy ? HealthCheckStatuses.UP : HealthCheckStatuses.DOWN;
    } finally {
      clearTimeout(timer);
    }
  }
}
