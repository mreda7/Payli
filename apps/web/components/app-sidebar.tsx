import { Building2, CalendarCheck, LayoutDashboard, Users, type LucideIcon } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';

interface NavItem {
  label: string;
  icon: LucideIcon;
  /** Absent tant que la page n'existe pas (les routes sont typées). */
  href?: Route;
}

const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Tableau de bord', icon: LayoutDashboard, href: '/' },
  { label: 'Paie du mois', icon: CalendarCheck },
  { label: 'Salariés', icon: Users },
  { label: 'Entreprise', icon: Building2 },
];

export function AppSidebar() {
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
                      <span>{label}</span>
                    </SidebarMenuButton>
                  ) : (
                    <>
                      <SidebarMenuButton disabled>
                        <Icon />
                        <span>{label}</span>
                      </SidebarMenuButton>
                      <SidebarMenuBadge>Bientôt</SidebarMenuBadge>
                    </>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
