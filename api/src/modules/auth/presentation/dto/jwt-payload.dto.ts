import { UserStatus } from '@/common/models/enums/user-status.enum';
import { JwtTokenType } from '@/modules/auth/domain/constants/jwt-token-type.constants';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class JwtPayloadDto {
  @ApiPropertyOptional({
    description: 'Tipo do token JWT emitido pela API (access ou refresh)',
    enum: Object.values(JwtTokenType),
    example: JwtTokenType.ACCESS,
  })
  typ?: JwtTokenType;

  @ApiProperty({
    description: 'Identificador único do token (JWT ID)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  jti: string;

  @ApiPropertyOptional({
    description:
      'Identificador da família do refresh token (um por login, preservado nas rotações). Ausente em refresh tokens emitidos antes das famílias e nos access tokens',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  fid?: string;

  @ApiProperty({
    description: 'ID do usuário (subject)',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  sub: string;

  @ApiProperty({
    description: 'E-mail do usuário',
    example: 'joao.silva@email.com',
  })
  email: string;

  @ApiProperty({
    description: 'Status atual do usuário',
    enum: UserStatus,
    example: 'active',
  })
  status: UserStatus;

  @ApiPropertyOptional({
    description: 'Versão da credencial usada para revogação global de tokens',
    example: 1,
  })
  credentialVersion?: number;

  @ApiPropertyOptional({
    description: 'Timestamp de expiração do token (Unix timestamp)',
    example: 1707400000,
  })
  exp?: number;

  @ApiPropertyOptional({
    description: 'Timestamp de criação do token (Unix timestamp)',
    example: 1707396400,
  })
  iat?: number;
}
