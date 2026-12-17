import { type ProcessRole } from '@/common/models/constants/process-role.constants';
import { ObservabilityLogEvents } from '@/shared/observability/constants/observability.constants';
import { Logger } from '@nestjs/common';

const BOOTSTRAP_LOG_CONTEXT = 'Bootstrap';
const BOOTSTRAP_FAILURE_EXIT_CODE = 1;

/**
 * Falha de boot (RB-05): registra `BOOTSTRAP_FAILED` com apenas nome e mensagem do erro
 * (sem stack, configuração ou segredos) e encerra o processo com código 1.
 */
export const failBootstrap = (error: unknown, processRole: ProcessRole): never => {
  // Descarrega logs em buffer (`bufferLogs`) para que o registro saia mesmo sem logger anexado.
  Logger.flush();
  Logger.error(
    {
      event: ObservabilityLogEvents.BOOTSTRAP_FAILED,
      processRole,
      error: {
        type: error instanceof Error && error.name ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : String(error),
      },
    },
    BOOTSTRAP_LOG_CONTEXT,
  );

  return process.exit(BOOTSTRAP_FAILURE_EXIT_CODE);
};
