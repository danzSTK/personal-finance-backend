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
})
