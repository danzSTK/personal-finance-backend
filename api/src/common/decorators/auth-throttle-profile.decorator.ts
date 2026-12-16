import { type AUTH_CONSTANTS } from '@/common/models/constants/auth.constants';
import { SetMetadata } from '@nestjs/common';

export type AuthThrottleProfile = keyof typeof AUTH_CONSTANTS.throttles;

export const AUTH_THROTTLE_PROFILE_KEY = 'auth_throttle_profile';

/**
 * Associa a rota a um perfil de throttle de autenticação (`signin` ou `signup`).
 * Limite, janela e bloqueio são resolvidos em runtime por `AuthThrottlerGuard`
 * a partir de `throttleConfig` (`THROTTLE_AUTH_*`), com `AUTH_CONSTANTS.throttles` como default.
 */
export const AuthThrottle = (profile: AuthThrottleProfile): MethodDecorator & ClassDecorator =>
  SetMetadata(AUTH_THROTTLE_PROFILE_KEY, profile);
