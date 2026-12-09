import { BUDGET_LIMIT_CENTS_MAX, BUDGET_LIMIT_CENTS_MIN, BUDGET_YEAR_MONTH_REGEX } from '@/common/models/constants';
import { InvalidBudgetError } from '@/modules/budgets/domain/errors';

export interface BudgetProps {
  userId: string;
  categoryId: string;
  yearMonth: string;
  limitCents: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateBudgetProps {
  userId: string;
  categoryId: string;
  yearMonth: string;
  limitCents: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export class Budget {
  private constructor(
    private readonly props: BudgetProps,
    public readonly id: string,
  ) {}

  get userId(): string {
    return this.props.userId;
  }

  get categoryId(): string {
    return this.props.categoryId;
  }

  get yearMonth(): string {
    return this.props.yearMonth;
  }

  get limitCents(): number {
    return this.props.limitCents;
  }

  get createdAt(): Date {
    return new Date(this.props.createdAt);
  }

  get updatedAt(): Date {
    return new Date(this.props.updatedAt);
  }

  static create(props: CreateBudgetProps, id: string): Budget {
    const now = new Date();
    const budgetProps: BudgetProps = {
      userId: props.userId,
      categoryId: props.categoryId,
      yearMonth: props.yearMonth,
      limitCents: props.limitCents,
      createdAt: props.createdAt ?? now,
      updatedAt: props.updatedAt ?? now,
    };

    Budget.validateProps(budgetProps, id);

    return new Budget(budgetProps, id);
  }

  static reconstitute(props: BudgetProps, id: string): Budget {
    Budget.validateProps(props, id);

    return new Budget(props, id);
  }

  changeLimit(newLimitCents: number): void {
    Budget.validateLimitCents(newLimitCents);

    this.props.limitCents = newLimitCents;
    this.props.updatedAt = new Date();
  }

  private static validateProps(props: BudgetProps, id: string): void {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new InvalidBudgetError('Budget id must not be empty.');
    }

    if (typeof props.userId !== 'string' || props.userId.trim() === '') {
      throw new InvalidBudgetError('Budget userId must not be empty.');
    }

    if (typeof props.categoryId !== 'string' || props.categoryId.trim() === '') {
      throw new InvalidBudgetError('Budget categoryId must not be empty.');
    }

    Budget.validateYearMonth(props.yearMonth);
    Budget.validateLimitCents(props.limitCents);
  }

  private static validateYearMonth(yearMonth: string): void {
    if (typeof yearMonth !== 'string' || !BUDGET_YEAR_MONTH_REGEX.test(yearMonth)) {
      throw new InvalidBudgetError('Budget yearMonth must be a valid YYYY-MM string between 1000-01 and 9999-12.');
    }
  }

  private static validateLimitCents(limitCents: number): void {
    if (
      !Number.isSafeInteger(limitCents) ||
      limitCents < BUDGET_LIMIT_CENTS_MIN ||
      limitCents > BUDGET_LIMIT_CENTS_MAX
    ) {
      throw new InvalidBudgetError(
        `Budget limitCents must be a safe integer between ${BUDGET_LIMIT_CENTS_MIN} and ${BUDGET_LIMIT_CENTS_MAX}.`,
      );
    }
  }
}
