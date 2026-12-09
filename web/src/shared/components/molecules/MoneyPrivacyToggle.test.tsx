import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { MoneyPrivacyToggle } from '@/shared/components/molecules/MoneyPrivacyToggle'
import {
  DEFAULT_MONEY_PRIVACY_STATE,
  useMoneyPrivacyStore,
} from '@/shared/stores/moneyPrivacy.store'
import { MONEY_PRIVACY_STORAGE_KEY } from '@/shared/utils/moneyPrivacy.utils'

describe('MoneyPrivacyToggle', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useMoneyPrivacyStore.setState({ ...DEFAULT_MONEY_PRIVACY_STATE })
  })

  it('toggles privacy state and accessibility attributes in icon variant', async () => {
    const user = userEvent.setup()
    render(<MoneyPrivacyToggle variant="icon" />)

    const button = screen.getByRole('button', {
      name: 'Ocultar valores monetários',
    })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).toHaveClass('h-10', 'w-10')

    await user.click(button)

    const updatedButton = screen.getByRole('button', {
      name: 'Mostrar valores monetários',
    })
    expect(updatedButton).toHaveAttribute('aria-pressed', 'true')
    expect(useMoneyPrivacyStore.getState().isHidden).toBe(true)
    expect(
      window.localStorage.getItem(MONEY_PRIVACY_STORAGE_KEY)
    ).toContain('"isHidden":true')

    await user.click(updatedButton)
    expect(useMoneyPrivacyStore.getState().isHidden).toBe(false)
    expect(
      screen.getByRole('button', { name: 'Ocultar valores monetários' })
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('supports compact icon size', () => {
    render(<MoneyPrivacyToggle variant="icon" size="sm" />)

    const button = screen.getByRole('button', {
      name: 'Ocultar valores monetários',
    })
    expect(button).toHaveClass('h-9', 'w-9')
  })

  it('renders expanded sidebar variant with visible label and updates on click', async () => {
    const user = userEvent.setup()
    render(<MoneyPrivacyToggle variant="sidebar" isCollapsed={false} />)

    const button = screen.getByRole('button', {
      name: 'Ocultar valores monetários',
    })
    expect(button).toHaveTextContent('Ocultar valores')
    expect(button).toHaveAttribute('aria-pressed', 'false')

    await user.click(button)

    expect(button).toHaveTextContent('Mostrar valores')
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveAttribute(
      'aria-label',
      'Mostrar valores monetários'
    )
  })

  it('renders collapsed sidebar variant without visible label and with title tooltip', () => {
    useMoneyPrivacyStore.setState({ isHidden: true, privacyLevel: 'all' })

    render(<MoneyPrivacyToggle variant="sidebar" isCollapsed />)

    const button = screen.getByRole('button', {
      name: 'Mostrar valores monetários',
    })
    expect(button).toHaveAttribute('title', 'Mostrar valores')
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).not.toHaveTextContent('Mostrar valores')
  })
})
