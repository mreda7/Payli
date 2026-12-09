'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** Where a guarded exit was heading: an in-app path, or the previous history entry. */
type LeaveTarget = { kind: 'link'; href: string } | { kind: 'back' };

/**
 * While `isDirty`, every way out of the page asks first: in-app links (side menu, breadcrumb,
 * Back and Cancel), browser Back, and closing or reloading the tab. Nothing typed is stored to
 * survive the exit: the NIR and the salary never reach browser storage.
 */
export function useLeaveGuard(isDirty: boolean) {
  const router = useRouter();
  const [target, setTarget] = useState<LeaveTarget | null>(null);
  const hasExtraEntry = useRef(false);
  const isDirtyRef = useRef(isDirty);

  // A Back while the form is clean consumes the extra entry with no guard listening: forget it,
  // so the next dirty period pushes a new one before Back can leave the page.
  useEffect(() => {
    const onPopState = () => {
      if (!isDirtyRef.current) hasExtraEntry.current = false;
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  useEffect(() => {
    isDirtyRef.current = isDirty;
    if (!isDirty) return;
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank') return;
      if (link.origin !== window.location.origin || link.pathname === window.location.pathname) {
        return;
      }
      // Captured before Next's own handler: the link does not navigate.
      event.preventDefault();
      event.stopPropagation();
      setTarget({ kind: 'link', href: `${link.pathname}${link.search}` });
    };
    // An extra entry for this page: browser Back lands on it, and the guard puts it back.
    const keepPage = () => {
      window.history.pushState(window.history.state, '', window.location.href);
    };
    const onPopState = () => {
      keepPage();
      setTarget({ kind: 'back' });
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    if (!hasExtraEntry.current) {
      keepPage();
      hasExtraEntry.current = true;
    }
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isDirty]);

  return {
    isAsking: target !== null,
    stay: () => {
      setTarget(null);
    },
    leave: () => {
      setTarget(null);
      if (target?.kind === 'link') router.push(target.href);
      // Skips the extra entry, then the page itself.
      else window.history.go(-2);
    },
  };
}
