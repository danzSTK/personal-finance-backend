import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Button } from '@/shared/components/ui/button'
import { ResponsiveActionMenu } from './ResponsiveActionMenu'

const mobileState = vi.hoisted(() => ({
  isMobile: false,
}))

vi.mock('@/shared/hooks/use-mobile', () => ({
  useIsMobile: () => mobileState.isMobile,
}))

describe('ResponsiveActionMenu', () => {
  beforeEach(() => {
    mobileState.isMobile = false
  })

  it('renders a DropdownMenu on desktop and invokes selected action', async () => {
    const user = userEvent.setup()
    const onEdit = vi.fn()
    const onToggle = vi.fn()

    render(
      <MemoryRouter>
        <ResponsiveActionMenu
          title="Moradia"
          menuLabel="Ações"
          trigger={<Button aria-label="Abrir opções">⋮</Button>}
          items={[
            { key: 'edit', label: 'Editar', onSelect: onEdit },
            {
              type: 'checkbox',
              key: 'archived',
              label: 'Mostrar arquivadas',
              checked: false,
              onCheckedChange: onToggle,
            },
          ]}
        />
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Abrir opções' }))
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toBeInTheDocument()

    await user.click(screen.getByRole('menuitem', { name: 'Editar' }))
    expect(onEdit).toHaveBeenCalledTimes(1)
  })

  it('renders a bottom Sheet on mobile and invokes selected action without bubbling click', async () => {
    mobileState.isMobile = true
    const user = userEvent.setup()
    const onCardClick = vi.fn()
    const onEdit = vi.fn()
    const onDelete = vi.fn()

    render(
      <MemoryRouter>
        <div onClick={onCardClick}>
          <ResponsiveActionMenu
            title="Moradia"
            description="Ações disponíveis para este orçamento."
            stopPropagation
            trigger={<Button aria-label="Abrir opções">⋮</Button>}
            items={[
              { key: 'edit', label: 'Editar limite', onSelect: onEdit },
              { type: 'separator', key: 'sep' },
              {
                key: 'delete',
                label: 'Excluir',
                variant: 'destructive',
                onSelect: onDelete,
              },
            ]}
          />
        </div>
      </MemoryRouter>
    )

    await user.click(screen.getByRole('button', { name: 'Abrir opções' }))
    expect(onCardClick).not.toHaveBeenCalled()

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('data-side', 'bottom')
    expect(screen.getByText('Moradia')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Editar limite' }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onCardClick).not.toHaveBeenCalled()
  })
})
