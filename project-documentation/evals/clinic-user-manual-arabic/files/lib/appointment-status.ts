export type AppointmentStatus = 'PENDING' | 'CONFIRMED' | 'ARRIVED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';

// Allowed moves. Anything else is rejected with errors.invalidTransition.
export const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ARRIVED', 'CANCELLED', 'NO_SHOW'],
  ARRIVED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

// A cancelled appointment needs a reason; cancelling is not possible less than 2 hours before the start.
export const CANCEL_MIN_HOURS_BEFORE = 2;
export const SLOT_MINUTES = 20;
