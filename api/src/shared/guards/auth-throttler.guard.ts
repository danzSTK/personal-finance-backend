import {
  AUTH_THROTTLE_PROFILE_KEY,
  type AuthThrottleProfile,
} from '@/common/decorators/auth-throttle-profile.decorator';
import throttleConfig, { DEFAULT_THROTTLER_NAME } from '@/config/throttle.config';
import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';

/**
 * `ThrottlerGuard` global que, nas rotas marcadas com `@AuthThrottle(perfil)`, substitui
 * `limit`, `ttl` e `blockDuration` pelos valores configurados em `throttleConfig.auth`
 * (`THROTTLE_AUTH_*`), somente para o throttler `default`. Demais rotas seguem o throttler `default` e seus `@Throttle` próprios.
 * A chave do contador (classe + handler + nome do throttler + IP) não muda.
 */
@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    @Inject(throttleConfig.KEY) private readonly throttleSettings: ConfigType<typeof throttleConfig>,
  ) {
    super(options, storageService, reflector);
  }

  protected override handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const profile = this.reflector.getAllAndOverride<AuthThrottleProfile | undefined>(AUTH_THROTTLE_PROFILE_KEY, [
      requestProps.context.getHandler(),
      requestProps.context.getClass(),
    ]);

    if (!profile || requestProps.throttler.name !== DEFAULT_THROTTLER_NAME) {
      return super.handleRequest(requestProps);
    }

    const { ttl, limit, blockDuration } = this.throttleSettings.auth[profile];

    return super.handleRequest({ ...requestProps, ttl, limit, blockDuration });
  }
}
