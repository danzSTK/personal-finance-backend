import { Info, X } from 'lucide-react'
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { SIGN_IN_NOTICE_COPY } from '../../constants/auth.constants'
import type { SignInNotice } from '../../types'

interface SignInNoticeAlertProps {
  notice: SignInNotice
  onDismiss: () => void
}

export function SignInNoticeAlert({
  notice,
  onDismiss,
}: SignInNoticeAlertProps) {
  const copy = SIGN_IN_NOTICE_COPY[notice]

  return (
    <Alert className="border-state-warning/40 bg-state-warning/10 pr-12">
      <Info className="text-state-warning" aria-hidden="true" />
      <AlertTitle className="text-foreground">{copy.title}</AlertTitle>
      <AlertDescription>{copy.description}</AlertDescription>
      <AlertAction>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Fechar aviso"
          className="text-muted-foreground hover:text-foreground"
          onClick={onDismiss}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </AlertAction>
    </Alert>
  )
}
