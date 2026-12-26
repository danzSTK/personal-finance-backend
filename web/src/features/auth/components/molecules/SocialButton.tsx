import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { cn } from '@/shared/lib/utils'
import { AUTH_API_ENDPOINTS, DEFAULT_API_BASE_URL } from '../../constants/auth.constants'
import {
  resolvePrivateDestination,
  saveGoogleSignInDestination,
} from '../../utils/postAuthDestination'
import { Button } from '../atoms'
import { GoogleLogo } from '../atoms/GoogleLogo'

interface SocialButtonProps {
  provider: 'google'
  onClick?: () => void
  disabled?: boolean
  className?: string
}

const providerConfig = {
  google: {
    label: 'Continuar com Google',
    icon: <GoogleLogo />,
  },
} as const

export const SocialButton = ({ provider, onClick, disabled, className }: SocialButtonProps) => {
  const config = providerConfig[provider]
  const location = useLocation()
  const [isRedirecting, setIsRedirecting] = useState(false)

  // Um segundo início de OAuth no mesmo navegador invalida o primeiro (state
  // atrelado ao navegador); ao voltar pelo bfcache o botão precisa reabilitar.
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setIsRedirecting(false)
      }
    }

    window.addEventListener('pageshow', handlePageShow)

    return () => {
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [])

  const handleClick = () => {
    if (isRedirecting) {
      return
    }

    setIsRedirecting(true)

    if (onClick) {
      onClick()
    } else {
      const apiUrl =
        import.meta.env.VITE_API_URL ||
        import.meta.env.VITE_API_BASE_URL ||
        DEFAULT_API_BASE_URL

      saveGoogleSignInDestination(resolvePrivateDestination(location.state))
      window.location.href = `${apiUrl}${AUTH_API_ENDPOINTS.loginGoogle}`
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleClick}
      disabled={disabled || isRedirecting}
      className={cn(
        'h-11 w-full rounded-lg border-border bg-background text-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-secondary',
        className
      )}
      aria-label={config.label}
    >
      {config.icon}
      <span className="text-sm font-medium">{config.label}</span>
    </Button>
  )
}
