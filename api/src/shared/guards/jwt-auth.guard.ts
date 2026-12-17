import { IS_PUBLIC_KEY } from '@/common/decorators/is-public.decorator';
import { type AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import { clearAuthCookies } from '@/common/utils/auth-cookies.util';
import {
  classifyJwtAuthFailure,
  hasNonEmptyAccessTokenCookie,
  isAnomalousJwtRejection,
  JwtRejectionLogRateLimiter,
  shouldClearAuthCookies,
} from '@/shared/auth/jwt-auth-rejection';
import { type IMetricsRecorder, METRICS_RECORDER } from '@/shared/observability';
import {
  ObservabilityLogEvents,
  ObservabilityMetricNames,
} from '@/shared/observability/constants/observability.constants';
import { ExecutionContext, Inject, Injectable, Logger, Optional, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { type Response } from 'express';
import { Observable } from 'rxjs';

const JWT_ACCESS_TOKEN_KIND = 'access';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);
  private readonly rejectionLogRateLimiter = new JwtRejectionLogRateLimiter();

  constructor(
    private readonly reflector: Reflector,
    @Optional()
    @Inject(METRICS_RECORDER)
    private readonly metricsRecorder?: IMetricsRecorder,
  ) {
    super();
  }

  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }

  handleRequest<TUser = unknown>(err: unknown, user: TUser, info: unknown, context: ExecutionContext): TUser {
    if (!err && user) {
      return user;
    }

    if (err && !(err instanceof UnauthorizedException)) {
      if (err instanceof Error) {
        throw err;
      }

      throw new Error(typeof err === 'string' ? err : 'Unexpected authentication error');
    }

    const http = context.switchToHttp();
    const request = http.getRequest<AuthRequest>();
    const response = http.getResponse<Response>();

    const reason = classifyJwtAuthFailure(err, info, hasNonEmptyAccessTokenCookie(request));

    if (shouldClearAuthCookies(reason)) {
      clearAuthCookies(response);
    }

    this.metricsRecorder?.incrementCounter(ObservabilityMetricNames.AUTH_JWT_REJECTED_TOTAL, {
      reason,
      tokenKind: JWT_ACCESS_TOKEN_KIND,
    });

    if (isAnomalousJwtRejection(reason)) {
      const rateLimitDecision = this.rejectionLogRateLimiter.consume(reason);

      if (rateLimitDecision.allowed) {
        this.logger.warn({
          event: ObservabilityLogEvents.AUTH_JWT_REJECTED,
          reason,
          tokenKind: JWT_ACCESS_TOKEN_KIND,
          ...(rateLimitDecision.suppressedCount > 0 ? { suppressedCount: rateLimitDecision.suppressedCount } : {}),
        });
      }
    }

    throw err instanceof UnauthorizedException ? err : new UnauthorizedException();
  }
}
