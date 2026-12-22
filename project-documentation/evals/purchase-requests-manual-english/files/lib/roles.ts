export const ROLES = {
  REQUESTER: 'Requester',
  DEPT_MANAGER: 'Department Manager',
  PURCHASING: 'Purchasing Officer',
} as const;
export type Role = keyof typeof ROLES;

export const CAN: Record<string, Role[]> = {
  'request.create': ['REQUESTER', 'DEPT_MANAGER'],
  'request.submit': ['REQUESTER', 'DEPT_MANAGER'],
  'request.authorize': ['DEPT_MANAGER'],
  'request.return': ['DEPT_MANAGER'],
  'request.reject': ['DEPT_MANAGER'],
  'request.order': ['PURCHASING'],
  'request.receive': ['PURCHASING', 'REQUESTER'],
  'vendors.manage': ['PURCHASING'],
};
