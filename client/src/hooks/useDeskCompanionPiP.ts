import { useCallback, useEffect, useRef, useState } from 'react';

export interface DocumentPictureInPictureOptions {
  width?: number;
  height?: number;
  disallowReturnToOpener?: boolean;
  preferInitialWindowPlacement?: boolean;
}

export interface DocumentPictureInPictureApi extends EventTarget {
  readonly window: Window | null;
  requestWindow(options?: DocumentPictureInPictureOptions): Promise<Window>;
}

declare global {
  interface Window {
    readonly documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

function copyStylesToPiPWindow(sourceDoc: Document, targetDoc: Document): void {
  targetDoc.documentElement.className = sourceDoc.documentElement.className;
  targetDoc.documentElement.style.colorScheme = 'dark';

  // Copy font & external <link> tags with resolved absolute hrefs
  const links = sourceDoc.head.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"], link[rel="preconnect"]',
  );
  links.forEach((link) => {
    const cloned = targetDoc.createElement('link');
    cloned.rel = link.rel;
    cloned.href = link.href;
    if (link.crossOrigin) cloned.crossOrigin = link.crossOrigin;
    targetDoc.head.appendChild(cloned);
  });

  // Copy all accessible CSS rules (handles Vite dev <style> + @import tokens + Tailwind)
  for (const sheet of Array.from(sourceDoc.styleSheets)) {
    try {
      const cssText = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      if (cssText.trim().length > 0) {
        const styleEl = targetDoc.createElement('style');
        styleEl.textContent = cssText;
        targetDoc.head.appendChild(styleEl);
      }
    } catch {
      // Cross-origin stylesheet (e.g. Google Fonts) — already linked via <link rel="stylesheet">
      if (sheet.href) {
        const fallbackLink = targetDoc.createElement('link');
        fallbackLink.rel = 'stylesheet';
        fallbackLink.href = sheet.href;
        targetDoc.head.appendChild(fallbackLink);
      }
    }
  }
}

export interface UseDeskCompanionPiPResult {
  isSupported: boolean;
  isOpen: boolean;
  pipContainer: HTMLElement | null;
  openCompanion: () => Promise<void>;
  closeCompanion: () => void;
  toggleCompanion: () => Promise<void>;
}

export function useDeskCompanionPiP(): UseDeskCompanionPiPResult {
  const isSupported =
    typeof window !== 'undefined' &&
    'documentPictureInPicture' in window &&
    Boolean(window.documentPictureInPicture);

  const pipWindowRef = useRef<Window | null>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);

  const closeCompanion = useCallback(() => {
    const win = pipWindowRef.current;
    pipWindowRef.current = null;
    setPipContainer(null);
    if (win && !win.closed) {
      win.close();
    }
  }, []);

  const openCompanion = useCallback(async () => {
    if (!isSupported || !window.documentPictureInPicture) return;

    const existing = pipWindowRef.current;
    if (existing && !existing.closed) {
      existing.focus();
      return;
    }

    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 408,
        height: 228,
      });

      pipWin.document.title = 'VibeRoom — Desk Companion';
      copyStylesToPiPWindow(document, pipWin.document);

      pipWin.document.body.style.margin = '0';
      pipWin.document.body.style.backgroundColor = '#08080c';
      pipWin.document.body.style.overflow = 'hidden';
      pipWin.document.body.className =
        'm-0 p-0 bg-[#08080c] text-white overflow-hidden select-none antialiased';

      const mountRoot = pipWin.document.createElement('div');
      mountRoot.id = 'viberoom-pip-root';
      mountRoot.className = 'h-screen w-screen overflow-hidden';
      pipWin.document.body.innerHTML = '';
      pipWin.document.body.appendChild(mountRoot);

      const handlePageHide = () => {
        if (pipWindowRef.current === pipWin) {
          pipWindowRef.current = null;
          setPipContainer(null);
        }
      };

      pipWin.addEventListener('pagehide', handlePageHide, { once: true });
      pipWindowRef.current = pipWin;
      setPipContainer(mountRoot);
    } catch {
      // Ignore user gesture cancellation or browser refusal gracefully
    }
  }, [isSupported]);

  const toggleCompanion = useCallback(async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      closeCompanion();
      return;
    }
    await openCompanion();
  }, [closeCompanion, openCompanion]);

  // Automatically close Document PiP window when leaving RoomPage
  useEffect(() => {
    return () => {
      const win = pipWindowRef.current;
      pipWindowRef.current = null;
      if (win && !win.closed) {
        win.close();
      }
    };
  }, []);

  return {
    isSupported,
    isOpen: Boolean(pipContainer),
    pipContainer,
    openCompanion,
    closeCompanion,
    toggleCompanion,
  };
}
