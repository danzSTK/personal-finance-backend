import { Eye, EyeOff, MonitorSmartphone } from 'lucide-react'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { Badge } from '@/shared/components/ui/badge'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card'
import { Label } from '@/shared/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/shared/components/ui/radio-group'
import { Switch } from '@/shared/components/ui/switch'
import { useMoneyPrivacy } from '@/shared/hooks/useMoneyPrivacy'
import { cn } from '@/shared/lib/utils'
import type { MoneyPrivacyLevel } from '@/shared/utils/moneyPrivacy.utils'

interface PrivacyLevelOption {
  value: MoneyPrivacyLevel
  title: string
  description: string
}

const PRIVACY_LEVEL_OPTIONS: PrivacyLevelOption[] = [
  {
    value: 'all',
    title: 'Todos os valores monetários',
    description: 'Saldos, totais e lançamentos.',
  },
  {
    value: 'balances',
    title: 'Apenas saldos e totais',
    description: 'Mantém transações e orçamentos visíveis.',
  },
]

function isMoneyPrivacyLevel(value: string): value is MoneyPrivacyLevel {
  return value === 'all' || value === 'balances'
}

export const SettingsPreferencesPage = () => {
  const { isHidden, privacyLevel, setHidden, setPrivacyLevel } =
    useMoneyPrivacy()
  const PrivacyIcon = isHidden ? EyeOff : Eye

  const handlePrivacyLevelChange = (value: string) => {
    if (isMoneyPrivacyLevel(value)) {
      setPrivacyLevel(value)
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Preferências
        </h1>
      </header>

      <section aria-labelledby="money-privacy-title">
        <Card className="min-w-0 gap-4 rounded-2xl border border-border bg-card py-5 shadow-xs ring-0 sm:gap-5">
          <CardHeader className="flex flex-col gap-2 px-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <CardTitle
              id="money-privacy-title"
              className="flex items-center gap-2 text-base font-semibold text-foreground"
            >
              <PrivacyIcon
                className="h-4 w-4 text-primary"
                aria-hidden="true"
              />
              Privacidade de valores
            </CardTitle>

            <Badge
              variant="secondary"
              className="border-border bg-secondary text-muted-foreground"
            >
              <MonitorSmartphone className="h-3 w-3" aria-hidden="true" />
              Somente neste dispositivo
            </Badge>
          </CardHeader>

          <CardContent className="space-y-5 px-5 sm:px-6">
            <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-secondary p-4">
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor="money-privacy-switch"
                  className="cursor-pointer text-sm font-medium text-foreground"
                >
                  Ocultar valores monetários
                </Label>
                <p
                  id="money-privacy-switch-description"
                  className="text-xs leading-5 text-muted-foreground"
                >
                  Substitui valores em reais por R$ **** neste navegador.
                </p>
              </div>

              <Switch
                id="money-privacy-switch"
                checked={isHidden}
                onCheckedChange={setHidden}
                aria-describedby="money-privacy-switch-description"
                className="mt-0.5 shrink-0"
              />
            </div>

            {isHidden ? (
              <>
                <div className="space-y-3">
                  <p
                    id="money-privacy-level-label"
                    className="text-sm font-medium text-foreground"
                  >
                    O que ocultar quando ativo
                  </p>

                  <RadioGroup
                    value={privacyLevel}
                    onValueChange={handlePrivacyLevelChange}
                    aria-labelledby="money-privacy-level-label"
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    {PRIVACY_LEVEL_OPTIONS.map((option) => {
                      const isSelected = privacyLevel === option.value
                      const inputId = `money-privacy-level-${option.value}`

                      return (
                        <Label
                          key={option.value}
                          htmlFor={inputId}
                          className={cn(
                            'flex cursor-pointer items-start gap-3 rounded-xl border p-4 font-normal transition-colors',
                            isSelected
                              ? 'border-primary/50 bg-primary/10 text-foreground'
                              : 'border-border bg-secondary text-foreground hover:bg-accent/60'
                          )}
                        >
                          <RadioGroupItem
                            id={inputId}
                            value={option.value}
                            className="mt-0.5"
                          />
                          <span className="min-w-0 space-y-1">
                            <span className="block text-sm font-medium leading-snug text-foreground">
                              {option.title}
                            </span>
                            <span className="block text-xs leading-5 text-muted-foreground">
                              {option.description}
                            </span>
                          </span>
                        </Label>
                      )
                    })}
                  </RadioGroup>
                </div>

                <div className="space-y-3 rounded-xl border border-border bg-secondary p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Pré-visualização
                    </p>
                    <span className="text-xs text-muted-foreground">
                      {privacyLevel === 'all'
                        ? 'Todos os valores ocultos'
                        : 'Apenas saldos ocultos'}
                    </span>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        Saldo em contas
                      </span>
                      <MoneyValue
                        cents={1245000}
                        scope="balance"
                        className="text-sm font-semibold text-foreground"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        Transação de exemplo
                      </span>
                      <MoneyValue
                        cents={8990}
                        scope="detail"
                        sign="minus"
                        className="text-sm font-semibold text-state-expense"
                      />
                    </div>
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
