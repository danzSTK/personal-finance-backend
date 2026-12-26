import { describe, expect, it } from 'vitest'
import { categoryFormSchema } from './category.schema'

const baseValues = {
  parentId: null,
  displayName: 'Mercado',
  description: null,
  color: null,
  icon: null,
  includeInReports: true,
}

describe('categoryFormSchema sortOrder', () => {
  it('aceita o limite máximo suportado pelo backend', () => {
    const result = categoryFormSchema.safeParse({
      ...baseValues,
      sortOrder: 2147483647,
    })

    expect(result.success).toBe(true)
  })

  it('rejeita valores acima do limite com mensagem em português', () => {
    const result = categoryFormSchema.safeParse({
      ...baseValues,
      sortOrder: 2147483648,
    })

    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'Use um número de até 2.147.483.647.'
    )
  })

  it.each([
    [1e21, 'Use um número de até 2.147.483.647.'],
    [-1e21, 'Use zero ou um número maior.'],
    [1.5, 'Use um número inteiro.'],
  ])('explica o motivo certo ao recusar %s', (sortOrder, message) => {
    const result = categoryFormSchema.safeParse({ ...baseValues, sortOrder })

    expect(result.error?.issues[0]?.message).toBe(message)
  })
})
