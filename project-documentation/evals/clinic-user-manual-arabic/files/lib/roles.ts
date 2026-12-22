export const ROLES = {
  ADMIN: { label: { ar: 'مدير العيادة', en: 'Clinic manager' } },
  RECEPTION: { label: { ar: 'موظف الاستقبال', en: 'Receptionist' } },
  DOCTOR: { label: { ar: 'الطبيب', en: 'Doctor' } },
} as const;

export type Role = keyof typeof ROLES;

// Which role may do what. Checked on the server in every action.
export const PERMISSIONS: Record<string, Role[]> = {
  'patients.create': ['ADMIN', 'RECEPTION'],
  'appointments.create': ['ADMIN', 'RECEPTION'],
  'appointments.confirm': ['ADMIN', 'RECEPTION'],
  'appointments.checkIn': ['RECEPTION'],
  'appointments.complete': ['DOCTOR'],
  'appointments.cancel': ['ADMIN', 'RECEPTION'],
  'appointments.noShow': ['RECEPTION'],
  'doctors.manage': ['ADMIN'],
  'users.manage': ['ADMIN'],
  'reports.view': ['ADMIN'],
};
