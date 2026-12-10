import { AllowPendingEmailVerification } from '@/common/decorators/allow-pending-email-verification.decorator';
import { CurrentSessionInfo } from '@/common/decorators/current-session-info.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { IsPublic } from '@/common/decorators/is-public.decorator';
import { RefreshToken } from '@/common/decorators/refresh-token.decorator';
import { PlatformErrorResponseDto } from '@/common/dto/platform-error.response.dto';
import { UserProfileResponseDto } from '@/common/dto/user-profile.response.dto';
import { AUTH_CONSTANTS } from '@/common/models/constants';
import { type SessionMetadata } from '@/common/models/interfaces';
import { type AuthRequest } from '@/common/models/interfaces/auth-request.interface';
import { resolveTrustedClientIp } from '@/common/utils/client-ip.util';
import appConfig from '@/config/app.config';
import jwtConfig from '@/config/jwt.config';
import { RefreshTokenValidationService } from '@/modules/auth/application/services/refresh-token-validation.service';
import { ChangeUserPasswordUseCase } from '@/modules/auth/application/use-cases/change-user-password/change-user-password.use-case';
import { ConfirmEmailVerificationUseCase } from '@/modules/auth/application/use-cases/confirm-email-verification/confirm-email-verification.use-case';
import { GetActiveSessionsUseCase } from '@/modules/auth/application/use-cases/get-active-sessions/get-active-sessions.use-case';
import { GetEmailVerificationResendStatusUseCase } from '@/modules/auth/application/use-cases/get-email-verification-resend-status/get-email-verification-resend-status.use-case';
import { GetPasswordChangeStatusUseCase } from '@/modules/auth/application/use-cases/get-password-change-status/get-password-change-status.use-case';
import { LinkEmailProviderUseCase } from '@/modules/auth/application/use-cases/link-email-provider/link-email-provider.use-case';
import { LogoutUseCase } from '@/modules/auth/application/use-cases/logout/logout.use-case';
import { RefreshTokensUseCase } from '@/modules/auth/application/use-cases/refresh-tokens/refresh-tokens.use-case';
import { ResendEmailVerificationUseCase } from '@/modules/auth/application/use-cases/resend-email-verification/resend-email-verification.use-case';
import { RevokeSessionUseCase } from '@/modules/auth/application/use-cases/revoke-session/revoke-session.use-case';
import { SignInUseCase } from '@/modules/auth/application/use-cases/sign-in/sign-in.use-case';
import { SignUpUseCase } from '@/modules/auth/application/use-cases/sign-up/sign-up.use-case';
import { GoogleAuthGuard } from '@/modules/auth/infrastructure/guards/google-auth.guard';
import { GoogleLinkAuthGuard } from '@/modules/auth/infrastructure/guards/google-link-auth.guard';
import { GoogleLinkInitAuthGuard } from '@/modules/auth/infrastructure/guards/google-link-init-auth.guard';
import { JwtRefreshGuard } from '@/modules/auth/infrastructure/guards/jwt-refresh.guard';
import { LocalAuthGuard } from '@/modules/auth/infrastructure/guards/local-auth.guard';
import { GOOGLE_OAUTH_REDIRECT_ERROR_QUERY_PARAM } from '@/modules/auth/infrastructure/constants/google-oauth-redirect.constants';
import { GoogleLinkAuthPayload } from '@/modules/auth/infrastructure/strategies/google-link.strategy';
import { GoogleLoginAuthPayload } from '@/modules/auth/infrastructure/strategies/google.strategy';
import { type RefreshStrategyResponse } from '@/modules/auth/infrastructure/strategies/refresh-strategy-response.interface';
import { PasswordChangeCostGuard } from '@/modules/auth/presentation/guards/password-change-cost.guard';
import { EmailVerificationResendStatus } from '@/modules/auth/domain/constants/email-verification.constants';
import { User } from '@/modules/users/domain/entities/user.entity';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import {
  ApiBody,
  ApiCookieAuth,
  ApiExcludeEndpoint,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type Request, type Response } from 'express';
import ms, { StringValue } from 'ms';
import { ChangeUserPasswordDto } from '../dto/change-user-password.dto';
import { ChangeUserPasswordResponseDto } from '../dto/change-user-password.response.dto';
import { ConfirmEmailVerificationDto } from '../dto/confirm-email-verification.dto';
import { EmailVerificationConfirmationResponseDto } from '../dto/email-verification-confirmation.response.dto';
import {
  EmailVerificationResendStatusAlreadyVerifiedResponseDto,
  EmailVerificationResendStatusAvailableResponseDto,
  EmailVerificationResendStatusBlockedResponseDto,
  EmailVerificationResendStatusResponseDto,
  toEmailVerificationResendStatusResponseDto,
} from '../dto/email-verification-resend-status.response.dto';
import { EmailVerificationResendResponseDto } from '../dto/email-verification-resend.response.dto';
import { LinkEmailProviderDto } from '../dto/link-email-provider.dto';
import { LinkEmailProviderResponseDto } from '../dto/link-email-provider.response.dto';
import { LoginEmailDto } from '../dto/login-email.dto';
import { PasswordChangeStatusResponseDto } from '../dto/password-change-status.response.dto';
import { RegisterDto } from '../dto/register.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly signUpUseCase: SignUpUseCase,
    private readonly signInUseCase: SignInUseCase,
    private readonly logoutUseCase: LogoutUseCase,
    private readonly confirmEmailVerificationUseCase: ConfirmEmailVerificationUseCase,
    private readonly resendEmailVerificationUseCase: ResendEmailVerificationUseCase,
    private readonly refreshTokensUseCase: RefreshTokensUseCase,
    private readonly getActiveSessionsUseCase: GetActiveSessionsUseCase,
    private readonly revokeSessionUseCase: RevokeSessionUseCase,
    private readonly linkEmailProviderUseCase: LinkEmailProviderUseCase,
    private readonly refreshTokenValidationService: RefreshTokenValidationService,
    private readonly changeUserPasswordUseCase: ChangeUserPasswordUseCase,
    private readonly getPasswordChangeStatusUseCase: GetPasswordChangeStatusUseCase,
    private readonly getEmailVerificationResendStatusUseCase: GetEmailVerificationResendStatusUseCase,

    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,

    @Inject(appConfig.KEY)
    private readonly appConfiguration: ConfigType<typeof appConfig>,
  ) {}

  @Throttle({
    default: {
      ttl: AUTH_CONSTANTS.throttles.signup.ttl,
      limit: AUTH_CONSTANTS.throttles.signup.limit,
      blockDuration: AUTH_CONSTANTS.throttles.signup.blockDuration,
    },
  })
  @Post('sign-up')
  @IsPublic()
  @ApiOperation({
    summary: 'Registrar novo usuário',
    description: 'Cria uma nova conta e inicia sessão via cookies HttpOnly de access e refresh token.',
  })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({
    status: 201,
    description: 'Usuário criado com sucesso',
    headers: {
      'Set-Cookie': {
        description:
          'Cookie HttpOnly contendo o refresh token. Ex.: refreshToken=<token>; HttpOnly; Path=/auth; Max-Age=604800;',
        schema: { type: 'string' },
        example: 'refreshToken=abc123; Path=/auth; HttpOnly; Secure; SameSite=Lax',
      },
    },
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string', example: '123e4567-e89b-12d3-a456-426614174000' },
        lastName: { type: 'string', example: 'Silva', nullable: true },
        firstName: { type: 'string', example: 'João', nullable: true },
        userName: { type: 'string', example: 'john_doe', nullable: true },
        email: { type: 'string', example: 'joao.silva@email.com' },
        status: { type: 'string', example: 'ACTIVE' },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
        providers: { type: 'array', items: { type: 'object' } },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Dados de registro inválidos', type: PlatformErrorResponseDto })
  @ApiResponse({ status: 409, description: 'E-mail ou username já cadastrado', type: PlatformErrorResponseDto })
  async signUp(
    @Body() signUpDto: RegisterDto,
    @CurrentSessionInfo() sessionInfo: SessionMetadata,
    @Res({ passthrough: true }) res: Response,
  ): Promise<UserProfileResponseDto> {
    const { accessToken, refreshToken, user } = await this.signUpUseCase.execute({
      email: signUpDto.email,
      password: signUpDto.password,
      firstName: signUpDto.firstName,
      lastName: signUpDto.lastName,
      userName: signUpDto.userName,
      sessionMetadata: sessionInfo,
    });

    this.setRefreshTokenCookie(res, refreshToken);
    this.setAccessTokenCookie(res, accessToken);

    return UserProfileResponseDto.fromEntity(user);
  }

  @Throttle({
    default: {
      ttl: AUTH_CONSTANTS.throttles.signin.ttl,
      limit: AUTH_CONSTANTS.throttles.signin.limit,
      blockDuration: AUTH_CONSTANTS.throttles.signin.blockDuration,
    },
  })
  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  @IsPublic()
  @UseGuards(LocalAuthGuard)
  @ApiOperation({
    summary: 'Autenticar usuário',
    description: 'Realiza login com e-mail e senha e autentica via cookies HttpOnly (access + refresh).',
  })
  @ApiBody({ type: LoginEmailDto })
  @ApiResponse({
    status: 200,
    description: 'Login realizado com sucesso',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string', example: '123e4567-e89b-12d3-a456-426614174000' },
        lastName: { type: 'string', example: 'Silva', nullable: true },
        firstName: { type: 'string', example: 'João', nullable: true },
        userName: { type: 'string', example: 'john_doe', nullable: true },
        email: { type: 'string', example: 'joao.silva@email.com' },
        status: { type: 'string', example: 'ACTIVE' },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
        providers: { type: 'array', items: { type: 'object' } },
      },
    },
    headers: {
      'Set-Cookie': {
        description:
          'Cookie HttpOnly contendo o refresh token. Ex.: refreshToken=<token>; HttpOnly; Path=/auth; Max-Age=604800;',
        schema: { type: 'string' },
        example: 'refreshToken=abc123; Path=/auth; HttpOnly; Secure; SameSite=Lax',
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas', type: PlatformErrorResponseDto })
  async signIn(
    @CurrentUser() user: User,
    @CurrentSessionInfo() sessionInfo: SessionMetadata,
    @Res({ passthrough: true }) res: Response,
  ): Promise<UserProfileResponseDto> {
    const { accessToken, refreshToken } = await this.signInUseCase.execute({
      userId: user.id,
      email: user.email.value,
      status: user.status,
      credentialVersion: user.credentialVersion,
      sessionMetadata: sessionInfo,
    });

    this.setRefreshTokenCookie(res, refreshToken);
    this.setAccessTokenCookie(res, accessToken);

    return UserProfileResponseDto.fromEntity(user);
  }

  @Throttle({
    default: {
      ttl: AUTH_CONSTANTS.throttles.signin.ttl,
      limit: AUTH_CONSTANTS.throttles.signin.limit,
      blockDuration: AUTH_CONSTANTS.throttles.signin.blockDuration,
    },
  })
  @Get('google')
  @IsPublic()
  @UseGuards(GoogleAuthGuard)
  @ApiOperation({
    summary: 'Iniciar login com Google',
    description: 'Redireciona o usuário para a tela de consentimento do Google OAuth.',
  })
  @ApiResponse({
    status: 302,
    description: 'Redireciona para Google OAuth',
  })
  async googleAuth() {
    // Guard redireciona automaticamente
  }

  /**
   * 🔄 ROTA 2: Callback do Google
   * GET /auth/google/callback
   *
   * 🧠 FLUXO:
   * 1. Google redireciona aqui com código
   * 2. GoogleAuthGuard troca código por accessToken
   * 3. GoogleStrategy valida e anexa o payload (sucesso com user ou falha com errorCode) em req.user
   * 4. Sucesso: geramos JWT e redirecionamos para frontend; falha: redirecionamos com ?error=<código> sem cookies
   */
  @Get('google/callback')
  @IsPublic()
  @UseGuards(GoogleAuthGuard)
  @ApiExcludeEndpoint()
  async googleAuthCallback(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @CurrentSessionInfo() sessionInfo: SessionMetadata,
  ) {
    const googleLoginAuthPayload = req.user as GoogleLoginAuthPayload;

    if (!googleLoginAuthPayload.success) {
      const errorUrl = new URL('/auth/callback', this.appConfiguration.frontendUrl);
      errorUrl.searchParams.set(GOOGLE_OAUTH_REDIRECT_ERROR_QUERY_PARAM, googleLoginAuthPayload.errorCode);

      return res.redirect(errorUrl.toString());
    }

    const { user } = googleLoginAuthPayload;

    const { accessToken, refreshToken } = await this.signInUseCase.execute({
      userId: user.id,
      email: user.email.value,
      status: user.status,
      credentialVersion: user.credentialVersion,
      sessionMetadata: sessionInfo,
    });

    this.setRefreshTokenCookie(res, refreshToken);
    this.setAccessTokenCookie(res, accessToken);

    const callbackUrl = new URL('/auth/callback', this.appConfiguration.frontendUrl).toString();

    return res.redirect(callbackUrl);
  }

  @Get('sessions')
  @AllowPendingEmailVerification()
  @ApiCookieAuth('accessToken')
  @ApiCookieAuth('refreshToken')
  @ApiOperation({
    summary: 'Listar sessões ativas',
    description:
      'Retorna todas as sessões ativas do usuário autenticado. O cookie refreshToken válido é necessário para identificar a sessão atual (isCurrent).',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de sessões ativas',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          jti: { type: 'string', description: 'ID único da sessão' },
          isCurrent: { type: 'boolean', description: 'Indica se é a sessão atual' },
          browser: { type: 'string', description: 'Navegador' },
          os: { type: 'string', description: 'Sistema operacional' },
          device: { type: 'string', description: 'Tipo de dispositivo' },
          ip: { type: 'string', description: 'Endereço IP' },
          location: { type: 'string', description: 'Localização geográfica' },
          loginAt: { type: 'string', description: 'Data e hora do login' },
        },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Access token inválido/expirado ou refresh token ausente/inválido/expirado',
    type: PlatformErrorResponseDto,
  })
  async getSessions(@CurrentUser() user: User, @RefreshToken() refreshToken: unknown) {
    const currentSessionJti = this.refreshTokenValidationService.getSessionJti(refreshToken);

    return this.getActiveSessionsUseCase.execute(user.id, currentSessionJti);
  }

  @Delete('sessions/:jti')
  @AllowPendingEmailVerification()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Revogar sessão',
    description: 'Encerra uma sessão específica, invalidando o refresh token associado.',
  })
  @ApiParam({
    name: 'jti',
    description: 'ID único da sessão (JWT ID)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({ status: 204, description: 'Sessão revogada com sucesso' })
  @ApiResponse({ status: 401, description: 'Token inválido ou expirado', type: PlatformErrorResponseDto })
  @ApiResponse({ status: 404, description: 'Sessão não encontrada', type: PlatformErrorResponseDto })
  async revokeSession(@CurrentUser() user: User, @Param('jti') jti: string) {
    await this.revokeSessionUseCase.execute({ userId: user.id, jti });
  }

  @Throttle({
    default: {
      ttl: 60000,
      limit: 5,
    },
  })
  @Post('refresh')
  @IsPublic()
  @UseGuards(JwtRefreshGuard)
  @ApiOperation({
    summary: 'Renovar tokens',
    description:
      'Usa o refresh token (cookie HttpOnly) para gerar novos access e refresh tokens. Implementa rotação de tokens.',
  })
  @ApiResponse({
    status: 200,
    description: 'Tokens renovados com sucesso',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Tokens refreshed successfully' },
      },
    },
    headers: {
      'Set-Cookie': {
        description: 'Novo refresh token via cookie HttpOnly',
        schema: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Refresh token inválido ou expirado', type: PlatformErrorResponseDto })
  async refresh(
    @CurrentUser() refreshStrategyResponse: RefreshStrategyResponse,
    @CurrentSessionInfo() sessionInfo: SessionMetadata,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string }> {
    const { accessToken, refreshToken } = await this.refreshTokensUseCase.execute({
      userId: refreshStrategyResponse.id,
      oldJti: refreshStrategyResponse.oldRefreshTokenJti,
      oldFamilyId: refreshStrategyResponse.familyId,
      sessionMetadata: sessionInfo,
    });

    this.setRefreshTokenCookie(res, refreshToken);
    this.setAccessTokenCookie(res, accessToken);

    return { message: 'Tokens refreshed successfully' };
  }

  @Post('logout')
  @AllowPendingEmailVerification()
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Encerrar sessão',
    description: 'Realiza logout invalidando o access token e o refresh token. Remove o cookie de sessão.',
  })
  @ApiResponse({
    status: 200,
    description: 'Logout realizado com sucesso',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Logged out successfully' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Token inválido ou expirado', type: PlatformErrorResponseDto })
  async logout(
    @CurrentUser() user: User,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string }> {
    const accessToken = req.cookies.accessToken;
    const refreshToken = req.cookies.refreshToken;

    if (!refreshToken || typeof refreshToken !== 'string') {
      this.clearRefreshTokenCookie(res);
      this.clearAccessTokenCookie(res);
      throw new UnauthorizedException('Refresh token not found');
    }

    if (!accessToken || typeof accessToken !== 'string') {
      this.clearRefreshTokenCookie(res);
      this.clearAccessTokenCookie(res);
      throw new UnauthorizedException('Access token not found');
    }

    await this.logoutUseCase.execute({ userId: user.id, accessToken, refreshToken });

    this.clearRefreshTokenCookie(res);
    this.clearAccessTokenCookie(res);

    return { message: 'Logged out successfully' };
  }

  @Post('email-verification/confirm')
  @Throttle({
    default: {
      ttl: 60000,
      limit: 10,
    },
  })
  @HttpCode(HttpStatus.OK)
  @IsPublic()
  @ApiOperation({
    summary: 'Confirmar e-mail',
    description: 'Confirma o e-mail a partir do token recebido pelo frontend no link de verificação.',
  })
  @ApiBody({ type: ConfirmEmailVerificationDto })
  @ApiResponse({ status: 200, type: EmailVerificationConfirmationResponseDto })
  @ApiResponse({ status: 400, description: 'Token inválido', type: PlatformErrorResponseDto })
  @ApiResponse({ status: 410, description: 'Token expirado', type: PlatformErrorResponseDto })
  async confirmEmailVerification(
    @Body() dto: ConfirmEmailVerificationDto,
  ): Promise<EmailVerificationConfirmationResponseDto> {
    await this.confirmEmailVerificationUseCase.execute({ token: dto.token });

    return EmailVerificationConfirmationResponseDto.verified();
  }

  @Post('email-verification/resend')
  @Throttle({
    default: {
      ttl: 60000,
      limit: 5,
    },
  })
  @AllowPendingEmailVerification()
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Reenviar e-mail de verificação',
    description: 'Cria novo challenge de verificação para o usuário autenticado respeitando cooldown e limite diário.',
  })
  @ApiResponse({ status: 202, type: EmailVerificationResendResponseDto })
  @ApiResponse({ status: 200, description: 'E-mail já verificado', type: EmailVerificationResendResponseDto })
  @ApiResponse({ status: 401, description: 'Token inválido ou expirado', type: PlatformErrorResponseDto })
  @ApiResponse({
    status: 429,
    description: 'Cooldown, limite diário ou outra mutação impedem o reenvio',
    type: PlatformErrorResponseDto,
  })
  @ApiResponse({ status: 503, description: 'Estado operacional indisponível', type: PlatformErrorResponseDto })
  async resendEmailVerification(
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EmailVerificationResendResponseDto> {
    const result = await this.resendEmailVerificationUseCase.execute({ userId: user.id });

    res.status(result.status === EmailVerificationResendStatus.ALREADY_VERIFIED ? HttpStatus.OK : HttpStatus.ACCEPTED);

    return EmailVerificationResendResponseDto.fromStatus(result.status);
  }

  @Get('email-verification/resend/status')
  @AllowPendingEmailVerification()
  @ApiCookieAuth('accessToken')
  @ApiExtraModels(
    EmailVerificationResendStatusAvailableResponseDto,
    EmailVerificationResendStatusBlockedResponseDto,
    EmailVerificationResendStatusAlreadyVerifiedResponseDto,
  )
  @ApiOperation({
    summary: 'Consultar disponibilidade do reenvio de verificação',
    description: 'Retorna o estado operacional do reenvio para sincronização do frontend sem consumir o recurso.',
  })
  @ApiResponse({
    status: 200,
    headers: {
      'Retry-After': {
        description: 'Segundos até nova tentativa; presente somente quando o recurso está bloqueado.',
        schema: { type: 'integer', minimum: 1, example: 91 },
      },
      'Cache-Control': {
        description: 'Impede cache intermediário do estado do usuário.',
        schema: { type: 'string', example: 'no-store' },
      },
    },
    schema: {
      oneOf: [
        { $ref: getSchemaPath(EmailVerificationResendStatusAvailableResponseDto) },
        { $ref: getSchemaPath(EmailVerificationResendStatusBlockedResponseDto) },
        { $ref: getSchemaPath(EmailVerificationResendStatusAlreadyVerifiedResponseDto) },
      ],
    },
  })
  @ApiResponse({ status: 401, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 403, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 503, type: PlatformErrorResponseDto })
  async getEmailVerificationResendStatus(
    @CurrentUser() user: User,
    @Res({ passthrough: true }) response: Response,
  ): Promise<EmailVerificationResendStatusResponseDto> {
    const result = await this.getEmailVerificationResendStatusUseCase.execute({ userId: user.id });

    response.setHeader('Cache-Control', 'no-store');
    if (result.status === EmailVerificationResendStatus.BLOCKED) {
      response.setHeader('Retry-After', String(result.retryAfterSeconds));
    }

    return toEmailVerificationResendStatusResponseDto(result);
  }

  @Post('providers/link/email')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Vincular provider de email ao usuário autenticado',
    description:
      'Permite adicionar senha como método de login para o e-mail principal da conta. O campo email legado é ignorado.',
  })
  @ApiBody({ type: LinkEmailProviderDto })
  @ApiResponse({
    status: 200,
    description: 'Provider de email vinculado com sucesso',
    type: LinkEmailProviderResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Token inválido ou expirado', type: PlatformErrorResponseDto })
  @ApiResponse({
    status: 409,
    description: 'Usuário já possui provider de email ou email já cadastrado',
    type: PlatformErrorResponseDto,
  })
  async linkEmailProvider(
    @CurrentUser() user: User,
    @Body() linkEmailProviderDto: LinkEmailProviderDto,
  ): Promise<LinkEmailProviderResponseDto> {
    await this.linkEmailProviderUseCase.execute({
      userId: user.id,
      password: linkEmailProviderDto.password,
    });

    return new LinkEmailProviderResponseDto();
  }

  /**
   * 🔗 ROTA 1: Iniciar link do Google
   * GET /auth/providers/link/google
   *
   * 🧠 FLUXO:
   * 1. Usuário autenticado (JWT) inicia o fluxo
   * 2. Geramos um state UUID e armazenamos o userId no Redis
   * 3. Redirecionamos para OAuth do Google com o state
   */
  @UseGuards(GoogleLinkInitAuthGuard)
  @Get('providers/link/google')
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Iniciar vínculo de conta Google',
    description: 'Inicia o fluxo OAuth do Google para vincular conta Google ao usuário autenticado.',
  })
  @ApiResponse({
    status: 302,
    description: 'Redireciona para Google OAuth',
  })
  @ApiResponse({ status: 401, description: 'Token inválido ou expirado', type: PlatformErrorResponseDto })
  linkGoogle() {
    // Guards cuidam da autenticação JWT, state e redirect OAuth
  }

  /**
   * 🔗 ROTA 2: Callback do Google para link
   * GET /auth/providers/link/google/callback
   *
   * 🧠 FLUXO:
   * 1. Google redireciona aqui com código e state
   * 2. GoogleLinkAuthGuard troca código por accessToken
   * 3. GoogleLinkStrategy valida state, faz o vínculo e retorna o resultado em req.user
   * 4. Controller apenas redireciona para frontend com status final
   */
  @Get('providers/link/google/callback')
  @IsPublic()
  @UseGuards(GoogleLinkAuthGuard)
  @ApiExcludeEndpoint()
  linkGoogleCallback(@Req() req: Request, @Res() res: Response) {
    const googleLinkAuthPayload = req.user as GoogleLinkAuthPayload;
    const frontendUrl = this.appConfiguration.frontendUrl;

    if (!googleLinkAuthPayload.success) {
      return res.redirect(
        `${frontendUrl}/auth/link?${GOOGLE_OAUTH_REDIRECT_ERROR_QUERY_PARAM}=${googleLinkAuthPayload.errorCode}`,
      );
    }

    return res.redirect(`${frontendUrl}/auth/link?success=google`);
  }

  @UseGuards(PasswordChangeCostGuard)
  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Alterar a senha do usuário autenticado',
    description:
      'Confirma a senha atual, aplica limites de segurança, revoga todas as sessões e limpa os cookies de autenticação.',
  })
  @ApiBody({ type: ChangeUserPasswordDto })
  @ApiResponse({ status: 200, type: ChangeUserPasswordResponseDto })
  @ApiResponse({ status: 400, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 403, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 409, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 429, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 503, type: PlatformErrorResponseDto })
  async changePassword(
    @CurrentUser() user: User,
    @Body() body: ChangeUserPasswordDto,
    @CurrentSessionInfo() sessionInfo: SessionMetadata,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ChangeUserPasswordResponseDto> {
    const sessionId = request.authToken?.jti;

    if (!sessionId) {
      throw new UnauthorizedException('Authenticated token context is unavailable');
    }

    const userAgentHeader = request.headers['user-agent'];
    const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : null;

    await this.changeUserPasswordUseCase.execute({
      userId: user.id,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      sessionId,
      ipAddress: resolveTrustedClientIp(request),
      userAgent,
      metadata: {
        location: sessionInfo.location,
        browser: sessionInfo.browser,
        operatingSystem: sessionInfo.os,
        device: sessionInfo.device,
      },
    });

    this.clearAccessTokenCookie(response);
    this.clearRefreshTokenCookie(response);

    return new ChangeUserPasswordResponseDto();
  }

  @Get('password/change/status')
  @ApiCookieAuth('accessToken')
  @ApiOperation({
    summary: 'Consultar disponibilidade da alteração de senha',
    description:
      'Informa se o usuário autenticado pode iniciar uma alteração de senha agora, sem revelar o motivo de uma restrição temporária.',
  })
  @ApiResponse({
    status: 200,
    type: PasswordChangeStatusResponseDto,
    headers: {
      'Retry-After': {
        description: 'Segundos restantes até uma nova tentativa, presente somente quando status é false.',
        schema: { type: 'integer', minimum: 1, example: 600 },
      },
    },
  })
  @ApiResponse({ status: 401, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 403, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 429, type: PlatformErrorResponseDto })
  @ApiResponse({ status: 503, type: PlatformErrorResponseDto })
  async getPasswordChangeStatus(
    @CurrentUser() user: User,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PasswordChangeStatusResponseDto> {
    const result = await this.getPasswordChangeStatusUseCase.execute({ userId: user.id });

    if (!result.status) {
      response.setHeader('Retry-After', String(result.retryAfterSeconds));
    }

    return PasswordChangeStatusResponseDto.fromStatus(result.status);
  }

  private setRefreshTokenCookie(res: Response, refreshToken: string) {
    res.cookie(AUTH_CONSTANTS.cookies.refreshTokenKey, refreshToken, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.refreshTokenPath,
      maxAge: ms(this.jwtConfiguration.refreshExpiresIn as StringValue),
    });
  }

  private clearRefreshTokenCookie(res: Response) {
    res.clearCookie(AUTH_CONSTANTS.cookies.refreshTokenKey, {
      path: AUTH_CONSTANTS.cookies.refreshTokenPath,
    });
  }

  private setAccessTokenCookie(res: Response, accessToken: string) {
    res.cookie(AUTH_CONSTANTS.cookies.accessTokenKey, accessToken, {
      httpOnly: true,
      secure: AUTH_CONSTANTS.cookies.secure,
      sameSite: AUTH_CONSTANTS.cookies.sameSite,
      path: AUTH_CONSTANTS.cookies.accessTokenPath,
      maxAge: ms(this.jwtConfiguration.accessExpiresIn as StringValue),
    });
  }

  private clearAccessTokenCookie(res: Response) {
    res.clearCookie(AUTH_CONSTANTS.cookies.accessTokenKey, { path: AUTH_CONSTANTS.cookies.accessTokenPath });
  }
}
