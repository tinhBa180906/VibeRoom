import { PointerEventHandler, useCallback, useEffect, useRef } from 'react';

export interface LiquidSheenHandlers<T extends HTMLElement> {
  onPointerMove: PointerEventHandler<T>;
  onPointerLeave: PointerEventHandler<T>;
}

/**
 * Pointer-reactive specular sheen for `.liquid-sheen-surface` elements.
 * Writes CSS custom properties directly on the element inside a single
 * requestAnimationFrame per frame — zero React state, zero re-renders.
 * Ignores touch / pen input so no sticky highlight remains after a tap.
 */
export function useLiquidSheen<T extends HTMLElement = HTMLDivElement>(
  enabled = true,
): LiquidSheenHandlers<T> {
  const frameRef = useRef<number | null>(null);
  const pendingRef = useRef<{ el: T; x: number; y: number } | null>(null);

  const cancelFrame = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    pendingRef.current = null;
  }, []);

  useEffect(() => cancelFrame, [cancelFrame]);

  const onPointerMove = useCallback<PointerEventHandler<T>>(
    (event) => {
      if (!enabled || event.pointerType !== 'mouse') return;

      const el = event.currentTarget;
      const rect = el.getBoundingClientRect();
      pendingRef.current = {
        el,
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };

      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        const pending = pendingRef.current;
        if (!pending) return;
        pending.el.style.setProperty('--sheen-x', `${pending.x}px`);
        pending.el.style.setProperty('--sheen-y', `${pending.y}px`);
        pending.el.style.setProperty('--sheen-opacity', '1');
      });
    },
    [enabled],
  );

  const onPointerLeave = useCallback<PointerEventHandler<T>>(
    (event) => {
      cancelFrame();
      event.currentTarget.style.setProperty('--sheen-opacity', '0');
    },
    [cancelFrame],
  );

  return { onPointerMove, onPointerLeave };
}
