import {
  Building2,
  CalendarCheck,
  LayoutDashboard,
  Play,
  Settings,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Route } from 'next';

/** Keys of `nav.*` in `messages/fr.json`. */
export type NavKey = 'dashboard' | 'payroll' | 'employees' | 'company' | 'settings';
/** Keys of `shell.commands.actions.*` in `messages/fr.json`. */
export type ActionKey = 'runPayroll' | 'addEmployee';

export interface NavItem {
  key: NavKey;
  icon: LucideIcon;
  /** Absent until the page exists (typed routes): shown, disabled, marked "Bientôt". */
  href?: Route;
}

export interface ActionItem {
  key: ActionKey;
  icon: LucideIcon;
  href?: Route;
}

/** Main section of the side menu. */
export const MAIN_NAV: readonly NavItem[] = [
  { key: 'dashboard', icon: LayoutDashboard, href: '/' },
  { key: 'payroll', icon: CalendarCheck },
  { key: 'employees', icon: Users, href: '/employees' },
];

/** "Espace de travail" section of the side menu. */
export const WORKSPACE_NAV: readonly NavItem[] = [
  { key: 'company', icon: Building2 },
  { key: 'settings', icon: Settings },
];

/** Actions offered by the command menu, after the pages. */
export const ACTIONS: readonly ActionItem[] = [
  { key: 'runPayroll', icon: Play },
  { key: 'addEmployee', icon: UserPlus, href: '/employees/new' },
];

/** Page of the menu that matches the path: the deepest `href` that prefixes it. */
export function activeNavKey(pathname: string): NavKey | undefined {
  const matches = [...MAIN_NAV, ...WORKSPACE_NAV].filter(
    (item) =>
      item.href !== undefined &&
      (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)),
  );
  return matches.sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))[0]?.key;
}
