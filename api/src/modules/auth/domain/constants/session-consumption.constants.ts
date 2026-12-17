export const SessionConsumptionResult = {
  CONSUMED: 'CONSUMED',
  REPLAYED: 'REPLAYED',
  NOT_FOUND: 'NOT_FOUND',
} as const;

export type SessionConsumptionResult = (typeof SessionConsumptionResult)[keyof typeof SessionConsumptionResult];
