import { RESPONSE_OBJECT_TYPES } from '@/common/models/constants';
import { ApiProperty } from '@nestjs/swagger';
import { HealthCheckStatuses, ReadinessStatuses } from '../constants/health.constants';
import type { HealthCheckStatus, ReadinessStatus } from '../constants/health.constants';

export class ReadinessChecksDto {
  @ApiProperty({ enum: Object.values(HealthCheckStatuses), example: HealthCheckStatuses.UP })
  postgres!: HealthCheckStatus;

  @ApiProperty({ enum: Object.values(HealthCheckStatuses), example: HealthCheckStatuses.UP })
  redis!: HealthCheckStatus;

  @ApiProperty({ enum: Object.values(HealthCheckStatuses), example: HealthCheckStatuses.UP })
  memory_heap!: HealthCheckStatus;
}

/** Corpo mínimo da readiness: apenas `up`/`down` por componente, nunca mensagens internas. */
export class ReadinessResponseDto {
  @ApiProperty({ example: RESPONSE_OBJECT_TYPES.HEALTH_READINESS })
  object!: typeof RESPONSE_OBJECT_TYPES.HEALTH_READINESS;

  @ApiProperty({ enum: Object.values(ReadinessStatuses), example: ReadinessStatuses.OK })
  status!: ReadinessStatus;

  @ApiProperty({ type: ReadinessChecksDto })
  checks!: ReadinessChecksDto;

  static fromChecks(checks: ReadinessChecksDto): ReadinessResponseDto {
    const dto = new ReadinessResponseDto();
    dto.object = RESPONSE_OBJECT_TYPES.HEALTH_READINESS;
    dto.status = Object.values(checks).every(check => check === HealthCheckStatuses.UP)
      ? ReadinessStatuses.OK
      : ReadinessStatuses.ERROR;
    dto.checks = checks;
    return dto;
  }
}
