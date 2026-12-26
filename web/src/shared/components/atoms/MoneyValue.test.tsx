import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { useMoneyFormatter } from '@/shared/hooks/useMoneyPrivacy'
import {
  DEFAULT_MONEY_PRIVACY_STATE,
  useMoneyPrivacyStore,
} from '@/shared/stores/moneyPrivacy.store'
import { formatCurrencyFromCents } from '@/shared/utils/formatters'
import {
  MASKED_MONEY_ACCESSIBLE_TEXT,
  MASKED_MONEY_ARIA_LABEL,
  MASKED_MONEY_VALUE,
} from '@/shared/utils/moneyPrivacy.utils'

function FormatterHarness({
  cents,
  unitPrice,
}: {
  cents: number
  unitPrice: number
}) {
  const { isMasked, formatCents, formatCustom, formatAccessibleCents } =
    useMoneyFormatter()

  return (
    <div>
      <span data-testid="balance-masked">{String(isMasked('balance'))}</span>
      <span data-testid="detail-masked">{String(isMasked('detail'))}</span>
      <span data-testid="formatted-cents">
        {formatCents(cents, { scope: 'balance', sign: 'auto' })}
      </span>
      <span data-testid="formatted-custom">
        {formatCustom(
          unitPrice,
          (value) => `R$ ${value.toFixed(3).replace('.', ',')}`,
          { scope: 'detail' }
        )}
      </span>
      <span data-testid="accessible-cents">
        {formatAccessibleCents(cents, 'detail')}
      </span>
    </div>
  )
}

describe('MoneyValue', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useMoneyPrivacyStore.setState({ ...DEFAULT_MONEY_PRIVACY_STATE })
  })

  it('renders formatted currency and numeric class when privacy is disabled', () => {
    const { container } = render(<MoneyValue cents={24590} />)
    const element = container.querySelector('span')

    expect(element).not.toBeNull()
    expect(element?.textContent).toBe(formatCurrencyFromCents(24590))
    expect(element).toHaveClass('numeric')
    expect(element).toHaveAttribute('data-money-masked', 'false')
    expect(element).not.toHaveAttribute('aria-label')
  })

  it('masks digits completely in DOM and sets accessible label when hidden with level all', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    const { container } = render(
      <MoneyValue cents={987654} scope="detail" className="text-lg" />
    )

    const element = screen.getByLabelText(MASKED_MONEY_ARIA_LABEL)
    expect(element).toHaveTextContent(MASKED_MONEY_VALUE)
    expect(element).toHaveAttribute('data-money-masked', 'true')
    expect(element).toHaveClass('numeric', 'text-lg')
    expect(container.innerHTML).not.toMatch(/\d/)
  })

  it('respects balance vs detail scope when privacyLevel is balances', () => {
    useMoneyPrivacyStore.setState({
      isHidden: true,
      privacyLevel: 'balances',
    })

    render(
      <div>
        <div data-testid="balance">
          <MoneyValue cents={500000} scope="balance" />
        </div>
        <div data-testid="detail">
          <MoneyValue cents={12345} scope="detail" />
        </div>
      </div>
    )

    const balanceNode = screen.getByTestId('balance').firstElementChild
    const detailNode = screen.getByTestId('detail').firstElementChild

    expect(balanceNode).toHaveAttribute('data-money-masked', 'true')
    expect(balanceNode).toHaveTextContent(MASKED_MONEY_VALUE)
    expect(detailNode).toHaveAttribute('data-money-masked', 'false')
    expect(detailNode?.textContent).toBe(formatCurrencyFromCents(12345))
  })

  it('preserves explicit signs and negative indicator while masking digits', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    render(
      <div>
        <div data-testid="plus">
          <MoneyValue cents={10000} sign="plus" />
        </div>
        <div data-testid="minus">
          <MoneyValue cents={10000} sign="minus" minusChar="−" />
        </div>
        <div data-testid="auto-neg">
          <MoneyValue cents={-2500} sign="auto" signSpacing="none" />
        </div>
        <div data-testid="none-neg">
          <MoneyValue cents={-2500} />
        </div>
      </div>
    )

    expect(screen.getByTestId('plus')).toHaveTextContent(`+ ${MASKED_MONEY_VALUE}`)
    expect(screen.getByTestId('minus')).toHaveTextContent(
      `− ${MASKED_MONEY_VALUE}`
    )
    expect(screen.getByTestId('auto-neg')).toHaveTextContent(
      `-${MASKED_MONEY_VALUE}`
    )
    expect(screen.getByTestId('none-neg')).toHaveTextContent(
      `-${MASKED_MONEY_VALUE}`
    )
  })

  it('supports formattedValue for custom-precision monetary strings', () => {
    const { rerender } = render(
      <MoneyValue formattedValue="R$ 12,345" scope="detail" />
    )

    expect(screen.getByText('R$ 12,345')).toHaveAttribute(
      'data-money-masked',
      'false'
    )

    act(() => {
      useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })
    })
    rerender(<MoneyValue formattedValue="R$ 12,345" scope="detail" />)

    const masked = screen.getByLabelText(MASKED_MONEY_ARIA_LABEL)
    expect(masked).toHaveTextContent(MASKED_MONEY_VALUE)
    expect(masked).toHaveAttribute('data-money-masked', 'true')
  })

  it('provides reactive formatting helpers via useMoneyFormatter', () => {
    useMoneyPrivacyStore.setState({
      isHidden: true,
      privacyLevel: 'balances',
    })

    render(<FormatterHarness cents={4500} unitPrice={9.876} />)

    expect(screen.getByTestId('balance-masked')).toHaveTextContent('true')
    expect(screen.getByTestId('detail-masked')).toHaveTextContent('false')
    expect(screen.getByTestId('formatted-cents')).toHaveTextContent(
      `+ ${MASKED_MONEY_VALUE}`
    )
    expect(screen.getByTestId('formatted-custom')).toHaveTextContent('R$ 9,876')
    expect(screen.getByTestId('accessible-cents').textContent).toBe(
      formatCurrencyFromCents(4500)
    )

    act(() => {
      useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })
    })
    expect(screen.getByTestId('accessible-cents')).toHaveTextContent(
      MASKED_MONEY_ACCESSIBLE_TEXT
    )
    expect(screen.getByTestId('formatted-custom')).toHaveTextContent(
      MASKED_MONEY_VALUE
    )
  })
})
