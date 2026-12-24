import { TRANSACTION_LIST_SORT_DATE_DESC } from '@/common/models/constants';
import { AccountType, CategoryType, TransactionStatus, TransactionType, UserStatus } from '@/common/models/enums';
import { toDateOnly } from '@/common/utils/date-only';
import { ENTITIES } from '@/config/entities';
import { TransactionOrmEntity } from '@/modules/transactions/infrastructure/persistence/transaction-orm.entity';
import { TransactionRepository } from '@/modules/transactions/infrastructure/persistence/transaction.repository';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

interface UserFixture {
  userId: string;
  accountId: string;
  expenseCategoryId: string;
  incomeCategoryId: string;
}

describe('Transactions list textual search PostgreSQL 16 integration', () => {
  let postgres: StartedPostgreSqlContainer | undefined;
  let dataSource: DataSource | undefined;
  let transactionRepository: TransactionRepository;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('danfy_list_search_integration')
      .withUsername('danfy')
      .withPassword('integration-postgres-password')
      .start();

    dataSource = new DataSource({
      type: 'postgres',
      url: postgres.getConnectionUri(),
      entities: ENTITIES,
      migrations: [join(process.cwd(), 'src/database/migrations/*{.ts,.js}')],
      synchronize: false,
      logging: false,
    });
    await dataSource.initialize();
    await dataSource.runMigrations();

    transactionRepository = new TransactionRepository(dataSource.getRepository(TransactionOrmEntity));
  });

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        await dataSource.destroy();
      }
    } finally {
      await postgres?.stop();
    }
  });

  beforeEach(async () => {
    await dataSource!.query(
      'TRUNCATE TABLE "transactions", "categories", "accounts", "account_templates", "users" CASCADE',
    );
  });

  const list = (userId: string, filters: Partial<Parameters<TransactionRepository['list']>[0]> = {}) =>
    transactionRepository.list({
      userId,
      page: 1,
      limit: 20,
      sort: TRANSACTION_LIST_SORT_DATE_DESC,
      ...filters,
    });

  const descriptions = (items: Array<{ description: string | null }>): Array<string | null> =>
    items.map(item => item.description).sort();

  it('finds matches beyond the first page of the unfiltered list and reports the filtered total', async () => {
    const user = await createUserFixture();
    for (let day = 10; day < 25; day += 1) {
      await insertTransaction(user, { description: `Padaria ${day}`, date: `2026-11-${day}` });
    }
    for (let day = 1; day <= 3; day += 1) {
      await insertTransaction(user, { description: `Mercado ${day}`, date: `2026-10-0${day}` });
    }

    const unfilteredFirstPage = await list(user.userId, { limit: 10 });
    expect(unfilteredFirstPage.items.every(item => item.description?.startsWith('Padaria'))).toBe(true);

    const searched = await list(user.userId, { limit: 2, search: 'mercado' });
    expect(searched.total).toBe(3);
    expect(searched.items.map(item => item.description)).toEqual(['Mercado 3', 'Mercado 2']);

    const secondPage = await list(user.userId, { limit: 2, page: 2, search: 'mercado' });
    expect(secondPage.items.map(item => item.description)).toEqual(['Mercado 1']);
  });

  it('combines search with status and date range using AND', async () => {
    const user = await createUserFixture();
    await insertTransaction(user, {
      description: 'Mercado A',
      date: '2026-11-05',
      status: TransactionStatus.EFFECTIVE,
    });
    await insertTransaction(user, {
      description: 'Mercado B',
      date: '2026-11-20',
      status: TransactionStatus.EFFECTIVE,
    });
    await insertTransaction(user, { description: 'Mercado C', date: '2026-11-06', status: TransactionStatus.PENDING });
    await insertTransaction(user, {
      description: 'Mercado D',
      date: '2026-12-02',
      status: TransactionStatus.EFFECTIVE,
    });
    await insertTransaction(user, {
      description: 'Padaria E',
      date: '2026-11-07',
      status: TransactionStatus.EFFECTIVE,
    });

    const output = await list(user.userId, {
      search: 'mercado',
      status: TransactionStatus.EFFECTIVE,
      dateFrom: toDateOnly('2026-11-01'),
      dateTo: toDateOnly('2026-11-30'),
    });

    expect(descriptions(output.items)).toEqual(['Mercado A', 'Mercado B']);
    expect(output.total).toBe(2);
  });

  it('matches case-insensitively as a contains, not accent-insensitive, and ignores rows without description', async () => {
    const user = await createUserFixture();
    await insertTransaction(user, { description: 'Supermercado Pão de Açúcar' });
    await insertTransaction(user, { description: 'MERCADO livre' });
    await insertTransaction(user, { description: 'Café da manhã' });
    await insertTransaction(user, { description: null });

    expect(descriptions((await list(user.userId, { search: 'MeRcAdO' })).items)).toEqual([
      'MERCADO livre',
      'Supermercado Pão de Açúcar',
    ]);
    expect(descriptions((await list(user.userId, { search: 'pão' })).items)).toEqual(['Supermercado Pão de Açúcar']);
    expect(descriptions((await list(user.userId, { search: 'cafe' })).items)).toEqual([]);
    expect(descriptions((await list(user.userId, { search: 'Café' })).items)).toEqual(['Café da manhã']);
  });

  it.each([
    ['%', ['100% natural']],
    ['100%', ['100% natural']],
    ['_', ['a_b']],
    ['a_b', ['a_b']],
    ['\\', ['C:\\temp']],
    ['C:\\t', ['C:\\temp']],
  ])('treats %j literally instead of as a LIKE wildcard', async (search, expected) => {
    const user = await createUserFixture();
    for (const description of ['100% natural', '100 natural', 'a_b', 'axb', 'C:\\temp', 'C:/temp', 'sem curinga']) {
      await insertTransaction(user, { description });
    }

    const output = await list(user.userId, { search });

    expect(descriptions(output.items)).toEqual(expected);
    expect(output.total).toBe(expected.length);
  });

  it('excludes other users and soft-deleted rows', async () => {
    const user = await createUserFixture();
    const other = await createUserFixture();
    await insertTransaction(user, { description: 'Mercado meu' });
    await insertTransaction(user, { description: 'Mercado apagado', deletedAt: new Date('2026-12-05T00:00:00.000Z') });
    await insertTransaction(other, { description: 'Mercado alheio' });

    const output = await list(user.userId, { search: 'mercado' });

    expect(descriptions(output.items)).toEqual(['Mercado meu']);
    expect(output.total).toBe(1);
  });

  it('computes the summary over the same filtered set as the page, in both summary shapes', async () => {
    const user = await createUserFixture();
    await insertTransaction(user, {
      description: 'Mercado 1',
      type: TransactionType.EXPENSE,
      status: TransactionStatus.EFFECTIVE,
      amount: 1000,
    });
    await insertTransaction(user, {
      description: 'Mercado 2',
      type: TransactionType.EXPENSE,
      status: TransactionStatus.PENDING,
      amount: 300,
    });
    await insertTransaction(user, {
      description: 'Reembolso mercado',
      type: TransactionType.INCOME,
      status: TransactionStatus.EFFECTIVE,
      amount: 200,
      categoryId: user.incomeCategoryId,
    });
    await insertTransaction(user, {
      description: 'Padaria',
      type: TransactionType.EXPENSE,
      status: TransactionStatus.EFFECTIVE,
      amount: 5000,
    });

    const grouped = await list(user.userId, { search: 'mercado' });
    expect(grouped.total).toBe(3);
    expect(grouped.summary).toEqual({
      income: { pendingCents: 0, effectiveCents: 200, totalCents: 200 },
      expense: { pendingCents: 300, effectiveCents: 1000, totalCents: 1300 },
      balance: { pendingDeltaCents: -300, effectiveDeltaCents: -800, expectedBalanceCents: -1100 },
    });

    const expenseOnly = await list(user.userId, { search: 'mercado', type: TransactionType.EXPENSE });
    expect(expenseOnly.total).toBe(2);
    expect(expenseOnly.summary).toEqual({ pendingCents: 300, effectiveCents: 1000, totalCents: 1300 });

    const withoutMatches = await list(user.userId, { search: 'inexistente' });
    expect(withoutMatches.total).toBe(0);
    expect(withoutMatches.items).toEqual([]);
    expect(withoutMatches.summary).toEqual({
      income: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
      expense: { pendingCents: 0, effectiveCents: 0, totalCents: 0 },
      balance: { pendingDeltaCents: 0, effectiveDeltaCents: 0, expectedBalanceCents: 0 },
    });
  });

  async function createUserFixture(): Promise<UserFixture> {
    const userId = randomUUID();
    const templateId = randomUUID();
    const accountId = randomUUID();
    await dataSource!.query(
      `INSERT INTO "users" ("id", "email", "status", "credential_version") VALUES ($1, $2, $3, 1)`,
      [userId, `list-search-${userId}@example.com`, UserStatus.ACTIVE],
    );
    await dataSource!.query(
      `INSERT INTO "account_templates" ("id", "template_type", "owner_user_id", "name", "is_active")
       VALUES ($1, 'CUSTOM', $2, $3, true)`,
      [templateId, userId, `Template ${accountId}`],
    );
    await dataSource!.query(
      `INSERT INTO "accounts" (
         "id", "user_id", "template_id", "account_type", "name", "initial_balance_cents",
         "include_in_total", "is_archived", "is_default"
       ) VALUES ($1, $2, $3, $4, $5, 0, true, false, false)`,
      [accountId, userId, templateId, AccountType.BANK, `Conta ${accountId}`],
    );
    const expenseCategoryId = await insertCategory(userId, 'despesa', CategoryType.EXPENSE);
    const incomeCategoryId = await insertCategory(userId, 'receita', CategoryType.INCOME);

    return { userId, accountId, expenseCategoryId, incomeCategoryId };
  }

  async function insertCategory(userId: string, name: string, type: CategoryType): Promise<string> {
    const categoryId = randomUUID();
    await dataSource!.query(
      `INSERT INTO "categories" ("id", "user_id", "name", "display_name", "type", "is_system", "is_archived", "parent_id")
       VALUES ($1, $2, $3, $4, $5, false, false, NULL)`,
      [categoryId, userId, name, name, type],
    );
    return categoryId;
  }

  async function insertTransaction(
    user: UserFixture,
    params: {
      description: string | null;
      type?: TransactionType;
      status?: TransactionStatus;
      amount?: number;
      date?: string;
      categoryId?: string;
      deletedAt?: Date;
    },
  ): Promise<string> {
    const transactionId = randomUUID();
    const status = params.status ?? TransactionStatus.EFFECTIVE;
    await dataSource!.query(
      `INSERT INTO "transactions" (
         "id", "user_id", "account_id", "category_id", "type", "status", "amount_cents",
         "date", "effective_at", "description", "deleted_at"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        transactionId,
        user.userId,
        user.accountId,
        params.categoryId ?? user.expenseCategoryId,
        params.type ?? TransactionType.EXPENSE,
        status,
        params.amount ?? 100,
        params.date ?? '2026-11-15',
        status === TransactionStatus.EFFECTIVE ? new Date('2026-11-15T12:00:00.000Z') : null,
        params.description,
        params.deletedAt ?? null,
      ],
    );
    return transactionId;
  }
});
