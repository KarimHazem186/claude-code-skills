import type { Role } from './roles';

export const NAV: { key: string; href: string; roles: Role[] }[] = [
  { key: 'nav.today', href: '/today', roles: ['ADMIN', 'RECEPTION', 'DOCTOR'] },
  { key: 'nav.appointments', href: '/appointments', roles: ['ADMIN', 'RECEPTION'] },
  { key: 'nav.patients', href: '/patients', roles: ['ADMIN', 'RECEPTION', 'DOCTOR'] },
  { key: 'nav.doctors', href: '/doctors', roles: ['ADMIN'] },
  { key: 'nav.reports', href: '/reports', roles: ['ADMIN'] },
  { key: 'nav.users', href: '/users', roles: ['ADMIN'] },
];
