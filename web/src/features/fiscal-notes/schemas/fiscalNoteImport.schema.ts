import { z } from 'zod'
import {
  MAX_MONETARY_AMOUNT_CENTS,
  MAX_MONETARY_AMOUNT_ERROR_MESSAGE,
} from '@/shared/config/monetary'
import { isValidDateOnly } from '@/shared/utils/dateOnly'
import { FISCAL_NOTE_DESCRIPTION_MAX_LENGTH } from '../constants/fiscal-notes.constants'

export const fiscalNoteImportSchema = z.object({
  accountId: z.guid('Escolha uma conta válida.'),
  categoryId: z.guid('Escolha uma categoria válida.'),
  amountCents: z
    .number({
      error: (issue) =>
        issue.input === undefined
          ? 'Informe o valor.'
          : 'Informe um valor válido.',
    })
    .int('Informe um valor válido em centavos.')
    .positive('Informe um valor maior que zero.')
    .max(MAX_MONETARY_AMOUNT_CENTS, MAX_MONETARY_AMOUNT_ERROR_MESSAGE),
  date: z.string().refine(isValidDateOnly, 'Informe uma data válida.'),
  description: z
    .string()
    .trim()
    .min(1, 'Informe a descrição da despesa.')
    .max(
      FISCAL_NOTE_DESCRIPTION_MAX_LENGTH,
      `Use até ${FISCAL_NOTE_DESCRIPTION_MAX_LENGTH} caracteres.`
    ),
  status: z.enum(['EFFECTIVE', 'PENDING']),
})

export type FiscalNoteImportFormValues = z.infer<typeof fiscalNoteImportSchema>
