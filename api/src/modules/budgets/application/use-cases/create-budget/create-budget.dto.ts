export interface CreateBudgetUseCaseInput {
  userId: string;
  categoryId: string;
  yearMonth: string;
  limitCents: number;
}
