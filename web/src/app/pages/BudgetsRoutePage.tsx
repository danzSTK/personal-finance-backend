import { AuthAppShell } from '@/features/auth/components/templates/AuthAppShell'
import { BudgetsPage } from '@/features/budgets'

/**
 * Thin route-level composer connecting the isolated `budgets` module with `AuthAppShell`.
 */
export function BudgetsRoutePage() {
  return (
    <AuthAppShell
      activeSection="budgets"
      title="Orçamentos"
      subtitle="Limites mensais e saldo livre"
    >
      <BudgetsPage />
    </AuthAppShell>
  )
}
