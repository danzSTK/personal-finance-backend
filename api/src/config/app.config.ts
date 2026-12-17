import { AppStatus } from '@/common/models/enums';
import { registerAs } from '@nestjs/config';

const resolveSwaggerEnabled = (env: NodeJS.ProcessEnv): boolean => {
  const rawValue = env.SWAGGER_ENABLED;

  if (rawValue !== undefined && rawValue !== '') {
    return rawValue.toLowerCase() === 'true';
  }

  return ((env.NODE_ENV ?? AppStatus.DEVELOPMENT) as AppStatus) === AppStatus.DEVELOPMENT;
};

export default registerAs('app', () => ({
  url: process.env.APP_URL!,
  nodeEnv: process.env.NODE_ENV!,
  frontendUrl: process.env.FRONTEND_URL!,
  csrfAllowedOrigins: process.env.CSRF_ALLOWED_ORIGINS,
  swaggerEnabled: resolveSwaggerEnabled(process.env),
}));
