import { createValidationException } from '@/common/validation';
import { LoginEmailDto } from '@/modules/auth/presentation/dto/login-email.dto';
import { ExecutionContext, Injectable, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';

/**
 * Guards executam antes dos pipes, então o corpo do sign-in é validado aqui, com as mesmas
 * opções do `ValidationPipe` global (whitelist, forbidNonWhitelisted, transform e
 * `createValidationException`). Não habilita `enableImplicitConversion`: tipos inválidos
 * (número, array, objeto) devem ser rejeitados, nunca coagidos para string.
 */
@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {
  private readonly bodyValidationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: createValidationException,
  });

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    request.body = (await this.bodyValidationPipe.transform(request.body, {
      type: 'body',
      metatype: LoginEmailDto,
    })) as LoginEmailDto;

    return (await super.canActivate(context)) as boolean;
  }
}
