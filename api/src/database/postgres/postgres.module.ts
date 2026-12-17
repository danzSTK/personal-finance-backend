import appConfig from '@/config/app.config';
import { ConfigModule } from '@/config/config.module';
import databaseConfig from '@/config/database.config';
import { ENTITIES } from '@/config/entities';
import { AppStatus } from '@/common/models/enums';
import { Module } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { resolvePostgresSsl } from './postgres-ssl';

export const createPostgresOptions = (
  dbConfig: ConfigType<typeof databaseConfig>,
  app: ConfigType<typeof appConfig>,
): TypeOrmModuleOptions => {
  const isProduction = (app.nodeEnv as AppStatus) === AppStatus.PRODUCTION;

  return {
    type: 'postgres',
    host: dbConfig.host,
    port: dbConfig.port,
    username: dbConfig.username,
    password: dbConfig.password,
    database: dbConfig.dbName,
    entities: ENTITIES,
    synchronize: false,
    logging: isProduction ? ['error'] : true,
    ssl: resolvePostgresSsl({ isProduction, enabled: dbConfig.ssl }),
    retryAttempts: dbConfig.connectRetry.attempts,
    retryDelay: dbConfig.connectRetry.delayMs,
    // Repassado ao `pg`: o pool nunca espera indefinidamente por conexão ou resposta.
    extra: {
      max: dbConfig.pool.max,
      connectionTimeoutMillis: dbConfig.pool.connectionTimeoutMs,
      idleTimeoutMillis: dbConfig.pool.idleTimeoutMs,
      statement_timeout: dbConfig.pool.statementTimeoutMs,
      query_timeout: dbConfig.pool.queryTimeoutMs,
      keepAlive: true,
      application_name: dbConfig.applicationName,
    },
  };
};

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: createPostgresOptions,
      inject: [databaseConfig.KEY, appConfig.KEY],
    }),
  ],
  exports: [TypeOrmModule],
})
export class PostgresModule {}
