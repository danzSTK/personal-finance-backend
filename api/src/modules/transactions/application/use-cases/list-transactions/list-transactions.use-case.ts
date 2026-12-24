import {
  TRANSACTION_LIST_DEFAULT_LIMIT,
  TRANSACTION_LIST_DEFAULT_PAGE,
  TRANSACTION_LIST_DEFAULT_SORT,
} from '@/common/models/constants';
import { CategoryHierarchyQueryPort } from '@/modules/categories/application/ports';
import { FiscalNoteTransactionLifecyclePort } from '@/modules/fiscal-notes/application/ports';
import {
  ListTransactionsUseCaseInput,
  ListTransactionsUseCaseOutput,
} from '@/modules/transactions/application/use-cases/list-transactions/list-transactions.dto';
import { ITransactionAttachmentRepository } from '@/modules/transactions/domain/repositories/transaction-attachment.repository.interface';
import { ITransactionRepository } from '@/modules/transactions/domain/repositories/transaction.repository.interface';
import { Injectable } from '@nestjs/common';

@Injectable()
export class ListTransactionsUseCase {
  constructor(
    private readonly transactionRepository: ITransactionRepository,
    private readonly attachmentRepository: ITransactionAttachmentRepository,
    private readonly fiscalNoteLifecyclePort: FiscalNoteTransactionLifecyclePort,
    private readonly categoryHierarchyQueryPort: CategoryHierarchyQueryPort,
  ) {}

  async execute(input: ListTransactionsUseCaseInput): Promise<ListTransactionsUseCaseOutput> {
    const page = input.page ?? TRANSACTION_LIST_DEFAULT_PAGE;
    const limit = input.limit ?? TRANSACTION_LIST_DEFAULT_LIMIT;
    const sort = input.sort ?? TRANSACTION_LIST_DEFAULT_SORT;
    const categoryIds = await this.resolveCategoryIds(input.userId, input.categoryId, input.includeSubcategories);
    const { items, total, summary } = await this.transactionRepository.list({
      userId: input.userId,
      status: input.status,
      type: input.type,
      accountId: input.accountId,
      categoryIds,
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      search: input.search,
      page,
      limit,
      sort,
    });

    if (items.length > 0) {
      const transactionIds = items.map(item => item.id);
      const [activeCounts, fiscalNoteTransactionIds] = await Promise.all([
        this.attachmentRepository.countActiveByTransactionIds(transactionIds),
        this.fiscalNoteLifecyclePort.findActiveTransactionIds(transactionIds),
      ]);
      items.forEach(item => {
        item.setAttachmentsCount(activeCounts.get(item.id) ?? 0);
        item.setHasFiscalNote(fiscalNoteTransactionIds.has(item.id));
      });
    }
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      items,
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1 && totalPages > 0,
      summary,
    };
  }

  private async resolveCategoryIds(
    userId: string,
    categoryId?: string,
    includeSubcategories?: boolean,
  ): Promise<string[] | undefined> {
    if (!categoryId) {
      return undefined;
    }

    if (includeSubcategories === false) {
      return [categoryId];
    }

    const subcategoryIds = await this.categoryHierarchyQueryPort.findSubcategoryIdsByParentId(categoryId, userId);

    return Array.from(new Set([categoryId, ...subcategoryIds]));
  }
}
