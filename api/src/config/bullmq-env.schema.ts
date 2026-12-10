import Joi from 'joi';

/**
 * Chaves de validação do Redis do BullMQ compartilhadas por API e worker.
 * Extraídas do schema principal para poderem ser exercitadas isoladamente.
 *
 * Em produção a senha é obrigatória e não pode ser vazia, para que o processo
 * falhe na inicialização em vez de conectar a um Redis de filas sem autenticação.
 */
export const bullmqRedisPasswordSchema = Joi.when('NODE_ENV', {
  is: 'production',
  then: Joi.string().required(),
  otherwise: Joi.string().allow('').optional(),
});
