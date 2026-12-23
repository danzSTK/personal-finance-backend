import { act, render, screen } from '@testing-library/react'
import {
  QueryClientProvider,
  useMutation,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_ERROR_CODES } from '@/shared/errors'
import { createAppQueryClient } from './QueryProvider'

const createApiError = (
  code: string,
  statusCode: number,
  headers?: Record<string, string>
) => ({
  isAxiosError: true,
  response: {
    status: statusCode,
    headers,
    data: {
      statusCode,
      code,
      message: 'Service temporarily unavailable.',
      path: '/budgets',
      timestamp: '2026-12-16T12:00:00.000Z',
      details: null,
    },
  },
})

function QueryProbe({ queryFn }: { queryFn: () => Promise<string> }) {
  const { status } = useQuery({
    queryKey: ['probe'],
    queryFn,
  })

  return <p data-testid="query-status">{status}</p>
}

function MutationProbe({
  mutationFn,
  onReady,
}: {
  mutationFn: () => Promise<string>
  onReady: (trigger: () => void) => void
}) {
  const mutation = useMutation({
    mutationFn,
  })

  onReady(() => {
    mutation.mutate()
  })

  return <p data-testid="mutation-status">{mutation.status}</p>
}

describe('createAppQueryClient', () => {
  let queryClient: QueryClient | null = null

  afterEach(() => {
    queryClient?.clear()
    queryClient = null
    vi.useRealTimers()
  })

  it('aguarda Retry-After (5s) em 503 DATABASE_UNAVAILABLE, repete exatamente 1 vez e não repete novamente se continuar 503', async () => {
    vi.useFakeTimers()
    queryClient = createAppQueryClient()

    const queryFn = vi.fn().mockRejectedValue(
      createApiError(API_ERROR_CODES.databaseUnavailable, 503, {
        'retry-after': '5',
      })
    )

    render(
      <QueryClientProvider client={queryClient}>
        <QueryProbe queryFn={queryFn} />
      </QueryClientProvider>
    )

    await act(async () => {
      await Promise.resolve()
    })
    expect(queryFn).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4999)
    })
    expect(queryFn).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(queryClient.getQueryState(['probe'])?.status).toBe('error')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(screen.getByTestId('query-status')).toHaveTextContent('error')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000)
    })
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('executa mutation com 503 DATABASE_UNAVAILABLE exatamente 1 vez e nunca repete sozinha', async () => {
    vi.useFakeTimers()
    queryClient = createAppQueryClient()

    const mutationFn = vi.fn().mockRejectedValue(
      createApiError(API_ERROR_CODES.databaseUnavailable, 503, {
        'retry-after': '5',
      })
    )
    let triggerMutation = () => {}

    render(
      <QueryClientProvider client={queryClient}>
        <MutationProbe
          mutationFn={mutationFn}
          onReady={(trigger) => {
            triggerMutation = trigger
          }}
        />
      </QueryClientProvider>
    )

    await act(async () => {
      triggerMutation()
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(mutationFn).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('mutation-status')).toHaveTextContent('error')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000)
    })

    expect(mutationFn).toHaveBeenCalledTimes(1)
  })

  it('mantém 1 retry com atraso padrão (~1000ms) para 500 INTERNAL_SERVER_ERROR', async () => {
    vi.useFakeTimers()
    queryClient = createAppQueryClient()

    const queryFn = vi
      .fn()
      .mockRejectedValue(createApiError(API_ERROR_CODES.internalServer, 500))

    render(
      <QueryClientProvider client={queryClient}>
        <QueryProbe queryFn={queryFn} />
      </QueryClientProvider>
    )

    await act(async () => {
      await Promise.resolve()
    })
    expect(queryFn).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(999)
    })
    expect(queryFn).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(queryFn).toHaveBeenCalledTimes(2)
    expect(queryClient.getQueryState(['probe'])?.status).toBe('error')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(screen.getByTestId('query-status')).toHaveTextContent('error')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000)
    })
    expect(queryFn).toHaveBeenCalledTimes(2)
  })
})
