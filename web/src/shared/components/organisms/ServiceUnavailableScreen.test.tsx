import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ServiceUnavailableScreen } from '@/shared/components/organisms/ServiceUnavailableScreen'

describe('ServiceUnavailableScreen', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders Portuguese copy without technical details and allows immediate retry when retryAfterSeconds is omitted or null', () => {
    const onRetry = vi.fn()
    const { rerender } = render(<ServiceUnavailableScreen onRetry={onRetry} />)

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Serviço temporariamente indisponível')
    expect(alert).toHaveTextContent(
      'Não foi possível carregar o Danfy agora. Aguarde alguns instantes e tente novamente.'
    )

    const bodyText = document.body.textContent ?? ''
    expect(bodyText).not.toMatch(
      /503|DATABASE_UNAVAILABLE|PostgreSQL|banco|servidor|\bAPI\b/i
    )

    const retryButton = screen.getByRole('button', {
      name: 'Tentar novamente',
    })
    expect(retryButton).toBeEnabled()

    fireEvent.click(retryButton)
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender(
      <ServiceUnavailableScreen onRetry={onRetry} retryAfterSeconds={null} />
    )
    expect(
      screen.getByRole('button', { name: 'Tentar novamente' })
    ).toBeEnabled()
  })

  it('counts down Retry-After seconds before enabling the retry button', () => {
    vi.useFakeTimers()
    const onRetry = vi.fn()

    render(<ServiceUnavailableScreen onRetry={onRetry} retryAfterSeconds={5} />)

    const countdownButton = screen.getByRole('button', { name: 'Aguarde 5s' })
    expect(countdownButton).toBeDisabled()
    expect(
      screen.getByText('Você poderá tentar novamente em instantes.')
    ).toHaveAttribute('aria-live', 'polite')

    fireEvent.click(countdownButton)
    expect(onRetry).not.toHaveBeenCalled()

    for (const expectedSeconds of [4, 3, 2, 1]) {
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      const button = screen.getByRole('button', {
        name: `Aguarde ${expectedSeconds}s`,
      })
      expect(button).toBeDisabled()
    }

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    const retryButton = screen.getByRole('button', {
      name: 'Tentar novamente',
    })
    expect(retryButton).toBeEnabled()
    expect(
      screen.queryByText('Você poderá tentar novamente em instantes.')
    ).not.toBeInTheDocument()

    fireEvent.click(retryButton)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('restarts the countdown when attemptKey increments with the same retryAfterSeconds', () => {
    vi.useFakeTimers()
    const onRetry = vi.fn()

    const { rerender } = render(
      <ServiceUnavailableScreen
        onRetry={onRetry}
        retryAfterSeconds={5}
        attemptKey={1}
      />
    )

    for (let i = 0; i < 5; i += 1) {
      act(() => {
        vi.advanceTimersByTime(1000)
      })
    }

    expect(
      screen.getByRole('button', { name: 'Tentar novamente' })
    ).toBeEnabled()

    rerender(
      <ServiceUnavailableScreen
        onRetry={onRetry}
        retryAfterSeconds={5}
        attemptKey={2}
      />
    )

    expect(screen.getByRole('button', { name: 'Aguarde 5s' })).toBeDisabled()
    expect(
      screen.getByText('Você poderá tentar novamente em instantes.')
    ).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.getByRole('button', { name: 'Aguarde 4s' })).toBeDisabled()
  })

  it('shows retrying state and keeps the button disabled when isRetrying is true', () => {
    const onRetry = vi.fn()

    render(
      <ServiceUnavailableScreen
        onRetry={onRetry}
        isRetrying
        retryAfterSeconds={5}
      />
    )

    const retryingButton = screen.getByRole('button', {
      name: 'Tentando novamente...',
    })
    expect(retryingButton).toBeDisabled()
    expect(
      screen.queryByText('Você poderá tentar novamente em instantes.')
    ).not.toBeInTheDocument()

    fireEvent.click(retryingButton)
    expect(onRetry).not.toHaveBeenCalled()
  })

  it('normalizes non-positive, non-finite, and fractional retryAfterSeconds values', () => {
    vi.useFakeTimers()
    const onRetry = vi.fn()

    const { rerender } = render(
      <ServiceUnavailableScreen onRetry={onRetry} retryAfterSeconds={0} />
    )
    expect(
      screen.getByRole('button', { name: 'Tentar novamente' })
    ).toBeEnabled()

    rerender(
      <ServiceUnavailableScreen onRetry={onRetry} retryAfterSeconds={-3} />
    )
    expect(
      screen.getByRole('button', { name: 'Tentar novamente' })
    ).toBeEnabled()

    rerender(
      <ServiceUnavailableScreen
        onRetry={onRetry}
        retryAfterSeconds={Number.NaN}
      />
    )
    expect(
      screen.getByRole('button', { name: 'Tentar novamente' })
    ).toBeEnabled()

    rerender(
      <ServiceUnavailableScreen onRetry={onRetry} retryAfterSeconds={2.2} />
    )
    expect(screen.getByRole('button', { name: 'Aguarde 3s' })).toBeDisabled()
  })

  it('renders a full-canvas layout without a card wrapper or destructive icon badge', () => {
    const { container } = render(<ServiceUnavailableScreen onRetry={vi.fn()} />)

    const main = screen.getByRole('main')
    const section = container.querySelector('section')

    expect(main).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(section).not.toBeNull()
    expect(section?.className).not.toMatch(/\bbg-card\b|\bshadow-xl\b/)
    expect(container.querySelector('[class*="bg-destructive"]')).toBeNull()
  })
})
