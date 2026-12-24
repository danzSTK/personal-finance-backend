import { z } from 'zod'

const emptyStringToNull = <T>(value: T) => (value === '' ? null : value)

const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'Use pelo menos 2 caracteres.')
  .max(120, 'Use no máximo 120 caracteres.')

export const categoryFormSchema = z.object({
  parentId: z.preprocess(
    emptyStringToNull<string | null>,
    z.guid('Categoria principal inválida.').nullable()
  ),
  displayName: displayNameSchema,
  description: z.preprocess(
    emptyStringToNull<string | null | undefined>,
    z.string().max(255, 'Use no máximo 255 caracteres.').nullable().optional()
  ),
  color: z.preprocess(
    emptyStringToNull<string | null>,
    z.string().max(20, 'A cor deve ter no máximo 20 caracteres.').nullable()
  ),
  icon: z.preprocess(
    emptyStringToNull<string | null>,
    z.string().max(100, 'O ícone deve ter no máximo 100 caracteres.').nullable()
  ),
  includeInReports: z.boolean(),
  // `max` antes de `int`: no zod 4, `int` também recusa valores acima do inteiro
  // seguro e esconderia a mensagem do limite.
  sortOrder: z.coerce
    .number<number>('Informe um número válido.')
    .max(2147483647, 'Use um número de até 2.147.483.647.')
    .int('Use um número inteiro.')
    .min(0, 'Use zero ou um número maior.'),
})

export type CategoryFormValues = z.infer<typeof categoryFormSchema>
