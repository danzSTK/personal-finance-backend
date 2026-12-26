import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readGoogleSignInDestination } from '../../utils/postAuthDestination'
import { SocialButton } from './SocialButton'

const renderButton = (state?: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/sign-in', state }]}>
      <SocialButton provider="google" />
    </MemoryRouter>
  )

describe('SocialButton', () => {
  const locationStub = { href: 'http://localhost/sign-in' }

  beforeEach(() => {
    vi.stubGlobal('location', locationStub)
  })

  afterEach(() => {
    locationStub.href = 'http://localhost/sign-in'
    vi.unstubAllGlobals()
  })

  it('guarda o destino da vez e esquece o de uma tentativa anterior', () => {
    const first = renderButton({
      from: { pathname: '/budgets', search: '?month=2026-11', hash: '' },
    })
    fireEvent.click(screen.getByRole('button'))
    expect(readGoogleSignInDestination()).toBe('/budgets?month=2026-11')
    first.unmount()

    renderButton()
    fireEvent.click(screen.getByRole('button'))
    expect(readGoogleSignInDestination()).toBeUndefined()
  })

  it('desabilita o botão do Google após o clique para não iniciar um segundo OAuth', () => {
    renderButton()

    const button = screen.getByRole('button', { name: 'Continuar com Google' })
    expect(button).toBeEnabled()

    fireEvent.click(button)

    expect(locationStub.href).toContain('/auth/google')
    expect(button).toBeDisabled()

    const redirectedHref = locationStub.href
    locationStub.href = 'http://localhost/sign-in'
    fireEvent.click(button)
    expect(locationStub.href).not.toBe(redirectedHref)
  })

  it('reabilita o botão ao voltar pelo bfcache (pageshow persistido)', () => {
    renderButton()

    const button = screen.getByRole('button', { name: 'Continuar com Google' })
    fireEvent.click(button)
    expect(button).toBeDisabled()

    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: false }))
    expect(button).toBeDisabled()

    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }))
    expect(button).toBeEnabled()
  })
})
