import { z } from 'zod'

const limitCentsSchema = z
  .number('Informe um limite maior que R$ 0,00.')
  .int('Informe um limite maior que R$ 0,00.')
  .positive('Informe um limite maior que R$ 0,00.')
  .max(Number.MAX_SAFE_INTEGER, 'O valor informado excede o limite suportado.')

export const budgetFormSchema = z.object({
  categoryId: z.guid('Selecione uma categoria de despesa.'),
  limitCents: limitCentsSchema,
})

export const budgetEditSchema = z.object({
  limitCents: limitCentsSchema,
})

export type BudgetFormValues = z.infer<typeof budgetFormSchema>
export type BudgetEditValues = z.infer<typeof budgetEditSchema>
