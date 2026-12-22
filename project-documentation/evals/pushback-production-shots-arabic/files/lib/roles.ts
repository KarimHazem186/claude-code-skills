export const ROLES = {
  OWNER: { ar: 'المالك' },
  ORDERS_STAFF: { ar: 'موظف الطلبات' },
  STOCK_STAFF: { ar: 'موظف المخزن' },
} as const;

export const CAN = {
  'orders.view': ['OWNER', 'ORDERS_STAFF'],
  'orders.updateStatus': ['OWNER', 'ORDERS_STAFF'],
  'orders.refund': ['OWNER'],
  'stock.adjust': ['OWNER', 'STOCK_STAFF'],
  'users.manage': ['OWNER'],
  'settings.edit': ['OWNER'],
} as const;
