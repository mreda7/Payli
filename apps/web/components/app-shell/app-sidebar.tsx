'use client';

import { LogOut, PanelLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';

import { signOut } from '@/app/(auth)/actions';
import {
  activeNavKey,
  MAIN_NAV,
  WORKSPACE_NAV,
  type NavItem,
} from '@/components/app-shell/nav-items';
import { Kbd } from '@/components/ui/kbd';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { isTypingTarget } from '@/lib/keyboard';

export interface AppSidebarProps {
  /** Legal name of the company; null while the onboarding has not set it. */
  companyName: string | null;
  /** Rendered above the collapse button, such as the API status. */
  footer?: ReactNode;
}

const itemClass =
  'h-8 gap-3 px-2.5 text-md text-muted-foreground data-active:text-foreground data-active:[&_svg]:text-primary';

/** Side menu: company, main pages, workspace pages; collapses to icons with `[`. */
export function AppSidebar({ companyName, footer }: AppSidebarProps) {
  const t = useTranslations('nav');
  const tShell = useTranslations('shell.sidebar');
  const pathname = usePathname();
  const active = activeNavKey(pathname);
  const { state, toggleSidebar } = useSidebar();
  const name = companyName ?? tShell('product');

  // `[` collapses or expands the menu, as on the mockup, except while typing.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== '[' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      toggleSidebar();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleSidebar]);

  function renderItem({ key, icon: Icon, href }: NavItem) {
    const label = t(key);
    return (
      <SidebarMenuItem key={key}>
        {href ? (
          <SidebarMenuButton
            render={<Link href={href} aria-current={active === key ? 'page' : undefined} />}
            isActive={active === key}
            tooltip={label}
            className={itemClass}
          >
            <Icon />
            <span>{label}</span>
          </SidebarMenuButton>
        ) : (
          <>
            <SidebarMenuButton disabled className={itemClass}>
              <Icon />
              <span>{label}</span>
            </SidebarMenuButton>
            <SidebarMenuBadge className="font-normal text-muted-foreground">
              {t('soon')}
            </SidebarMenuBadge>
          </>
        )}
      </SidebarMenuItem>
    );
  }

  return (
    <Sidebar collapsible="icon">
      {/* The whole menu is one landmark: company, pages, collapse and log-out. */}
      <nav aria-label={tShell('label')} className="flex min-h-0 flex-1 flex-col">
        <SidebarHeader className="p-3">
          <SidebarMenu>
            <SidebarMenuItem>
              <div className="flex items-center gap-2.5 rounded-md p-1 group-data-[collapsible=icon]:p-0">
                <span
                  className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground"
                  aria-hidden="true"
                >
                  {name.charAt(0).toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate text-sm font-medium tracking-tight">{name}</span>
                  <span className="text-xs text-muted-foreground">{tShell('product')}</span>
                </span>
              </div>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent className="gap-4 px-1">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">{MAIN_NAV.map(renderItem)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel className="font-normal text-muted-foreground">
              {tShell('workspace')}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">{WORKSPACE_NAV.map(renderItem)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="gap-1 px-3 pb-3">
          {footer ? (
            <div className="px-2 pb-2 group-data-[collapsible=icon]:hidden">{footer}</div>
          ) : null}
          <SidebarMenu className="gap-0.5">
            <SidebarMenuItem className="hidden md:block">
              <SidebarMenuButton
                type="button"
                className={itemClass}
                aria-expanded={state === 'expanded'}
                aria-keyshortcuts="["
                tooltip={state === 'expanded' ? tShell('collapse') : tShell('expand')}
                onClick={toggleSidebar}
              >
                <PanelLeft />
                <span>{state === 'expanded' ? tShell('collapse') : tShell('expand')}</span>
                <Kbd className="ml-auto group-data-[collapsible=icon]:hidden">[</Kbd>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              {/* A form posting to the Server Action: works before hydration, without JavaScript. */}
              <form action={signOut}>
                <SidebarMenuButton type="submit" tooltip={t('signOut')} className={itemClass}>
                  <LogOut />
                  <span>{t('signOut')}</span>
                </SidebarMenuButton>
              </form>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </nav>
    </Sidebar>
  );
}
