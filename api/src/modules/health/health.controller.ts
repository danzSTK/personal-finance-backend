import { IsPublic } from '@/common/decorators/is-public.decorator';
import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { READINESS_CACHE_CONTROL, ReadinessStatuses } from './constants/health.constants';
import { ReadinessResponseDto } from './dto/readiness.response.dto';
import { ReadinessService } from './readiness.service';

@ApiTags('health')
@IsPublic()
@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private readiness: ReadinessService,
  ) {}

  @Get('liveness')
  @HealthCheck()
  @SkipThrottle({ default: true })
  @ApiOperation({
    summary: 'Liveness probe',
    description: 'Valida se a aplicação está viva (sem checar dependências externas).',
  })
  @ApiResponse({
    status: 200,
    description: 'Aplicação viva',
  })
  liveness() {
    return this.health.check([]);
  }

  @Get('readiness')
  @Header('Cache-Control', READINESS_CACHE_CONTROL)
  @SkipThrottle({ default: true })
  @ApiOperation({
    summary: 'Readiness probe',
    description:
      'Valida dependências críticas (Postgres, Redis e memória). O resultado fica em cache curto e o corpo informa apenas up/down por componente.',
  })
  @ApiResponse({
    status: 200,
    description: 'Aplicação pronta para receber tráfego',
    type: ReadinessResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'Alguma dependência crítica indisponível (mesmo corpo, sem detalhes internos)',
    type: ReadinessResponseDto,
  })
  async getReadiness(@Res({ passthrough: true }) response: Response): Promise<ReadinessResponseDto> {
    const result = await this.readiness.check();

    if (result.status === ReadinessStatuses.ERROR) {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return result;
  }
}
