import { z } from 'zod'

const limitCentsSchema = z
  .number({
    invalid_type_error: 'Informe um limite maior que R$ 0,00.',
    required_error: 'Informe um limite maior que R$ 0,00.',
  })
  .int('Informe um limite maior que R$ 0,00.')
  .positive('Informe um limite maior que R$ 0,00.')
  .max(Number.MAX_SAFE_INTEGER, 'O valor informado excede o limite suportado.')

export const budgetFormSchema = z.object({
  categoryId: z.string().uuid('Selecione uma categoria de despesa.'),
  limitCents: limitCentsSchema,
})

export const budgetEditSchema = z.object({
  limitCents: limitCentsSchema,
})

export type BudgetFormValues = z.infer<typeof budgetFormSchema>
export type BudgetEditValues = z.infer<typeof budgetEditSchema>
