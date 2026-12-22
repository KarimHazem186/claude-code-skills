export type Status = 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'AUTHORIZED' | 'REJECTED' | 'ORDERED' | 'RECEIVED';

export const TRANSITIONS: Record<Status, Status[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['AUTHORIZED', 'RETURNED', 'REJECTED'],
  RETURNED: ['SUBMITTED'],
  AUTHORIZED: ['ORDERED'],
  ORDERED: ['RECEIVED'],
  REJECTED: [],
  RECEIVED: [],
};

// A manager cannot authorize their own request; it goes to the finance director outside the app.
export const SELF_AUTHORIZE_BLOCKED = true;
