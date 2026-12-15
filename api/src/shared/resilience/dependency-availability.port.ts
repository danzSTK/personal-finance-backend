import type { MonitoredDependency } from '@/shared/observability/constants/observability.constants';

export const DEPENDENCY_AVAILABILITY = Symbol('DEPENDENCY_AVAILABILITY');

/**
 * Porta de leitura do estado das dependências externas, publicada pelo worker.
 * Consumidores (pollers) pulam o ciclo enquanto a dependência estiver indisponível.
 */
export interface IDependencyAvailability {
  isAvailable(dependency: MonitoredDependency): boolean;
}
