import {
  Building2,
  CalendarCheck,
  LayoutDashboard,
  LogOut,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { signOut } from '@/app/(auth)/actions';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';

interface NavItem {
  label: 'dashboard' | 'payroll' | 'employees' | 'company';
  icon: LucideIcon;
  /** Absent tant que la page n'existe pas (les routes sont typées). */
  href?: Route;
}

const NAV_ITEMS: readonly NavItem[] = [
  { label: 'dashboard', icon: LayoutDashboard, href: '/' },
  { label: 'payroll', icon: CalendarCheck },
  { label: 'employees', icon: Users },
  { label: 'company', icon: Building2 },
];

export async function AppSidebar() {
  const t = await getTranslations('nav');
  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-3 text-lg font-semibold">Payli</SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map(({ label, icon: Icon, href }) => (
                <SidebarMenuItem key={label}>
                  {href ? (
                    <SidebarMenuButton render={<Link href={href} />}>
                      <Icon />
                      <span>{t(label)}</span>
                    </SidebarMenuButton>
                  ) : (
                    <>
                      <SidebarMenuButton disabled>
                        <Icon />
                        <span>{t(label)}</span>
                      </SidebarMenuButton>
                      <SidebarMenuBadge>{t('soon')}</SidebarMenuBadge>
                    </>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        {/* A form posting to the Server Action: works before hydration, without JavaScript. */}
        <form action={signOut}>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton type="submit">
                <LogOut />
                <span>{t('signOut')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </form>
      </SidebarFooter>
    </Sidebar>
  );
}
