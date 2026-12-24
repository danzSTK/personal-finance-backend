import type { CSSProperties } from 'react'
import { cn } from '@/shared/lib/utils'
import type { Category } from '../../types/category.types'
import {
  resolveCategoryColorOption,
  resolveCategoryIconOption,
} from '../../utils/category.utils'

export type CategoryVisualBadgeSize = 'sm' | 'md' | 'lg'

export interface CategoryVisualBadgeProps {
  category: Pick<Category, 'colorToken' | 'color' | 'iconKey' | 'icon' | 'type'>
  parent?: Pick<Category, 'colorToken' | 'color' | 'iconKey' | 'icon'> | null
  size?: CategoryVisualBadgeSize
  className?: string
}

const SIZE_CLASSES: Record<
  CategoryVisualBadgeSize,
  { container: string; icon: string }
> = {
  sm: {
    container: 'h-7 w-7 rounded-lg',
    icon: 'size-3.5',
  },
  md: {
    container: 'h-8 w-8 rounded-xl',
    icon: 'size-4',
  },
  lg: {
    container: 'h-10 w-10 rounded-xl',
    icon: 'size-4',
  },
}

/** Renders a category color swatch and Lucide icon with automatic parent visual inheritance. */
export function CategoryVisualBadge({
  category,
  parent = null,
  size = 'md',
  className,
}: CategoryVisualBadgeProps) {
  const colorOption = resolveCategoryColorOption(category, parent)
  const Icon = resolveCategoryIconOption(category, parent).icon
  const swatchStyle: CSSProperties = {
    backgroundColor: colorOption.hex,
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center text-foreground',
        SIZE_CLASSES[size].container,
        className
      )}
      style={swatchStyle}
    >
      <Icon className={SIZE_CLASSES[size].icon} />
    </span>
  )
}
