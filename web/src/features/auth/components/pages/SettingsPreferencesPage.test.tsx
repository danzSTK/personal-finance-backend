import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useMoneyPrivacyStore } from '@/shared/stores/moneyPrivacy.store'
import { MONEY_PRIVACY_STORAGE_KEY } from '@/shared/utils/moneyPrivacy.utils'
import { SettingsPreferencesPage } from './SettingsPreferencesPage'

describe('SettingsPreferencesPage', () => {
  beforeEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  afterEach(() => {
    localStorage.clear()
    useMoneyPrivacyStore.setState({ isHidden: false, privacyLevel: 'all' })
  })

  it('mantém a tela compacta quando a privacidade está desativada, ocultando alcance e pré-visualização', () => {
    render(<SettingsPreferencesPage />)

    expect(
      screen.getByRole('heading', { name: 'Preferências' })
    ).toBeInTheDocument()
    expect(screen.getByText('Privacidade de valores')).toBeInTheDocument()
    expect(screen.getByText('Somente neste dispositivo')).toBeInTheDocument()
    expect(
      screen.getByText('Substitui valores em reais por R$ **** neste navegador.')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: 'Ocultar valores monetários' })
    ).not.toBeChecked()

    expect(
      screen.queryByText('O que ocultar quando ativo')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('radio', { name: /Todos os valores monetários/i })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('radio', { name: /Apenas saldos e totais/i })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Pré-visualização')).not.toBeInTheDocument()
    expect(screen.queryByText('R$ 12.450,00')).not.toBeInTheDocument()
    expect(screen.queryByText('- R$ 89,90')).not.toBeInTheDocument()
  })

  it('exibe alcance e pré-visualização ao ativar, alterna entre all e balances e oculta novamente preservando privacyLevel', async () => {
    const user = userEvent.setup()
    render(<SettingsPreferencesPage />)

    const privacySwitch = screen.getByRole('switch', {
      name: 'Ocultar valores monetários',
    })
    await user.click(privacySwitch)

    expect(privacySwitch).toBeChecked()
    expect(useMoneyPrivacyStore.getState().isHidden).toBe(true)
    expect(screen.getByText('O que ocultar quando ativo')).toBeInTheDocument()
    expect(screen.getByText('Pré-visualização')).toBeInTheDocument()
    expect(screen.getByText('Todos os valores ocultos')).toBeInTheDocument()
    expect(
      screen.getByRole('radio', { name: /Todos os valores monetários/i })
    ).toBeChecked()
    expect(screen.getByText('R$ ****')).toBeInTheDocument()
    expect(screen.getByText('- R$ ****')).toBeInTheDocument()
    expect(screen.queryByText(/12\.450/)).not.toBeInTheDocument()
    expect(screen.queryByText(/89,90/)).not.toBeInTheDocument()

    let stored = JSON.parse(
      localStorage.getItem(MONEY_PRIVACY_STORAGE_KEY) ?? '{}'
    ) as { state?: { isHidden?: boolean; privacyLevel?: string } }
    expect(stored.state?.isHidden).toBe(true)
    expect(stored.state?.privacyLevel).toBe('all')

    const balancesRadio = screen.getByRole('radio', {
      name: /Apenas saldos e totais/i,
    })
    await user.click(balancesRadio)

    expect(balancesRadio).toBeChecked()
    expect(useMoneyPrivacyStore.getState().privacyLevel).toBe('balances')
    expect(screen.getByText('Apenas saldos ocultos')).toBeInTheDocument()
    expect(screen.getByText('R$ ****')).toBeInTheDocument()
    expect(screen.getByText('- R$ 89,90')).toBeInTheDocument()
    expect(screen.queryByText(/12\.450/)).not.toBeInTheDocument()

    stored = JSON.parse(
      localStorage.getItem(MONEY_PRIVACY_STORAGE_KEY) ?? '{}'
    ) as { state?: { isHidden?: boolean; privacyLevel?: string } }
    expect(stored.state?.isHidden).toBe(true)
    expect(stored.state?.privacyLevel).toBe('balances')

    await user.click(
      screen.getByRole('radio', { name: /Todos os valores monetários/i })
    )

    expect(useMoneyPrivacyStore.getState().privacyLevel).toBe('all')
    expect(screen.getByText('Todos os valores ocultos')).toBeInTheDocument()
    expect(screen.getByText('- R$ ****')).toBeInTheDocument()
    expect(screen.queryByText(/89,90/)).not.toBeInTheDocument()

    await user.click(balancesRadio)
    expect(useMoneyPrivacyStore.getState().privacyLevel).toBe('balances')

    await user.click(privacySwitch)

    expect(privacySwitch).not.toBeChecked()
    expect(useMoneyPrivacyStore.getState().isHidden).toBe(false)
    expect(useMoneyPrivacyStore.getState().privacyLevel).toBe('balances')
    expect(
      screen.queryByText('O que ocultar quando ativo')
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('radio', { name: /Todos os valores monetários/i })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('radio', { name: /Apenas saldos e totais/i })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Pré-visualização')).not.toBeInTheDocument()

    stored = JSON.parse(
      localStorage.getItem(MONEY_PRIVACY_STORAGE_KEY) ?? '{}'
    ) as { state?: { isHidden?: boolean; privacyLevel?: string } }
    expect(stored.state?.isHidden).toBe(false)
    expect(stored.state?.privacyLevel).toBe('balances')
  })
})
