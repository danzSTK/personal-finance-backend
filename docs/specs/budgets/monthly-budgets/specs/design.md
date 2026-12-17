---
area: budgets
type: spec-design
status: current
related:
  - ./requirements.md
  - ./tasks.md
  - ./decisions.md
  - ../../../../database/schema.md
  - ../../../../database/migration-rollout.md
  - ../../../../database/review-guidelines.md
  - ../../../../architecture/module-boundaries.md
  - ../../../../categories/decisions/subcategories.md
---

# Design — Orçamentos Mensais, Pacing e Saldo Livre (`Safe-to-Spend`)

## 1. Arquitetura e Fronteiras Modulares (Acíclica, Zero `forwardRef`)

Seguindo `docs/architecture/module-boundaries.md` (§5 — padrão `FiscalNotesCoreModule`), o módulo `budgets` é dividido em dois módulos NestJS para permitir integração bidirecional sem dependência circular:

```mermaid
flowchart LR
  BudgetsCoreModule["BudgetsCoreModule\n(BudgetOrmEntity, BudgetRepository,\nBudgetCategoryLifecyclePort)"]
  CategoriesCoreModule["CategoriesCoreModule\n(UseCases com BudgetCategoryLifecyclePort\n+ CategoryBudgetLockQueryPort)"]
  BudgetsModule["BudgetsModule\n(BudgetsController, UseCases usando\nCategoryBudgetLockQueryPort,\nBudgetOverviewQueryRepository)"]
  ApiModule["ApiModule"]

  BudgetsCoreModule --> CategoriesCoreModule
  BudgetsCoreModule --> BudgetsModule
  CategoriesCoreModule --> BudgetsModule
  BudgetsModule --> ApiModule
```

- **`BudgetsCoreModule`** (`api/src/modules/budgets/budgets-core.module.ts`):
  - Importa apenas `TypeOrmModule.forFeature([BudgetOrmEntity])`.
  - Provê e exporta `IBudgetRepository` (`BudgetRepository`) e `BudgetCategoryLifecyclePort` (`BudgetCategoryLifecycleAdapter`).
  - **NÃO** importa `CategoriesCoreModule`, `AccountsCoreModule` nem `TransactionsModule`.
- **`CategoriesCoreModule`** (`api/src/modules/categories/categories-core.module.ts`):
  - Passa a importar `BudgetsCoreModule`.
  - Injeta `BudgetCategoryLifecyclePort` em `DeleteCategoryUseCase`, `DeleteCategoryWithMergeUseCase` e `UpdateCategoryUseCase`, executando todas as validações e movimentações dentro do mesmo `EntityManager` transacional.
  - Provê e exporta `CategoryBudgetLockQueryPort` (`CategoryBudgetLockQueryAdapter`) para encapsular consultas e aquisições de locks `FOR UPDATE` de categorias e pais sem expor `ICategoryRepository` para fora de `categories`.
- **`BudgetsModule`** (`api/src/modules/budgets/budgets.module.ts`):
  - Importa `BudgetsCoreModule` e `CategoriesCoreModule`.
  - Consome `CategoryBudgetLockQueryPort` em `CreateBudgetUseCase`, `UpdateBudgetUseCase` e `CopyBudgetsUseCase`, mantendo a camada de aplicação de `budgets` desacoplada de `categories/domain` e `categories/infrastructure`.
  - Expõe `BudgetsController`, todos os use cases de `budgets` e o repositório analítico `BudgetOverviewQueryRepository` (leitura CQRS sobre `budgets`, `categories`, `accounts` e `transactions` via `DataSource`, no mesmo padrão de `AccountBalanceRepository`).
  - Registrado em `ApiModule` (`api/src/app/api/api.module.ts`) e `BudgetOrmEntity` registrado em `ENTITIES` (`api/src/config/entities.ts`).
- **Sem cache Redis em `budgets` na V1** (DEC-005).

---

## 2. Catálogo Backend-Owned de Timezone (`users.timezone`)

### 2.1 Constantes e Helpers (`api/src/common/models/constants/user-timezone.constants.ts`)

O backend é a única fonte de verdade dos tokens IANA suportados:

```ts
export const DEFAULT_USER_TIMEZONE = 'America/Sao_Paulo' as const;

export const SUPPORTED_USER_TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Rio_Branco',
  'America/Noronha',
  'UTC',
  'Europe/Lisbon',
  'Europe/London',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Asia/Tokyo',
] as const;

export type SupportedUserTimezone = (typeof SUPPORTED_USER_TIMEZONES)[number];

export interface UserTimezoneOption {
  readonly value: SupportedUserTimezone;
  readonly label: string;
}

export const USER_TIMEZONE_CATALOG: ReadonlyArray<UserTimezoneOption> = [
  { value: 'America/Sao_Paulo', label: 'Brasília / São Paulo (UTC-3)' },
  { value: 'America/Manaus', label: 'Manaus / Amazonas (UTC-4)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco / Acre (UTC-5)' },
  { value: 'America/Noronha', label: 'Fernando de Noronha (UTC-2)' },
  { value: 'UTC', label: 'Tempo Universal Coordenado (UTC+0)' },
  { value: 'Europe/Lisbon', label: 'Lisboa / Portugal' },
  { value: 'Europe/London', label: 'Londres / Reino Unido' },
  { value: 'America/New_York', label: 'Nova York (EUA Leste)' },
  { value: 'America/Chicago', label: 'Chicago (EUA Central)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (EUA Oeste)' },
  { value: 'Asia/Tokyo', label: 'Tóquio / Japão' },
];
```

Helper puro `resolveSupportedUserTimezone(timezone?: string | null): SupportedUserTimezone`:
- Se `timezone` estiver presente em `SUPPORTED_USER_TIMEZONES`, retorna-o; caso contrário, faz fallback seguro para `DEFAULT_USER_TIMEZONE`.

### 2.2 Alterações no Módulo `users`

- `UserOrmEntity` (`api/src/modules/users/infrastructure/persistence/user-orm-entity.ts`):
  - Adicionar `@Check('CHK_users_timezone_format', \`"timezone" ~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+){0,2}$'\`)`.
  - Adicionar `@Column({ name: 'timezone', type: 'varchar', length: 64, nullable: false, default: DEFAULT_USER_TIMEZONE }) timezone!: string;`.
- `User` (`api/src/modules/users/domain/entities/user.entity.ts`):
  - Adicionar `timezone?: SupportedUserTimezone` em `UserProps` e getter `get timezone(): SupportedUserTimezone { return this.props.timezone ?? DEFAULT_USER_TIMEZONE; }` + incluir em `jsonObject`.
- `UserMapper` (`api/src/modules/users/infrastructure/mappers/user.mapper.ts`):
  - `toDomain`: `timezone: resolveSupportedUserTimezone(entity.timezone)`.
  - `toOrm`: `timezone: user.timezone`.
- `CachedUserRepository` (`api/src/modules/users/infrastructure/persistence/cached-user.repository.ts`):
  - Adicionar `timezone?: string` em `CachedUser`.
  - `serializeUser`: `timezone: user.timezone`.
  - `hydrateUser`: `timezone: resolveSupportedUserTimezone(cached.timezone)` (**garante retrocompatibilidade N/N+1 com payloads já presentes em `users:id:*` no Redis**).
- `UserProfileResponseDto` (`api/src/common/dto/user-profile.response.dto.ts`) e `UsersController.getMe` (`api/src/modules/users/presentation/http/users.controller.ts`):
  - Expor `timezone: string` (somente leitura) com descrição PT-BR no Swagger.

---

## 3. Modelo de Domínio e Motor Matemático (`api/src/modules/budgets/domain/`)

### 3.1 Estrutura de Pastas

```text
api/src/modules/budgets/
├── budgets-core.module.ts
├── budgets.module.ts
├── domain/
│   ├── entities/
│   │   └── budget.entity.ts
│   ├── enums/
│   │   ├── budget-copy-skip-reason.enum.ts
│   │   ├── budget-pacing-status.enum.ts
│   │   ├── budget-period-type.enum.ts
│   │   └── index.ts
│   ├── errors/
│   │   ├── invalid-budget.error.ts
│   │   └── index.ts
│   ├── repositories/
│   │   ├── budget.repository.interface.ts
│   │   └── budget-overview-query.repository.interface.ts
│   └── services/
│       ├── budget-calendar.calculator.ts
│       └── budget-pacing.calculator.ts
├── application/
│   ├── errors/
│   │   ├── budget-error-codes.constants.ts
│   │   ├── budget-already-exists.error.ts
│   │   ├── budget-category-archived.error.ts
│   │   ├── budget-category-ineligible.error.ts
│   │   ├── budget-category-not-found.error.ts
│   │   ├── budget-copy-same-month.error.ts
│   │   ├── budget-limit-below-subcategories-sum.error.ts
│   │   ├── budget-not-found.error.ts
│   │   ├── budget-parent-limit-exceeded.error.ts
│   │   └── index.ts
│   ├── ports/
│   │   ├── budget-category-lifecycle.port.ts
│   │   └── index.ts
│   └── use-cases/
│       ├── create-budget/
│       ├── update-budget/
│       ├── delete-budget/
│       ├── copy-budgets/
│       └── get-budgets-overview/
├── infrastructure/
│   ├── adapters/
│   │   └── budget-category-lifecycle.adapter.ts
│   ├── mappers/
│   │   └── budget.mapper.ts
│   └── persistence/
│       ├── model/
│       │   └── budget-orm.entity.ts
│       ├── budget.repository.ts
│       └── budget-overview-query.repository.ts
└── presentation/
    ├── dto/
    │   ├── create-budget.dto.ts
    │   ├── update-budget.dto.ts
    │   ├── copy-budgets.dto.ts
    │   ├── get-budgets-query.dto.ts
    │   ├── budget.response.dto.ts
    │   ├── budget-overview.response.dto.ts
    │   └── budget-copy-result.response.dto.ts
    └── http/
        └── budgets.controller.ts
```

### 3.2 Entidade `Budget` e Constantes

- Constantes em `api/src/common/models/constants/budget.constants.ts`:
  - `BUDGET_YEAR_MONTH_REGEX = /^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/;`
  - `BUDGET_LIMIT_CENTS_MIN = 1;`
  - `BUDGET_LIMIT_CENTS_MAX = Number.MAX_SAFE_INTEGER;`
  - `BUDGET_WARNING_THRESHOLD_PERCENT = 80n;`
  - `BUDGET_ACCELERATED_MIN_CONSUMED_PERCENT = 30n;`
  - `BUDGET_ACCELERATED_LEAD_PERCENT = 20n;`
- `Budget`:
  - Propriedades: `id`, `userId`, `categoryId`, `yearMonth`, `limitCents`, `createdAt`, `updatedAt`.
  - Métodos: `Budget.create(...)`, `Budget.reconstitute(...)`, `changeLimit(newLimitCents: number)`.
  - Valida `BUDGET_YEAR_MONTH_REGEX.test(yearMonth)` e `Number.isSafeInteger(limitCents) && limitCents >= 1 && limitCents <= Number.MAX_SAFE_INTEGER`, lançando `InvalidBudgetError` (`INVALID_BUDGET`) em caso de violação.

### 3.3 `BudgetCalendarCalculator` (Zero dependência de timezone local do servidor)

Função pura `resolveBudgetCalendar(input: { yearMonth?: string; timezone: SupportedUserTimezone; now?: Date })`:
1. Extrai `year`, `month`, `day` de `now` no fuso `timezone` usando `new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)`.
2. Constrói `referenceDate = "${refYear}-${refMonth}-${refDay}"` e `currentYearMonth = "${refYear}-${refMonth}"`.
3. `targetYearMonth = input.yearMonth ?? currentYearMonth`.
4. Extrai `(targetYear, targetMonth)` e calcula `daysInMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()`.
5. Constrói `monthStart = "${targetYearMonth}-01"` e `monthEnd = "${targetYearMonth}-${String(daysInMonth).padStart(2, '0')}"`.
6. Classifica `periodType`:
   - `targetYearMonth === currentYearMonth` → `BudgetPeriodType.CURRENT`, `dayOfMonth = Number(refDay)`, `remainingDays = daysInMonth - dayOfMonth + 1`;
   - `targetYearMonth < currentYearMonth` → `BudgetPeriodType.PAST`, `dayOfMonth = daysInMonth`, `remainingDays = 0`;
   - `targetYearMonth > currentYearMonth` → `BudgetPeriodType.FUTURE`, `dayOfMonth = 0`, `remainingDays = 0`.
7. Serializa `timeElapsedRatio = roundRatio4(dayOfMonth, daysInMonth)` (onde `roundRatio4(num, den) = Math.round((num / den) * 10000) / 10000`).

### 3.4 `BudgetPacingCalculator` (Aritmética Exata com `BigInt`)

Função pura `computeBudgetMetrics(input)`:
- Entradas: `limitCents`, `spentEffectiveCents`, `committedPendingCents`, `transactionCount`, `calendar` (`periodType`, `dayOfMonth`, `daysInMonth`, `remainingDays`).
- Cálculos:
  - `consumedTotalCents = spentEffectiveCents + committedPendingCents` (validado `Number.isSafeInteger`);
  - `remainingCents = Math.max(0, limitCents - consumedTotalCents)`;
  - `exceededCents = Math.max(0, consumedTotalCents - limitCents)`;
  - `consumedRatio = Math.round((consumedTotalCents / limitCents) * 10000) / 10000`;
  - `dailyAllowanceCents = periodType === CURRENT ? Math.floor(remainingCents / remainingDays) : null`;
  - `averageTicketCents = transactionCount > 0 ? Math.round(consumedTotalCents / transactionCount) : 0`;
  - `status`:
    ```ts
    const consumed = BigInt(consumedTotalCents);
    const limit = BigInt(limitCents);

    if (consumed > limit) return BudgetPacingStatus.EXCEEDED;
    if (consumed === limit) return BudgetPacingStatus.LIMIT_REACHED;

    if (consumed * 100n >= limit * 80n) {
      return BudgetPacingStatus.WARNING;
    }

    if (periodType === BudgetPeriodType.CURRENT) {
      const day = BigInt(dayOfMonth);
      const days = BigInt(daysInMonth);
      const reachedMinimumFloor = consumed * 100n >= limit * 30n;
      const reachedAcceleratedPace = consumed * days * 100n >= limit * (day * 100n + 20n * days);

      if (reachedMinimumFloor && reachedAcceleratedPace) {
        return BudgetPacingStatus.WARNING;
      }
    }

    return BudgetPacingStatus.ON_TRACK;
    ```

---

## 4. Schema PostgreSQL e Migration de Expand (`1789300000000-AddUserTimezoneAndBudgets.ts`)

> **Impacto em `docs/database/schema.md`:** atualizar obrigatoriamente na mesma tarefa da migration com a nova coluna `users.timezone`, a nova tabela `budgets`, suas constraints/índices, funções/triggers `validate_budget_integrity()` e `validate_category_budget_integrity()`, e nota em `Pontos de Atenção`.

### 4.1 Compatibilidade de Rollout (`DB-COMPAT-004`)

- `users.timezone` tem `NOT NULL DEFAULT 'America/Sao_Paulo'`:
  - Code N continua inserindo sem informar `timezone` (PostgreSQL preenche o default) e ignora a coluna no `SELECT`.
  - Code N+1 lê/escreve `timezone` e hidrata cache Redis antigo sem `timezone` com fallback `'America/Sao_Paulo'`.
- `CHK_users_timezone_format` é criada com `NOT VALID` (operação metadata-only em $O(1)$ sem full-table scan sob `ACCESS EXCLUSIVE` em `users` populada), protegendo imediatamente todos os novos `INSERT`/`UPDATE`. A validação das linhas pré-existentes (`ALTER TABLE "users" VALIDATE CONSTRAINT "CHK_users_timezone_format"` sob lock `SHARE UPDATE EXCLUSIVE`, sem bloquear leituras/escritas) fica registrada para transação/migration incremental posterior em `DB-COMPAT-004` (`docs/architecture/compatibility.md`).
- Tabela `budgets` e triggers são 100% aditivas:
  - Code N desconhece `budgets`; nenhum fluxo de Code N falha enquanto não houver linhas em `budgets`.
  - Caso haja rollback N+1 → N após criação de orçamentos, as constraints/triggers continuam íntegras no banco sem perda de dados; `down()` só é usado em downgrade controlado e limpa apenas se não houver risco (ou bloqueia se houver linhas em `budgets` — seguindo `migration-rollout` para evitar perda silenciosa de dados!).

### 4.2 DDL Completo da Migration (`up`)

1. **Coluna `users.timezone`:**
   ```sql
   ALTER TABLE "users"
     ADD COLUMN "timezone" varchar(64) NOT NULL DEFAULT 'America/Sao_Paulo';

   ALTER TABLE "users"
     ADD CONSTRAINT "CHK_users_timezone_format"
     CHECK ("timezone" ~ '^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+){0,2}$') NOT VALID;
   ```

2. **Tabela `budgets`:**
   ```sql
   CREATE TABLE "budgets" (
     "id" uuid NOT NULL DEFAULT gen_random_uuid(),
     "user_id" uuid NOT NULL,
     "category_id" uuid NOT NULL,
     "year_month" varchar(7) NOT NULL,
     "limit_cents" bigint NOT NULL,
     "created_at" timestamptz NOT NULL DEFAULT now(),
     "updated_at" timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT "PK_budgets" PRIMARY KEY ("id"),
     CONSTRAINT "FK_budgets_user"
       FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
     CONSTRAINT "FK_budgets_category"
       FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION,
     CONSTRAINT "UQ_budgets_user_category_month"
       UNIQUE ("user_id", "category_id", "year_month"),
     CONSTRAINT "CHK_budgets_limit_cents"
       CHECK ("limit_cents" > 0),
     CONSTRAINT "CHK_budgets_year_month"
       CHECK ("year_month" ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$')
   );

   CREATE INDEX "idx_budgets_user_month"
     ON "budgets" ("user_id", "year_month");

   CREATE INDEX "idx_budgets_category_user_month"
     ON "budgets" ("category_id", "user_id", "year_month");

   CREATE TRIGGER "trg_budgets_updated_at"
     BEFORE UPDATE ON "budgets"
     FOR EACH ROW
     EXECUTE FUNCTION "set_updated_at"();
   ```
   *(Reutiliza a função já existente `set_updated_at()` — não cria função duplicada.)*

3. **Trigger 1 — `validate_budget_integrity()` em `budgets`:**
   ```sql
   CREATE OR REPLACE FUNCTION "validate_budget_integrity"()
   RETURNS TRIGGER
   LANGUAGE plpgsql
   AS $$
   DECLARE
     v_initial_parent_id uuid;
     v_category RECORD;
     v_parent_limit bigint;
     v_children_sum bigint;
   BEGIN
     SELECT parent_id
     INTO v_initial_parent_id
     FROM "categories"
     WHERE id = NEW.category_id;

     IF NOT FOUND THEN
       RAISE EXCEPTION 'Budget category not found';
     END IF;

     -- Lock determinístico em ordem crescente de UUID (evita deadlock e serializa write-skew na família)
     IF v_initial_parent_id IS NOT NULL THEN
       PERFORM id
       FROM "categories"
       WHERE id IN (NEW.category_id, v_initial_parent_id)
       ORDER BY id ASC
       FOR UPDATE;
     ELSE
       PERFORM id
       FROM "categories"
       WHERE id = NEW.category_id
       FOR UPDATE;
     END IF;

     SELECT id, user_id, type, is_system, is_archived, parent_id
     INTO v_category
     FROM "categories"
     WHERE id = NEW.category_id;

     -- Se parent_id mudou concorrentemente antes do lock, garantir lock do parent atual
     IF v_category.parent_id IS DISTINCT FROM v_initial_parent_id AND v_category.parent_id IS NOT NULL THEN
       PERFORM id
       FROM "categories"
       WHERE id = v_category.parent_id
       FOR UPDATE;
     END IF;

     IF v_category.user_id <> NEW.user_id THEN
       RAISE EXCEPTION 'Budget category must belong to the same user';
     END IF;

     IF v_category.type <> 'EXPENSE' OR v_category.is_system = true THEN
       RAISE EXCEPTION 'Budgets are only allowed for user-managed EXPENSE categories';
     END IF;

     IF v_category.is_archived = true THEN
       RAISE EXCEPTION 'Cannot create or update a budget for an archived category';
     END IF;

     IF v_category.parent_id IS NULL THEN
       -- Categoria raiz: soma de filhas orçadas no mesmo mês não pode exceder NEW.limit_cents
       SELECT COALESCE(SUM(b.limit_cents), 0)::bigint
       INTO v_children_sum
       FROM "budgets" b
       INNER JOIN "categories" c ON c.id = b.category_id
       WHERE b.user_id = NEW.user_id
         AND b.year_month = NEW.year_month
         AND c.parent_id = NEW.category_id
         AND b.id <> NEW.id;

       IF v_children_sum > NEW.limit_cents THEN
         RAISE EXCEPTION 'Parent budget limit (%) cannot be lower than sum of subcategory budgets (%)',
           NEW.limit_cents, v_children_sum;
       END IF;
     ELSE
       -- Subcategoria: se a Pai tiver orçamento no mesmo mês, soma(irmãs + NEW) <= parentLimit
       SELECT b.limit_cents
       INTO v_parent_limit
       FROM "budgets" b
       WHERE b.user_id = NEW.user_id
         AND b.category_id = v_category.parent_id
         AND b.year_month = NEW.year_month;

       IF FOUND THEN
         SELECT COALESCE(SUM(b.limit_cents), 0)::bigint
         INTO v_children_sum
         FROM "budgets" b
         INNER JOIN "categories" c ON c.id = b.category_id
         WHERE b.user_id = NEW.user_id
           AND b.year_month = NEW.year_month
           AND c.parent_id = v_category.parent_id
           AND b.id <> NEW.id;

         IF (v_children_sum + NEW.limit_cents) > v_parent_limit THEN
           RAISE EXCEPTION 'Sum of subcategory budgets (%) exceeds parent budget limit (%)',
             (v_children_sum + NEW.limit_cents), v_parent_limit;
         END IF;
       END IF;
     END IF;

     RETURN NEW;
   END;
   $$;

   CREATE TRIGGER "trg_budgets_validate_integrity"
     BEFORE INSERT OR UPDATE OF "user_id", "category_id", "year_month", "limit_cents"
     ON "budgets"
     FOR EACH ROW
     EXECUTE FUNCTION "validate_budget_integrity"();
   ```

4. **Trigger 2 — `validate_category_budget_integrity()` em `categories`:**
   ```sql
   CREATE OR REPLACE FUNCTION "validate_category_budget_integrity"()
   RETURNS TRIGGER
   LANGUAGE plpgsql
   AS $$
   DECLARE
     v_conflict RECORD;
   BEGIN
     IF (
       NEW.user_id IS DISTINCT FROM OLD.user_id OR
       NEW.type IS DISTINCT FROM OLD.type OR
       NEW.is_system IS DISTINCT FROM OLD.is_system
     ) THEN
       IF EXISTS (SELECT 1 FROM "budgets" WHERE category_id = NEW.id)
          AND (NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.type <> 'EXPENSE' OR NEW.is_system = true) THEN
         RAISE EXCEPTION 'Cannot change user_id, type or is_system of a category that has budgets';
       END IF;
     END IF;

     IF NEW.parent_id IS NOT NULL AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
       PERFORM id
       FROM "categories"
       WHERE id = NEW.parent_id
       FOR UPDATE;

       SELECT
         b_parent.year_month,
         b_parent.limit_cents AS parent_limit_cents,
         (COALESCE(SUM(b_child.limit_cents), 0) + b_moved.limit_cents)::bigint AS projected_children_sum_cents
       INTO v_conflict
       FROM "budgets" b_moved
       INNER JOIN "budgets" b_parent
         ON b_parent.user_id = NEW.user_id
        AND b_parent.category_id = NEW.parent_id
        AND b_parent.year_month = b_moved.year_month
       LEFT JOIN "categories" c_child
         ON c_child.user_id = NEW.user_id
        AND c_child.parent_id = NEW.parent_id
        AND c_child.id <> NEW.id
       LEFT JOIN "budgets" b_child
         ON b_child.user_id = NEW.user_id
        AND b_child.category_id = c_child.id
        AND b_child.year_month = b_moved.year_month
       WHERE b_moved.user_id = NEW.user_id
         AND b_moved.category_id = NEW.id
       GROUP BY b_parent.year_month, b_parent.limit_cents, b_moved.limit_cents
       HAVING (COALESCE(SUM(b_child.limit_cents), 0) + b_moved.limit_cents) > b_parent.limit_cents
       LIMIT 1;

       IF FOUND THEN
         RAISE EXCEPTION 'Moving category under parent exceeds parent budget limit in % (% > %)',
           v_conflict.year_month, v_conflict.projected_children_sum_cents, v_conflict.parent_limit_cents;
       END IF;
     END IF;

     RETURN NEW;
   END;
   $$;

   CREATE TRIGGER "trg_categories_validate_budget_integrity"
     BEFORE UPDATE OF "user_id", "type", "is_system", "parent_id"
     ON "categories"
     FOR EACH ROW
     EXECUTE FUNCTION "validate_category_budget_integrity"();
   ```

5. **Reversão segura (`down`):**
   - Verifica `SELECT COUNT(*)::int FROM "budgets"`; se `> 0`, lança erro explícito impedindo destruição silenciosa de dados (em produção, rollback é apenas de código).
   - Remove triggers, funções, índices, tabela `budgets`, `CHK_users_timezone_format` e coluna `users.timezone`.

---

## 5. Protocolo Determinístico de Concorrência (`FOR UPDATE` sem Deadlock)

Para eliminar tanto **write-skew** (sob `READ COMMITTED`) quanto **deadlocks** por inversão de lock:

> **Regra de Ouro:** Toda transação que modifica `budgets` ou muda `categories.parent_id` / executa merge de categorias **SEMPRE** adquire locks `FOR UPDATE` em `categories` em **ordem crescente de UUID (`ORDER BY id ASC`)** **ANTES** de ler/gravar `budgets`.

| Fluxo | Linhas de `categories` travadas com `FOR UPDATE` (ordenadas por `id ASC`) |
| --- | --- |
| `POST /budgets` | `[categoryId]` (se raiz) ou `[categoryId, parentId]` (se subcategoria) |
| `PATCH /budgets/:id` | `[budget.categoryId]` (se raiz) ou `[budget.categoryId, parentId]` (se subcategoria) |
| `POST /budgets/copy` | Conjunto único de todos os `categoryId` e respectivos `parentId` presentes nos orçamentos de `sourceYearMonth` e `targetYearMonth`, ordenados por `id ASC` |
| `DELETE /categories/:id` | `[categoryId]` (já existente) |
| `POST /categories/:id/delete-with-merge` | `[sourceId, targetId]` e, se `target.parentId !== null`, trava `[sourceId, targetId, target.parentId]` em ordem crescente |
| `PATCH /categories/:id` (`parentId` alterado) | `[categoryId, newParentId]` (já existente via `findByIdsAndUserIdForUpdate`) |

*(Observação no merge: como `target.parentId` só é conhecido após ler `target`, ler `target.parentId` antes de adquirir o lock único de `[sourceId, targetId, targetParentId]` ou revalidar se `target.parentId` mudou após lock garante aquisição em 1 única query ordenada `ORDER BY id ASC FOR UPDATE`!)*

---

## 6. Consultas Analíticas de `BudgetOverviewQueryRepository`

Para entregar `GET /budgets?yearMonth=YYYY-MM` em tempo real sem cache Redis e aproveitando os índices existentes (`idx_budgets_user_month`, `idx_transactions_user_date_id`, `idx_transactions_user_status_date`, `idx_transactions_category_date`):

1. **Query 1 — Orçamentos do mês + projeção mínima da categoria (e pai):**
   ```sql
   SELECT
     b."id" AS "budget_id",
     b."category_id",
     b."year_month",
     b."limit_cents",
     b."created_at",
     b."updated_at",
     c."display_name" AS "category_display_name",
     c."color_token" AS "category_color_token",
     c."icon_key" AS "category_icon_key",
     c."is_archived" AS "category_is_archived",
     c."sort_order" AS "category_sort_order",
     c."parent_id" AS "parent_id",
     p."display_name" AS "parent_display_name",
     p."color_token" AS "parent_color_token",
     p."icon_key" AS "parent_icon_key",
     p."is_archived" AS "parent_is_archived"
   FROM "budgets" b
   INNER JOIN "categories" c
     ON c."id" = b."category_id"
    AND c."user_id" = b."user_id"
   LEFT JOIN "categories" p
     ON p."id" = c."parent_id"
    AND p."user_id" = b."user_id"
   WHERE b."user_id" = $1
     AND b."year_month" = $2
   ORDER BY c."sort_order" ASC, c."display_name" ASC, b."created_at" ASC
   ```

2. **Query 2 — Consumo mensal de despesas (`EXPENSE`, `deleted_at IS NULL`, todas as contas) mapeado por categoria + pai:**
   Executada somente se Query 1 retornar ao menos 1 orçamento (se `items` estiver vazio, pula esta query!):
   ```sql
   SELECT
     tx."category_id" AS "category_id",
     c."parent_id" AS "parent_id",
     COALESCE(SUM(CASE WHEN tx."status" = 'EFFECTIVE' THEN tx."amount_cents" ELSE 0 END), 0)::bigint AS "spent_effective_cents",
     COALESCE(SUM(CASE WHEN tx."status" = 'PENDING' THEN tx."amount_cents" ELSE 0 END), 0)::bigint AS "committed_pending_cents",
     COUNT(*)::int AS "transaction_count"
   FROM "transactions" tx
   INNER JOIN "categories" c
     ON c."id" = tx."category_id"
    AND c."user_id" = tx."user_id"
   WHERE tx."user_id" = $1
     AND tx."deleted_at" IS NULL
     AND tx."type" = 'EXPENSE'
     AND tx."status" IN ('EFFECTIVE', 'PENDING')
     AND tx."date" >= $2::date
     AND tx."date" <= $3::date
     AND (tx."category_id" = ANY($4::uuid[]) OR c."parent_id" = ANY($5::uuid[]))
   GROUP BY tx."category_id", c."parent_id"
   ```
   *(Onde `$4` = todos os `category_id` orçados e `$5` = todos os `category_id` das categorias raiz orçadas. Isso traz em uma única passagem tanto o consumo direto de cada categoria/subcategoria quanto o consumo de todas as subcategorias — ativas, arquivadas ou sem orçamento — de cada Pai orçada!)*

3. **Query 3A (`periodType === 'CURRENT'`) — Saldos `EFFECTIVE` (Operacional vs. Reserva) + `PENDING` operacionais (`date <= monthEnd`):**
   - Reaproveita exatamente a mesma lógica SQL de `AccountBalanceRepository` para saldos `EFFECTIVE`, segregando `account_type IN ('BANK', 'CASH')` (`operational_balance_cents`) e `account_type = 'INVESTMENT'` (`reserve_balance_cents`), filtrando `is_archived = false AND include_in_total = true`.
   - Em paralelo (ou CTE na mesma query), calcula sobre contas operacionais elegíveis (`account_type IN ('BANK', 'CASH')`, `is_archived = false`, `include_in_total = true`):
     - `pending_expenses_cents`: `SUM(amount_cents)` para `type = 'EXPENSE' AND status = 'PENDING' AND deleted_at IS NULL AND date <= $monthEnd`;
     - `pending_income_cents`: `SUM(amount_cents)` para `type = 'INCOME' AND status = 'PENDING' AND deleted_at IS NULL AND date <= $monthEnd`.

4. **Query 3B (`periodType === 'FUTURE'`) — `PENDING` operacionais estritamente dentro de `[monthStart, monthEnd]`:**
   - Mesmo filtro de contas operacionais ativas (`BANK`/`CASH`, `include_in_total = true`), somando `EXPENSE` `PENDING` (`pending_expenses_cents`) e `INCOME` `PENDING` (`pending_income_cents`) com `deleted_at IS NULL AND date >= $monthStart AND date <= $monthEnd`.

5. **Query 3C (`periodType === 'PAST'`):**
   - Nenhuma query extra em `accounts`! Todo o resumo histórico é derivado diretamente dos envelopes de topo (`E_top`) e itens já calculados nas Queries 1 e 2.

Todos os retornos `bigint` (`string` do driver `pg`) passam por `toSafeCents(value)` validando `Number.isSafeInteger(cents)` (hoje o helper compartilhado `common/utils/safe-cents.util.ts`, que lança `AggregateAmountOutOfRangeError` no estouro; ver spec `transactions/amount-limits`).

---

## 7. Porta de Lifecycle `BudgetCategoryLifecyclePort`

Definida em `api/src/modules/budgets/application/ports/budget-category-lifecycle.port.ts` (classe abstrata como token DI, seguindo o padrão `CategoryHierarchyQueryPort`):

```ts
export interface BudgetHierarchyConflictDetail {
  yearMonth: string;
  parentCategoryId: string;
  parentLimitCents: number;
  projectedChildrenSumCents: number;
}

export abstract class BudgetCategoryLifecyclePort {
  abstract countByCategoryId(
    categoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<number>;

  abstract findTargetParentIdForLock(
    targetCategoryId: string,
    userId: string,
    options: Required<IRepositoryOptions>,
  ): Promise<string | null>;

  abstract validateAndMoveBudgetsForMerge(
    input: {
      userId: string;
      sourceCategoryId: string;
      targetCategoryId: string;
      targetParentId: string | null;
    },
    options: Required<IRepositoryOptions>,
  ): Promise<
    | { ok: true; movedCount: number }
    | { ok: false; reason: 'SAME_MONTH_CONFLICT'; conflictingYearMonths: string[] }
    | { ok: false; reason: 'HIERARCHY_LIMIT_EXCEEDED'; conflicts: BudgetHierarchyConflictDetail[] }
  >;

  abstract validateMoveParentForBudgets(
    input: {
      userId: string;
      categoryId: string;
      newParentId: string;
    },
    options: Required<IRepositoryOptions>,
  ): Promise<
    | { ok: true }
    | { ok: false; conflicts: BudgetHierarchyConflictDetail[] }
  >;
}
```

Integração nos 3 casos de uso de `categories`:
- **`DeleteCategoryUseCase`:** após verificar `hasAnyChildren` e `hasTransactions`, chama `countByCategoryId`. Se `> 0`, lança `CategoryHasBudgetsError` (`409`, `CATEGORY_HAS_BUDGETS`, `details: { budgetsCount }`).
- **`DeleteCategoryWithMergeUseCase`:** trava `[sourceId, targetId, targetParentId?]` via `findByIdsAndUserIdForUpdate` em ordem determinística; após validações de categoria e antes de deletar `source`, chama `validateAndMoveBudgetsForMerge`:
  - `SAME_MONTH_CONFLICT` → `CategoryMergeBudgetConflictError` (`409`, `CATEGORY_MERGE_BUDGET_CONFLICT`, `details: { conflictingYearMonths }`);
  - `HIERARCHY_LIMIT_EXCEEDED` → `CategoryMergeBudgetLimitExceededError` (`409`, `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED`, `details: { conflicts }`).
  - `ok: true` → orçamentos já foram movidos atomicamente no `manager`; prossegue com `moveTransactionsToCategory` e `delete(source)`.
- **`UpdateCategoryUseCase`:** quando `isChangingParent && targetParentId !== null`, após validar elegibilidade de `newParent` e antes de `save(category)`, chama `validateMoveParentForBudgets`:
  - `ok: false` → `CategoryMoveBudgetLimitExceededError` (`409`, `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED`, `details: { conflicts }`).

---

## 8. Contrato HTTP, Discriminadores e OpenAPI (PT-BR Detalhado)

### 8.1 Novos Discriminadores em `RESPONSE_OBJECT_TYPES` (`api/src/common/models/constants/response-object.constants.ts`)

- `BUDGET_ITEM: 'budget.item'`
- `BUDGET_OVERVIEW: 'budget.overview'`
- `BUDGET_SUMMARY_CURRENT: 'budget.summary.current'`
- `BUDGET_SUMMARY_PAST: 'budget.summary.past'`
- `BUDGET_SUMMARY_FUTURE: 'budget.summary.future'`
- `BUDGET_COPY_RESULT: 'budget.copy_result'`

### 8.2 Endpoints

> **Requisito de Documentação Swagger:** TODOS os DTOs (request, query, response e objetos aninhados) devem possuir `@ApiProperty` / `@ApiPropertyOptional` com `description` didática em PT-BR explicando a semântica exata do campo, unidade (`centavos`), regra de cálculo e exemplos realistas.

#### 1. `GET /budgets?yearMonth=YYYY-MM` (`200 OK`)
- Query param opcional `yearMonth` (`^[1-9][0-9]{3}-(0[1-9]|1[0-2])$`); se omitido, usa o mês corrente em `user.timezone`.
- Resposta (`BudgetOverviewResponseDto`):
  ```json
  {
    "object": "budget.overview",
    "yearMonth": "2026-12",
    "periodType": "CURRENT",
    "calendar": {
      "timezone": "America/Sao_Paulo",
      "referenceDate": "2026-12-03",
      "daysInMonth": 31,
      "dayOfMonth": 3,
      "remainingDays": 29,
      "timeElapsedRatio": 0.0968
    },
    "summary": {
      "object": "budget.summary.current",
      "operationalBalanceCents": 150000,
      "reserveBalanceCents": 20000,
      "totalBudgetedCents": 70000,
      "pendingExpensesCents": 20000,
      "unspentBudgetsCents": 62000,
      "committedTotalCents": 82000,
      "safeToSpendCents": 68000,
      "pendingIncomeCents": 40000,
      "projectedSafeToSpendCents": 108000
    },
    "items": [
      {
        "object": "budget.item",
        "id": "uuid-budget-alimentacao",
        "categoryId": "uuid-cat-alimentacao",
        "yearMonth": "2026-12",
        "limitCents": 50000,
        "spentEffectiveCents": 12000,
        "committedPendingCents": 8000,
        "consumedTotalCents": 20000,
        "remainingCents": 30000,
        "exceededCents": 0,
        "consumedRatio": 0.4,
        "status": "WARNING",
        "dailyAllowanceCents": 1034,
        "transactionCount": 4,
        "averageTicketCents": 5000,
        "subcategoriesAllocatedCents": 5000,
        "subcategoriesUnallocatedCents": 45000,
        "category": {
          "id": "uuid-cat-alimentacao",
          "displayName": "Alimentação",
          "colorToken": "ORANGE",
          "iconKey": "UTENSILS",
          "isArchived": false,
          "parent": null
        },
        "subcategories": [
          {
            "object": "budget.item",
            "id": "uuid-budget-energeticos",
            "categoryId": "uuid-cat-energeticos",
            "yearMonth": "2026-12",
            "limitCents": 5000,
            "spentEffectiveCents": 3000,
            "committedPendingCents": 0,
            "consumedTotalCents": 3000,
            "remainingCents": 2000,
            "exceededCents": 0,
            "consumedRatio": 0.6,
            "status": "WARNING",
            "dailyAllowanceCents": 68,
            "transactionCount": 3,
            "averageTicketCents": 1000,
            "subcategoriesAllocatedCents": null,
            "subcategoriesUnallocatedCents": null,
            "category": {
              "id": "uuid-cat-energeticos",
              "displayName": "Energéticos",
              "colorToken": "AMBER",
              "iconKey": "ZAP",
              "isArchived": false,
              "parent": {
                "id": "uuid-cat-alimentacao",
                "displayName": "Alimentação",
                "colorToken": "ORANGE",
                "iconKey": "UTENSILS",
                "isArchived": false
              }
            },
            "subcategories": [],
            "createdAt": "2026-12-01T12:00:00.000Z",
            "updatedAt": "2026-12-01T12:00:00.000Z"
          }
        ],
        "createdAt": "2026-12-01T12:00:00.000Z",
        "updatedAt": "2026-12-01T12:00:00.000Z"
      }
    ]
  }
  ```
- Resumo quando `periodType === 'PAST'`:
  ```json
  {
    "object": "budget.summary.past",
    "totalBudgetedCents": 70000,
    "totalSpentEffectiveCents": 65000,
    "totalCommittedPendingCents": 0,
    "totalConsumedCents": 65000,
    "totalRemainingCents": 8000,
    "totalExceededCents": 3000,
    "netVarianceCents": 5000,
    "budgetsCount": 3,
    "exceededBudgetsCount": 1
  }
  ```
- Resumo quando `periodType === 'FUTURE'`:
  ```json
  {
    "object": "budget.summary.future",
    "totalBudgetedCents": 70000,
    "unspentBudgetsCents": 62000,
    "pendingExpensesCents": 20000,
    "plannedOutflowCents": 82000,
    "pendingIncomeCents": 350000,
    "plannedBalanceCents": 268000
  }
  ```

#### 2. `POST /budgets` (`201 Created`)
- Body (`CreateBudgetDto`): `{ categoryId: uuid, yearMonth: 'YYYY-MM', limitCents: int > 0 }`.
- Resposta (`BudgetResponseDto`): `{ object: 'budget.item', id, categoryId, yearMonth, limitCents, createdAt, updatedAt }`.
- Nota: `POST /budgets` e `PATCH /budgets/:id` retornam o recurso gravado (`BudgetResponseDto`) de forma enxuta e rápida; para atualizar o painel analítico completo, o frontend chama `GET /budgets?yearMonth=...` (ou invalida query `['budgets', yearMonth]`).

#### 3. `PATCH /budgets/:id` (`200 OK`)
- Param `:id` (`ParseUUIDPipe`).
- Body (`UpdateBudgetDto`): `{ limitCents: int > 0 }`.
- Resposta (`BudgetResponseDto`): `{ object: 'budget.item', id, categoryId, yearMonth, limitCents, createdAt, updatedAt }`.

#### 4. `DELETE /budgets/:id` (`204 No Content`)
- Param `:id` (`ParseUUIDPipe`).
- Permite excluir orçamento de categoria ativa ou arquivada e de qualquer competência.

#### 5. `POST /budgets/copy` (`200 OK`)
- Body (`CopyBudgetsDto`): `{ sourceYearMonth: 'YYYY-MM', targetYearMonth: 'YYYY-MM' }`.
- Resposta (`BudgetCopyResultResponseDto`):
  ```json
  {
    "object": "budget.copy_result",
    "sourceYearMonth": "2026-12",
    "targetYearMonth": "2027-01",
    "copiedCount": 3,
    "skippedCount": 2,
    "skippedExistingCount": 1,
    "skippedArchivedCount": 0,
    "skippedConflictCount": 1,
    "copied": [
      {
        "id": "uuid-novo-orcamento",
        "categoryId": "uuid-cat",
        "categoryDisplayName": "Alimentação",
        "yearMonth": "2027-01",
        "limitCents": 50000
      }
    ],
    "skipped": [
      {
        "categoryId": "uuid-cat-mercado",
        "categoryDisplayName": "Mercado",
        "limitCents": 40000,
        "reason": "PARENT_LIMIT_EXCEEDED",
        "message": "A soma das subcategorias ultrapassaria o limite da categoria pai no mês de destino."
      }
    ]
  }
  ```
  Valores de `reason` (`BudgetCopySkipReason`):
  - `ALREADY_EXISTS`
  - `ARCHIVED_CATEGORY`
  - `PARENT_LIMIT_EXCEEDED`
  - `LIMIT_BELOW_SUBCATEGORIES_SUM`

#### 6. `GET /users/me` (Evolução Aditiva)
- Adiciona `timezone: "America/Sao_Paulo"` ao `UserProfileResponseDto` e ao schema Swagger de `GET /users/me`.

---

## 9. Catálogo de Erros (`PlatformErrors` + `AppExceptionFilter`)

### Novos códigos em `BudgetErrorCodes` (`api/src/modules/budgets/application/errors/budget-error-codes.constants.ts`)

| Código | HTTP Status | Quando ocorre |
| --- | --- | --- |
| `INVALID_BUDGET` | `400` | `yearMonth` ou `limitCents` viola invariante de domínio |
| `BUDGET_COPY_SAME_MONTH` | `400` | `sourceYearMonth === targetYearMonth` em `POST /budgets/copy` |
| `BUDGET_NOT_FOUND` | `404` | Orçamento inexistente ou pertencente a outro usuário |
| `BUDGET_CATEGORY_NOT_FOUND` | `404` | `categoryId` inexistente ou pertencente a outro usuário |
| `BUDGET_ALREADY_EXISTS` | `409` | Já existe orçamento para `(userId, categoryId, yearMonth)` |
| `BUDGET_CATEGORY_INELIGIBLE` | `409` | Categoria não é `EXPENSE` gerenciável (`INCOME`, `INVESTMENT`, `TRANSFER`, `ADJUSTMENT`, `isSystem = true`) |
| `BUDGET_CATEGORY_ARCHIVED` | `409` | Tentativa de criar (`POST`) ou editar (`PATCH`) orçamento em categoria arquivada |
| `BUDGET_PARENT_LIMIT_EXCEEDED` | `409` | Criar/aumentar orçamento de subcategoria excederia o `limitCents` da Categoria Pai no mesmo mês |
| `BUDGET_LIMIT_BELOW_SUBCATEGORIES_SUM` | `409` | Criar/reduzir orçamento de Categoria Pai para valor abaixo da soma das subcategorias orçadas no mesmo mês |

### Novos códigos em `CategoryErrorCodes` (`api/src/modules/categories/application/errors/category-error-codes.constants.ts`)

| Código | HTTP Status | Quando ocorre |
| --- | --- | --- |
| `CATEGORY_HAS_BUDGETS` | `409` | `DELETE /categories/:id` bloqueado porque existem orçamentos vinculados |
| `CATEGORY_MERGE_BUDGET_CONFLICT` | `409` | `delete-with-merge` bloqueado porque `origem` e `destino` já possuem orçamento em ao menos um `yearMonth` em comum |
| `CATEGORY_MERGE_BUDGET_LIMIT_EXCEEDED` | `409` | `delete-with-merge` bloqueado porque mover orçamento de `origem` para `destino` violaria `sum(childrenLimits) <= parentLimit` (Caso A ou Caso B) |
| `CATEGORY_MOVE_BUDGET_LIMIT_EXCEEDED` | `409` | `PATCH /categories/:id` (mudança de `parentId`) bloqueado porque excederia o limite do novo Pai em algum `yearMonth` |

Todos os 13 códigos serão registrados em `ERROR_STATUS_BY_CODE` no `AppExceptionFilter` (`api/src/common/filters/app-exception.filter.ts`).

---

## 10. Estratégia de Testes (`test-suite-governance`)

1. **Testes Unitários (`*.spec.ts`):**
   - `budget.entity.spec.ts`: criação, `changeLimit`, validação de `yearMonth` (incluindo rejeição de `0000-01` e `2026-13`) e `limitCents` (`0`, negativo, não inteiro, `> MAX_SAFE_INTEGER`).
   - `budget-calendar.calculator.spec.ts`: virada de mês às 21:30 BRT (`America/Sao_Paulo` vs `UTC`), anos bissextos (`2024-02` vs `2026-02`), último dia do mês (`remainingDays = 1`), `PAST` (`dayOfMonth = daysInMonth`, `timeElapsedRatio = 1`), `FUTURE` (`dayOfMonth = 0`, `timeElapsedRatio = 0`).
   - `budget-pacing.calculator.spec.ts`: todos os 4 estados, precedência (`EXCEEDED > LIMIT_REACHED > WARNING > ON_TRACK`), conta fixa 100% no dia 1 (`LIMIT_REACHED`), fronteira exata `0.1 + 0.2` (dia 3 de 30 com 30% → `WARNING`), piso 29% vs 30%, 79.99% vs 80%, `dailyAllowanceCents` (`floor`) e `averageTicketCents` (`round`), valores grandes próximos de `MAX_SAFE_INTEGER` (sem overflow no `BigInt`).
   - Use cases de `budgets` (`create`, `update`, `delete`, `copy`, `get-budgets-overview`) cobrindo todos os fluxos, erros, envelopes de topo sem dupla contagem e a tabela completa de 6 passos do `Safe-to-Spend`.
   - Use cases de `categories` (`delete`, `delete-with-merge` Casos A/B/C, `update` mudança de `parentId`) com `BudgetCategoryLifecyclePort`.
   - `user-timezone.constants.spec.ts`, `user.mapper.spec.ts`, `cached-user.repository.spec.ts` (hidratação sem `timezone` no cache antigo).

2. **Testes E2E HTTP (`api/test/budgets.e2e-spec.ts` — sem infraestrutura externa, mocks de repositório/guard no padrão `categories.e2e-spec.ts`):**
   - Validação de contrato HTTP, status codes (`200`, `201`, `204`, `400`, `404`, `409`), DTOs, `ValidationPipe`, discriminadores `object`, erros `PlatformErrors` no `AppExceptionFilter` e `timezone` em `GET /users/me`.

3. **Teste de Integração Real com PostgreSQL 16 (`api/test/budgets-postgres.integration-spec.ts`):**
   - **Bloco A (DDL, Constraints e Triggers SQL diretas):**
     - `users.timezone` default `'America/Sao_Paulo'` e `CHK_users_timezone_format` (`NOT VALID` após `1789300000000`, rejeição imediata de `INSERT`/`UPDATE` inválidos com `23514` e validação posterior via `VALIDATE CONSTRAINT` promovendo `convalidated = true`);
     - `CHK_budgets_limit_cents`, `CHK_budgets_year_month` (incluindo rejeição de `0000-01`), `UQ_budgets_user_category_month`;
     - `FK_budgets_category` (`ON DELETE NO ACTION`): `DELETE FROM categories` bloqueado com `23503`, mas `DELETE FROM users` apaga tudo em cascata com sucesso;
     - Triggers `trg_budgets_validate_integrity` e `trg_categories_validate_budget_integrity` (cross-user, non-`EXPENSE`, `is_system`, `is_archived`, `sum(children) > parent` na inserção de filha, redução de pai, merge Caso A/B e mudança de `categories.parent_id`).
   - **Bloco B (Fluxos Reais de Use Cases + SQL Analítico):**
     - Cenário completo da tabela de 6 passos do `Safe-to-Spend` com transações reais em `BANK`, `CASH`, `INVESTMENT`, `CREDIT_CARD` e `deleted_at`;
     - Agregação da Pai somando filhas ativas, arquivadas e sem orçamento;
     - Competências `CURRENT`, `PAST` e `FUTURE` (incluindo `PENDING` futuro e atrasado);
     - `POST /budgets/copy` com pais, filhas, arquivadas, existentes e conflitos hierárquicos;
     - Lifecycle integrado real de `categories` (`archive`, `delete`, `delete-with-merge` Casos A/B/C, `update` `parentId`).
   - **Bloco C (Concorrência Real):**
     - `Promise.all` disparando dois `CreateBudgetUseCase` simultâneos para duas subcategorias irmãs somando acima do teto da Pai → garante exatamente 1 sucesso e 1 rejeição `409` (`BUDGET_PARENT_LIMIT_EXCEEDED`), zero write-skew e zero deadlock.
   - Registrar a nova suíte em `docs/tests/integration/budgets-postgres.md` e `docs/tests/README.md` (conforme `test-suite-governance`).

---

## 11. Impacto na Documentação Viva (Obrigatório na Entrega)

- `docs/database/schema.md` — atualizar tabela `users` (`timezone`), adicionar tabela `budgets`, índices, funções/triggers e `Pontos de Atenção`.
- `docs/budgets/README.md` e `docs/budgets/decisions/monthly-budgets.md` — consolidar **todas** as decisões (1–12), todas as fórmulas matemáticas, prova de precisão `BigInt`, regras de arredondamento, ressalva de `CREDIT_CARD` e tabela de exemplos passo a passo do `Safe-to-Spend`.
- `docs/categories/decisions/subcategories.md` (ou `categories.md`) — documentar as 4 regras de lifecycle entre `categories` e `budgets` (arquivamento, delete simples, merge Casos A/B/C e movimentação de `parentId`).
- `docs/integrations/budgets/README.md` + guias por endpoint (com payload completo e glossário didático de cada campo em PT-BR) e atualizar `docs/integrations/users/get-me.md` com `timezone`.
- `docs/tests/integration/budgets-postgres.md` e `docs/tests/README.md`.
- `docs/architecture/module-boundaries.md` — incluir `BudgetsCoreModule` / `BudgetsModule` no mapa de dependências acíclicas.
