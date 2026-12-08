export const PLANS = {
  monthly: { label: 'Monthly', amountCents: 15000 },
  annual: { label: 'Annual', amountCents: 180000 },
} as const;
export type PlanId = keyof typeof PLANS;
