export const ROLES = {
  MANAGER: { ar: 'مدير الفرع' },
  CASHIER: { ar: 'الكاشير' },
  BAKER: { ar: 'الخباز' },
} as const;

export const CAN = {
  createOrder: ['MANAGER', 'CASHIER'],
  approveOrder: ['MANAGER', 'CASHIER'],
  cancelOrder: ['MANAGER', 'CASHIER'],
  startPrep: ['BAKER'],
  markReady: ['BAKER'],
  deliver: ['CASHIER'],
} as const;
