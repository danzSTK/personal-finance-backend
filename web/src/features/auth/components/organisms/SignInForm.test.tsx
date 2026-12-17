import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSignInNoticeStore } from '../../stores/signInNotice.store'
import { SignInForm } from './SignInForm'

const mutationState = vi.hoisted(() => ({
  mutate: vi.fn(),
  error: null as unknown,
}))

vi.mock('../../api/mutations', () => ({
  useSignIn: () => ({
    mutate: mutationState.mutate,
    isPending: false,
    error: mutationState.error,
  }),
}))

const validationError = new AxiosError(
  'Bad Request',
  AxiosError.ERR_BAD_REQUEST,
  undefined,
  null,
  {
    status: 400,
    statusText: 'Bad Request',
    headers: {},
    config: { headers: {} } as InternalAxiosRequestConfig,
    data: {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed.',
      path: '/auth/sign-in',
      timestamp: '2026-01-01T00:00:00.000Z',
      details: {
        fields: [{ field: 'email', messages: ['Email must be a string'] }],
      },
    },
  }
)

const renderForm = () =>
  render(
    <MemoryRouter>
      <SignInForm />
    </MemoryRouter>
  )

describe('SignInForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mutationState.error = null
    useSignInNoticeStore.setState({ notice: null })
  })

  it('exibe o aviso pendente uma única vez e o fecha ao enviar', async () => {
    const user = userEvent.setup()
    useSignInNoticeStore.getState().setNotice('session-ended-security')

    renderForm()

    expect(
      await screen.findByText('Sua sessão foi encerrada por segurança')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Entre novamente para continuar.')
    ).toBeInTheDocument()
    expect(useSignInNoticeStore.getState().notice).toBeNull()

    await user.type(screen.getByLabelText(/Email/), 'user@danfy.test')
    await user.type(screen.getByLabelText(/^Senha/), 'secret1')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(
      screen.queryByText('Sua sessão foi encerrada por segurança')
    ).not.toBeInTheDocument()
  })

  it('permite fechar o aviso manualmente', async () => {
    const user = userEvent.setup()
    useSignInNoticeStore.getState().setNotice('google-account-link-required')

    renderForm()

    expect(await screen.findByText('Entre com e-mail e senha')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fechar aviso' }))

    expect(screen.queryByText('Entre com e-mail e senha')).not.toBeInTheDocument()
  })

  it('envia apenas email e senha', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText(/Email/), 'user@danfy.test')
    await user.type(screen.getByLabelText(/^Senha/), 'secret1')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(mutationState.mutate).toHaveBeenCalledWith(
      { email: 'user@danfy.test', password: 'secret1' },
      expect.objectContaining({ onSuccess: expect.any(Function) })
    )
  })

  it('marca os campos do 400 VALIDATION_ERROR em vez do alerta geral', async () => {
    mutationState.error = validationError

    renderForm()

    await waitFor(() =>
      expect(screen.getByText('Email must be a string')).toBeInTheDocument()
    )
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })
})
