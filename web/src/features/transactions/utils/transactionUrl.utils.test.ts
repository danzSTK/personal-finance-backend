import { describe, expect, it } from 'vitest'
import {
  buildTransactionSearchParams,
  clearTransactionCreateParam,
  clearTransactionOpenParam,
  parseTransactionCreateIntent,
  parseTransactionOpenId,
  parseTransactionUrlState,
  parseYearMonthFromDateOnly,
} from './transactionUrl.utils'

describe('transactionUrl.utils (create intents & cleanup)', () => {
  it('reconhece create=FISCAL_NOTE e os demais intents suportados', () => {
    expect(
      parseTransactionCreateIntent(
        new URLSearchParams('view=EXPENSE&create=FISCAL_NOTE')
      )
    ).toBe('FISCAL_NOTE')
    expect(
      parseTransactionCreateIntent(new URLSearchParams('create=EXPENSE'))
    ).toBe('EXPENSE')
    expect(
      parseTransactionCreateIntent(new URLSearchParams('create=INCOME'))
    ).toBe('INCOME')
    expect(
      parseTransactionCreateIntent(new URLSearchParams('create=TRANSFER'))
    ).toBe('TRANSFER')
    expect(
      parseTransactionCreateIntent(new URLSearchParams('create=ADJUSTMENT'))
    ).toBe('ADJUSTMENT')
    expect(
      parseTransactionCreateIntent(new URLSearchParams('create=INVALID'))
    ).toBeNull()
    expect(parseTransactionCreateIntent(new URLSearchParams(''))).toBeNull()
  })

  it('remove apenas o parâmetro create da URL preservando filtros existentes', () => {
    const original = new URLSearchParams(
      'view=EXPENSE&period=2026-11&accountId=acc-1&create=FISCAL_NOTE'
    )

    const cleaned = clearTransactionCreateParam(original)

    expect(cleaned.get('create')).toBeNull()
    expect(cleaned.get('view')).toBe('EXPENSE')
    expect(cleaned.get('period')).toBe('2026-11')
    expect(cleaned.get('accountId')).toBe('acc-1')
    expect(original.get('create')).toBe('FISCAL_NOTE')
  })

  it('extrai openTransaction com trim e validação segura', () => {
    expect(
      parseTransactionOpenId(
        new URLSearchParams(
          'openTransaction=123e4567-e89b-12d3-a456-426614174000'
        )
      )
    ).toBe('123e4567-e89b-12d3-a456-426614174000')
    expect(
      parseTransactionOpenId(new URLSearchParams('openTransaction=  tx_123  '))
    ).toBe('tx_123')
    expect(
      parseTransactionOpenId(new URLSearchParams('openTransaction=   '))
    ).toBeNull()
    expect(
      parseTransactionOpenId(new URLSearchParams('openTransaction=../evil'))
    ).toBeNull()
    expect(parseTransactionOpenId(new URLSearchParams(''))).toBeNull()
  })

  it('remove apenas o parâmetro openTransaction preservando os demais filtros', () => {
    const original = new URLSearchParams(
      'period=2026-10&view=EXPENSE&openTransaction=tx-1'
    )

    const cleaned = clearTransactionOpenParam(original)

    expect(cleaned.get('openTransaction')).toBeNull()
    expect(cleaned.get('period')).toBe('2026-10')
    expect(cleaned.get('view')).toBe('EXPENSE')
    expect(original.get('openTransaction')).toBe('tx-1')
  })

  it('extrai YearMonth válido a partir de DateOnly YYYY-MM-DD', () => {
    expect(parseYearMonthFromDateOnly('2026-10-25')).toEqual({
      year: 2026,
      month: 10,
    })
    expect(parseYearMonthFromDateOnly('2026-02-30')).toBeNull()
    expect(parseYearMonthFromDateOnly(null)).toBeNull()
  })
})

describe('transactionUrl.utils (includeSubcategories)', () => {
  it('interpreta includeSubcategories=false apenas quando categoryId está presente fora de visões técnicas', () => {
    const parsedFalse = parseTransactionUrlState(
      new URLSearchParams(
        'view=EXPENSE&categoryId=cat-food&includeSubcategories=false'
      )
    )
    expect(parsedFalse.filters.categoryId).toBe('cat-food')
    expect(parsedFalse.filters.includeSubcategories).toBe(false)

    const parsedDefault = parseTransactionUrlState(
      new URLSearchParams('view=EXPENSE&categoryId=cat-food')
    )
    expect(parsedDefault.filters.includeSubcategories).toBe(true)

    const parsedExplicitTrue = parseTransactionUrlState(
      new URLSearchParams(
        'view=EXPENSE&categoryId=cat-food&includeSubcategories=true'
      )
    )
    expect(parsedExplicitTrue.filters.includeSubcategories).toBe(true)

    const parsedWithoutCategory = parseTransactionUrlState(
      new URLSearchParams('view=EXPENSE&includeSubcategories=false')
    )
    expect(parsedWithoutCategory.filters.categoryId).toBeNull()
    expect(parsedWithoutCategory.filters.includeSubcategories).toBe(true)

    const parsedTransfer = parseTransactionUrlState(
      new URLSearchParams(
        'view=TRANSFER&categoryId=cat-food&includeSubcategories=false'
      )
    )
    expect(parsedTransfer.filters.categoryId).toBeNull()
    expect(parsedTransfer.filters.includeSubcategories).toBe(true)

    const parsedAdjustment = parseTransactionUrlState(
      new URLSearchParams(
        'view=ADJUSTMENT&categoryId=cat-food&includeSubcategories=false'
      )
    )
    expect(parsedAdjustment.filters.categoryId).toBeNull()
    expect(parsedAdjustment.filters.includeSubcategories).toBe(true)
  })

  it('grava includeSubcategories=false somente quando categoryId está ativo e omite quando true', () => {
    const baseState = parseTransactionUrlState(
      new URLSearchParams('period=2026-11&view=EXPENSE')
    )

    const withFalse = buildTransactionSearchParams(baseState, {
      categoryId: 'cat-food',
      includeSubcategories: false,
    })
    expect(withFalse.get('categoryId')).toBe('cat-food')
    expect(withFalse.get('includeSubcategories')).toBe('false')

    const withTrue = buildTransactionSearchParams(baseState, {
      categoryId: 'cat-food',
      includeSubcategories: true,
    })
    expect(withTrue.get('categoryId')).toBe('cat-food')
    expect(withTrue.get('includeSubcategories')).toBeNull()

    const withoutCategory = buildTransactionSearchParams(baseState, {
      categoryId: null,
      includeSubcategories: false,
    })
    expect(withoutCategory.get('categoryId')).toBeNull()
    expect(withoutCategory.get('includeSubcategories')).toBeNull()
  })

  it('preserva includeSubcategories=false em paginação e limpa ao remover categoria ou trocar para TRANSFER/ADJUSTMENT', () => {
    const activeState = parseTransactionUrlState(
      new URLSearchParams(
        'period=2026-11&view=EXPENSE&categoryId=cat-food&includeSubcategories=false'
      )
    )

    const paginated = buildTransactionSearchParams(activeState, { page: 2 })
    expect(paginated.get('categoryId')).toBe('cat-food')
    expect(paginated.get('includeSubcategories')).toBe('false')
    expect(paginated.get('page')).toBe('2')

    const clearedCategory = buildTransactionSearchParams(activeState, {
      categoryId: null,
    })
    expect(clearedCategory.get('categoryId')).toBeNull()
    expect(clearedCategory.get('includeSubcategories')).toBeNull()

    const switchedToTransfer = buildTransactionSearchParams(activeState, {
      view: 'TRANSFER',
    })
    expect(switchedToTransfer.get('view')).toBe('TRANSFER')
    expect(switchedToTransfer.get('categoryId')).toBeNull()
    expect(switchedToTransfer.get('includeSubcategories')).toBeNull()

    const switchedToAdjustment = buildTransactionSearchParams(activeState, {
      view: 'ADJUSTMENT',
    })
    expect(switchedToAdjustment.get('view')).toBe('ADJUSTMENT')
    expect(switchedToAdjustment.get('categoryId')).toBeNull()
    expect(switchedToAdjustment.get('includeSubcategories')).toBeNull()
  })
})

describe('transactionUrl.utils (limite de página do backend)', () => {
  it('aceita page=10000 e cai no padrão para page=10001', () => {
    expect(
      parseTransactionUrlState(new URLSearchParams('page=10000')).page
    ).toBe(10000)
    expect(
      parseTransactionUrlState(new URLSearchParams('page=10001')).page
    ).toBe(1)
  })

  it('ignora patch de página acima do limite mantendo a página atual', () => {
    const state = parseTransactionUrlState(new URLSearchParams('page=3'))

    expect(
      buildTransactionSearchParams(state, { page: 10000 }).get('page')
    ).toBe('10000')
    expect(
      buildTransactionSearchParams(state, { page: 10001 }).get('page')
    ).toBe('3')
  })
})

describe('transactionUrl.utils (busca q)', () => {
  it('apara o texto e limita q a 120 caracteres sem deixar espaço no fim', () => {
    const longValue = `${'a'.repeat(119)} ${'b'.repeat(50)}`

    expect(
      parseTransactionUrlState(new URLSearchParams({ q: `  ${longValue}  ` }))
        .search
    ).toBe('a'.repeat(119))
    expect(
      parseTransactionUrlState(new URLSearchParams({ q: '   ' })).search
    ).toBe('')
  })

  it('grava q já limitado e remove o parâmetro quando a busca fica em branco', () => {
    const state = parseTransactionUrlState(new URLSearchParams('q=mercado'))

    expect(
      buildTransactionSearchParams(state, { search: 'x'.repeat(130) }).get('q')
    ).toBe('x'.repeat(120))
    expect(
      buildTransactionSearchParams(state, { search: '  ' }).has('q')
    ).toBe(false)
  })
})
