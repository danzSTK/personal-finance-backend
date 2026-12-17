export const JWT_SIGNING_ALGORITHM = 'HS256' as const;

export const JwtTokenType = {
  ACCESS: 'access',
  REFRESH: 'refresh',
} as const;

export type JwtTokenType = (typeof JwtTokenType)[keyof typeof JwtTokenType];
