import { describe, expect, it } from 'vitest'
import { parseAuthTabMessage } from './authTabSync'

describe('parseAuthTabMessage', () => {
  it('mantém o motivo de segurança em session-ended', () => {
    expect(
      parseAuthTabMessage({ type: 'session-ended', reason: 'security' })
    ).toEqual({ type: 'session-ended', reason: 'security' })
  })

  it('descarta motivo desconhecido mas mantém a mensagem válida', () => {
    expect(
      parseAuthTabMessage({ type: 'session-ended', reason: 'other' })
    ).toEqual({ type: 'session-ended' })
  })

  it('aceita mensagem sem motivo e rejeita tipos inválidos', () => {
    expect(parseAuthTabMessage({ type: 'session-ended' })).toEqual({
      type: 'session-ended',
    })
    expect(parseAuthTabMessage({ type: 'nope' })).toBeNull()
    expect(parseAuthTabMessage(null)).toBeNull()
  })
})
