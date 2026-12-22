export const TRANSITIONS = {
  NEW: ['IN_PREP', 'CANCELLED'],
  IN_PREP: ['READY'],
  READY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
} as const;
