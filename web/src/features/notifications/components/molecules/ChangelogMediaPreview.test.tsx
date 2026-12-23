import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChangelogMediaPreview } from './ChangelogMediaPreview'

const mockMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

describe('ChangelogMediaPreview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMatchMedia(false)
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  })

  it('renderiza o carrossel responsivo de etapas do fluxo e navega entre os slides', async () => {
    const user = userEvent.setup()

    render(
      <ChangelogMediaPreview
        media={{
          type: 'carousel',
          alt: 'Fluxo NFC-e',
          slides: [
            {
              id: 'step-1',
              title: '1. Capture a nota como preferir',
              caption: 'Câmera, foto ou chave',
              alt: 'Etapa 1: captura NFC-e',
              illustration: 'fiscal-notes-capture',
            },
            {
              id: 'step-2',
              title: '2. Confira os dados',
              caption: 'Conta e categoria',
              alt: 'Etapa 2: revisão NFC-e',
              illustration: 'fiscal-notes-review',
            },
          ],
        }}
      />
    )

    expect(screen.getByText('1. Capture a nota como preferir')).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: 'Etapa 1: captura NFC-e' })
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Próxima etapa do fluxo' })
    )

    expect(
      screen.getByRole('img', { name: 'Etapa 2: revisão NFC-e' })
    ).toBeInTheDocument()
  })

  it('exibe fallback ilustrativo Danfy quando uma mídia externa falha ao carregar', () => {
    const { container } = render(
      <ChangelogMediaPreview
        media={{
          type: 'image',
          src: '/changelog/v0-3-0/missing.webp',
          alt: 'Demo NFC-e',
          fallbackIllustration: 'fiscal-notes-capture',
        }}
      />
    )

    const image = container.querySelector('img')
    expect(image).toBeInTheDocument()

    fireEvent.error(image!)

    expect(
      screen.getByRole('img', { name: 'Demo NFC-e' })
    ).toBeInTheDocument()
    expect(screen.getByText('QR Code detectado')).toBeInTheDocument()
  })

  it('respeita prefers-reduced-motion pausando vídeo inicialmente e permite alternar reprodução', async () => {
    mockMatchMedia(true)
    const user = userEvent.setup()

    render(
      <ChangelogMediaPreview
        media={{
          type: 'video',
          src: '/changelog/v0-3-0/fiscal-notes-reader.webm',
          alt: 'Demo NFC-e',
        }}
      />
    )

    const playButton = screen.getByRole('button', {
      name: 'Reproduzir demonstração animada',
    })
    expect(playButton).toHaveAttribute('aria-pressed', 'false')

    await user.click(playButton)

    const pauseButton = screen.getByRole('button', {
      name: 'Pausar demonstração animada',
    })
    expect(pauseButton).toHaveAttribute('aria-pressed', 'true')
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
  })
})
