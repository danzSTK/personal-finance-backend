import { Fragment, useMemo, type CSSProperties } from 'react'
import {
  ArrowLeftRight,
  CheckCircle2,
  Edit3,
  EllipsisVertical,
  Eye,
  QrCode,
  Trash2,
} from 'lucide-react'
import type { Account } from '@/features/accounts/types/account.types'
import {
  buildCategoryLookup,
  formatCategoryHierarchyLabel,
  resolveCategoryColorOption,
  resolveCategoryIconOption,
  type Category,
  type CategoryLookup,
  type CategoryTreeItem,
} from '@/features/categories'
import { FiscalNoteBadge } from '@/features/fiscal-notes'
import { MoneyValue } from '@/shared/components/atoms/MoneyValue'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'
import {
  ResponsiveActionMenu,
  type ResponsiveActionMenuItem,
} from '@/shared/components/molecules/ResponsiveActionMenu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import type { Transaction } from '../../types/transaction.types'
import {
  formatTransactionDate,
  getAccountName,
  getConfirmActionLabel,
  getTransactionAmountClassName,
  getTransactionAmountSign,
  getTransactionDerivedStatus,
  getTransactionDescription,
  getTransactionDirectionLabel,
  getTransactionTypeIcon,
  groupTransactionsByDate,
  type TransactionDayTotal,
} from '../../utils/transaction.utils'
import { TransactionStatusPill } from '../molecules/TransactionStatusPill'
import { TransactionAttachmentBadge } from '../atoms/TransactionAttachmentBadge'

interface TransactionsTableProps {
  transactions: Transaction[]
  accounts: Account[]
  categories: ReadonlyArray<Category | CategoryTreeItem>
  isMutating: boolean
  onConfirm: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
  onEdit: (transaction: Transaction) => void
  onOpenDetails: (transaction: Transaction) => void
  onLinkFiscalNote?: (transaction: Transaction) => void
}

export function TransactionsTable({
  transactions,
  accounts,
  categories,
  isMutating,
  onConfirm,
  onDelete,
  onEdit,
  onOpenDetails,
  onLinkFiscalNote,
}: TransactionsTableProps) {
  const dayGroups = groupTransactionsByDate(transactions)
  const categoryLookup = useMemo(
    () => buildCategoryLookup(categories),
    [categories]
  )

  return (
    <>
      <div className="hidden max-w-full overflow-hidden rounded-2xl border border-border bg-card md:block">
        <Table className="min-w-[900px]">
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="text-muted-foreground">Status</TableHead>
              <TableHead className="text-muted-foreground">Data</TableHead>
              <TableHead className="text-muted-foreground">Descrição</TableHead>
              <TableHead className="text-muted-foreground">Categoria</TableHead>
              <TableHead className="text-muted-foreground">Conta</TableHead>
              <TableHead className="text-right text-muted-foreground">Valor</TableHead>
              <TableHead className="w-12 text-muted-foreground">
                <span className="sr-only">Ações</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {dayGroups.map((group) => (
              <Fragment key={group.date}>
                <TableRow className="border-border/70 bg-secondary/30 hover:bg-secondary/30">
                  <TableCell colSpan={7} className="py-2">
                    <TransactionDayDivider
                      label={group.label}
                      total={group.total}
                      align="between"
                    />
                  </TableCell>
                </TableRow>
                {group.transactions.map((transaction) => (
                  <TransactionRow
                    key={transaction.id}
                    transaction={transaction}
                    accounts={accounts}
                    categoryLookup={categoryLookup}
                    isMutating={isMutating}
                    onConfirm={onConfirm}
                    onDelete={onDelete}
                    onEdit={onEdit}
                    onOpenDetails={onOpenDetails}
                    onLinkFiscalNote={onLinkFiscalNote}
                  />
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="grid w-full min-w-0 max-w-full gap-4 md:hidden">
        {dayGroups.map((group) => (
          <div key={group.date} className="min-w-0 max-w-full space-y-1">
            <TransactionDayDivider
              label={group.label}
              total={group.total}
              align="center"
            />
            <div className="grid w-full min-w-0 max-w-full">
              {group.transactions.map((transaction) => (
                <TransactionMobileItem
                  key={transaction.id}
                  transaction={transaction}
                  accounts={accounts}
                  categoryLookup={categoryLookup}
                  onOpenDetails={onOpenDetails}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

interface TransactionDayDividerProps {
  label: string
  total: TransactionDayTotal
  align?: 'between' | 'center'
}

function TransactionDayDivider({
  label,
  total,
  align = 'between',
}: TransactionDayDividerProps) {
  const totalToneClassName =
    total.tone === 'income'
      ? 'text-state-income'
      : total.tone === 'expense'
        ? 'text-state-expense'
        : 'text-muted-foreground'

  const totalNode = (
    <MoneyValue
      cents={total.amountCents}
      sign={total.sign}
      scope="balance"
      className={cn(
        'font-semibold',
        align === 'between' && 'shrink-0 text-xs',
        totalToneClassName
      )}
    />
  )

  return (
    <div
      className="flex w-full min-w-0 items-center gap-3 py-1"
      role="separator"
      aria-label={`Lançamentos de ${label}`}
    >
      {align === 'center' ? (
        <>
          <span className="h-px flex-1 bg-border" aria-hidden />
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs">
            <span className="numeric font-medium tracking-wide text-muted-foreground">
              {label}
            </span>
            <span className="text-muted-foreground/60" aria-hidden="true">
              ·
            </span>
            {totalNode}
          </span>
          <span className="h-px flex-1 bg-border" aria-hidden />
        </>
      ) : (
        <>
          <span className="numeric shrink-0 text-xs font-medium tracking-wide text-muted-foreground">
            {label}
          </span>
          <span className="h-px flex-1 bg-border" aria-hidden />
          {totalNode}
        </>
      )}
    </div>
  )
}

interface TransactionItemProps {
  transaction: Transaction
  accounts: Account[]
  categoryLookup: CategoryLookup
}

interface TransactionRowProps extends TransactionItemProps {
  isMutating: boolean
  onConfirm: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
  onEdit: (transaction: Transaction) => void
  onOpenDetails: (transaction: Transaction) => void
  onLinkFiscalNote?: (transaction: Transaction) => void
}

function TransactionRow({
  transaction,
  accounts,
  categoryLookup,
  isMutating,
  onConfirm,
  onDelete,
  onEdit,
  onOpenDetails,
  onLinkFiscalNote,
}: TransactionRowProps) {
  const derivedStatus = getTransactionDerivedStatus(transaction)
  const accountLabel = getAccountLabel(transaction, accounts)

  return (
    <TableRow
      className="cursor-pointer border-border hover:bg-secondary/70"
      onClick={() => onOpenDetails(transaction)}
    >
      <TableCell>
        <TransactionStatusPill status={derivedStatus} />
      </TableCell>
      <TableCell className="numeric text-muted-foreground">
        {formatTransactionDate(transaction.date)}
      </TableCell>
      <TableCell className="max-w-72">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium text-foreground">
            {getTransactionDescription(transaction)}
          </span>
          {transaction.attachmentsCount ? (
            <TransactionAttachmentBadge count={transaction.attachmentsCount} />
          ) : null}
          {transaction.hasFiscalNote ? (
            <FiscalNoteBadge variant="compact" />
          ) : null}
        </div>
      </TableCell>
      <TableCell className="max-w-60">
        <TransactionCategory
          transaction={transaction}
          categoryLookup={categoryLookup}
        />
      </TableCell>
      <TableCell className="max-w-52">
        <span className="block truncate text-sm text-foreground">
          {accountLabel}
        </span>
      </TableCell>
      <TableCell
        className={cn(
          'numeric text-right font-semibold',
          getTransactionAmountClassName(transaction.type, transaction.direction)
        )}
      >
        <MoneyValue
          cents={transaction.amountCents}
          scope="detail"
          sign={getMoneySignFromTransaction(transaction)}
          minusChar="−"
          className={getTransactionAmountClassName(
            transaction.type,
            transaction.direction
          )}
        />
      </TableCell>
      <TableCell onClick={(event) => event.stopPropagation()}>
        <TransactionActionsMenu
          transaction={transaction}
          isMutating={isMutating}
          onConfirm={() => onConfirm(transaction)}
          onDelete={() => onDelete(transaction)}
          onEdit={() => onEdit(transaction)}
          onOpenDetails={() => onOpenDetails(transaction)}
          onLinkFiscalNote={
            onLinkFiscalNote ? () => onLinkFiscalNote(transaction) : undefined
          }
        />
      </TableCell>
    </TableRow>
  )
}

interface TransactionMobileItemProps extends TransactionItemProps {
  onOpenDetails: (transaction: Transaction) => void
}

function TransactionMobileItem({
  transaction,
  accounts,
  categoryLookup,
  onOpenDetails,
}: TransactionMobileItemProps) {
  const derivedStatus = getTransactionDerivedStatus(transaction)
  const CategoryIcon = resolveTransactionCategoryIcon(
    transaction,
    categoryLookup
  )
  const categoryStyle = getTransactionCategoryStyle(transaction, categoryLookup)
  const categoryLabel = resolveTransactionCategoryLabel(
    transaction,
    categoryLookup
  )
  const accountName = getAccountName(accounts, transaction.accountId)
  const subtitle = `${categoryLabel} | ${accountName}`

  return (
    <button
      type="button"
      className="flex min-h-20 w-full min-w-0 max-w-full items-center gap-3 overflow-hidden border-b border-border py-3 text-left transition hover:bg-secondary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      onClick={() => onOpenDetails(transaction)}
    >
      <span
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground"
        style={categoryStyle}
        aria-hidden
      >
        <CategoryIcon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 overflow-hidden">
        <span className="block truncate text-sm font-semibold text-foreground">
          {getTransactionDescription(transaction)}
        </span>
        <span className="mt-0.5 flex items-center gap-2 truncate text-xs text-muted-foreground">
          <span className="truncate" title={subtitle}>
            {subtitle}
          </span>
          {transaction.attachmentsCount ? (
            <TransactionAttachmentBadge
              count={transaction.attachmentsCount}
              compact
            />
          ) : null}
          {transaction.hasFiscalNote ? (
            <FiscalNoteBadge variant="compact" />
          ) : null}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-2">
        <MoneyValue
          cents={transaction.amountCents}
          scope="detail"
          sign={getMoneySignFromTransaction(transaction)}
          minusChar="−"
          className={cn(
            'text-sm font-semibold whitespace-nowrap',
            getTransactionAmountClassName(transaction.type, transaction.direction)
          )}
        />
        <TransactionStatusPill status={derivedStatus} compact />
      </span>
    </button>
  )
}

interface TransactionCategoryProps {
  transaction: Transaction
  categoryLookup: CategoryLookup
}

function TransactionCategory({
  transaction,
  categoryLookup,
}: TransactionCategoryProps) {
  const Icon = resolveTransactionCategoryIcon(transaction, categoryLookup)
  const style = getTransactionCategoryStyle(transaction, categoryLookup)
  const label = resolveTransactionCategoryLabel(transaction, categoryLookup)

  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground"
        style={style}
        aria-hidden
      >
        <Icon className="h-4 w-4" />
      </span>
      <span
        className="min-w-0 truncate text-sm text-foreground"
        title={label}
      >
        {label}
      </span>
    </span>
  )
}

interface TransactionActionsMenuProps {
  transaction: Transaction
  isMutating: boolean
  onConfirm: () => void
  onDelete: () => void
  onEdit: () => void
  onOpenDetails: () => void
  onLinkFiscalNote?: () => void
}

function TransactionActionsMenu({
  transaction,
  isMutating,
  onConfirm,
  onDelete,
  onEdit,
  onOpenDetails,
  onLinkFiscalNote,
}: TransactionActionsMenuProps) {
  const canConfirm = transaction.status === 'PENDING'
  const canLinkFiscalNote =
    transaction.type === 'EXPENSE' && !transaction.hasFiscalNote
  const description = getTransactionDescription(transaction)

  const menuItems: ResponsiveActionMenuItem[] = [
    {
      type: 'action',
      key: 'details',
      label: 'Ver detalhes',
      icon: <Eye className="h-4 w-4" />,
      onSelect: onOpenDetails,
    },
  ]

  if (canConfirm) {
    menuItems.push({
      type: 'action',
      key: 'confirm',
      label: getConfirmActionLabel(transaction.type),
      icon: <CheckCircle2 className="h-4 w-4" />,
      disabled: isMutating,
      onSelect: onConfirm,
    })
  }

  menuItems.push({
    type: 'action',
    key: 'edit',
    label: 'Editar',
    icon: <Edit3 className="h-4 w-4" />,
    disabled: isMutating,
    onSelect: onEdit,
  })

  if (canLinkFiscalNote) {
    menuItems.push({
      type: 'action',
      key: 'link-fiscal-note',
      label: 'Vincular NFC-e',
      icon: <QrCode className="h-4 w-4" />,
      disabled: isMutating,
      onSelect: () => onLinkFiscalNote?.(),
    })
  }

  menuItems.push({ type: 'separator', key: 'sep-danger' })

  if (transaction.type === 'TRANSFER') {
    menuItems.push({
      type: 'notice',
      key: 'transfer-notice',
      content: 'Para corrigir, faça uma transferência no sentido contrário.',
    })
  } else {
    menuItems.push({
      type: 'action',
      key: 'delete',
      label: 'Excluir',
      icon: <Trash2 className="h-4 w-4" />,
      variant: 'destructive',
      disabled: isMutating,
      onSelect: onDelete,
    })
  }

  return (
    <ResponsiveActionMenu
      title={description}
      menuLabel="Ações da transação"
      description="Ações disponíveis para este lançamento."
      contentClassName="w-64"
      stopPropagation
      items={menuItems}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={(e) => e.stopPropagation()}
          className="h-9 w-9 rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label={`Abrir ações de ${description}`}
          title="Ações"
        >
          <EllipsisVertical className="h-4 w-4" />
        </Button>
      }
    />
  )
}

const getMoneySignFromTransaction = (
  transaction: Pick<Transaction, 'type' | 'direction'>
): 'plus' | 'minus' | 'none' => {
  const sign = getTransactionAmountSign(transaction.type, transaction.direction)
  if (sign === '+') return 'plus'
  if (sign === '−') return 'minus'
  return 'none'
}

const getAccountLabel = (transaction: Transaction, accounts: Account[]) => {
  if (transaction.type === 'TRANSFER') {
    return `${getAccountName(accounts, transaction.accountId)} -> ${getAccountName(
      accounts,
      transaction.destinationAccountId
    )}`
  }

  return getAccountName(accounts, transaction.accountId)
}

const resolveTransactionCategoryLabel = (
  transaction: Transaction,
  categoryLookup: CategoryLookup
): string => {
  if (transaction.type === 'TRANSFER') {
    return 'Transferência'
  }

  if (transaction.type === 'ADJUSTMENT') {
    return transaction.direction
      ? `Ajuste · ${getTransactionDirectionLabel(transaction.direction)}`
      : 'Ajuste'
  }

  const category = categoryLookup.byId.get(transaction.categoryId)
  if (!category) {
    return 'Categoria'
  }

  const parent = categoryLookup.parentById.get(category.id) ?? null
  return formatCategoryHierarchyLabel(category, parent)
}

const resolveTransactionCategoryIcon = (
  transaction: Transaction,
  categoryLookup: CategoryLookup
) => {
  if (transaction.type === 'TRANSFER') {
    return ArrowLeftRight
  }

  const category = categoryLookup.byId.get(transaction.categoryId)
  if (!category) {
    return getTransactionTypeIcon(transaction.type)
  }

  const parent = categoryLookup.parentById.get(category.id) ?? null
  return resolveCategoryIconOption(category, parent).icon
}

const getTransactionCategoryStyle = (
  transaction: Transaction,
  categoryLookup: CategoryLookup
): CSSProperties | undefined => {
  if (transaction.type !== 'INCOME' && transaction.type !== 'EXPENSE') {
    return undefined
  }

  const category = categoryLookup.byId.get(transaction.categoryId)
  if (!category) {
    return undefined
  }

  const parent = categoryLookup.parentById.get(category.id) ?? null
  return {
    backgroundColor: resolveCategoryColorOption(
      category,
      parent,
      transaction.type
    ).hex,
  }
}
