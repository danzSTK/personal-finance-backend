import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SocialButton } from './SocialButton'

describe('SocialButton', () => {
  const locationStub = { href: 'http://localhost/sign-in' }

  beforeEach(() => {
    vi.stubGlobal('location', locationStub)
  })

  afterEach(() => {
    locationStub.href = 'http://localhost/sign-in'
    vi.unstubAllGlobals()
  })

  it('desabilita o botão do Google após o clique para não iniciar um segundo OAuth', () => {
    render(<SocialButton provider="google" />)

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
    render(<SocialButton provider="google" />)

    const button = screen.getByRole('button', { name: 'Continuar com Google' })
    fireEvent.click(button)
    expect(button).toBeDisabled()

    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: false }))
    expect(button).toBeDisabled()

    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }))
    expect(button).toBeEnabled()
  })
})
