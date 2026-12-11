import { useEffect } from 'react';

/**
 * Synchronizes `--app-height` and `--app-offset-top` CSS variables with the browser's
 * real VisualViewport so mobile Chrome/Safari address bars, OEM notches, and soft
 * keyboards never push the top chat header off-screen.
 */
export function useMobileViewport() {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const root = document.documentElement;
    let rafId: number | null = null;

    const syncViewport = () => {
      const vv = window.visualViewport;
      const height = vv ? Math.round(vv.height) : window.innerHeight;
      const offsetTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

      if (height > 0) {
        root.style.setProperty('--app-height', `${height}px`);
      }
      root.style.setProperty('--app-offset-top', `${offsetTop}px`);

      // Keep the layout viewport pinned at scrollY=0 so Chrome never scrolls the header off-screen
      if (window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncViewport();
      });
    };

    syncViewport();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', scheduleSync);
    vv?.addEventListener('scroll', scheduleSync);
    window.addEventListener('resize', scheduleSync);
    window.addEventListener('orientationchange', scheduleSync);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      vv?.removeEventListener('resize', scheduleSync);
      vv?.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('orientationchange', scheduleSync);
    };
  }, []);
}
