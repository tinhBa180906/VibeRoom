import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';
export type TooltipAlign = 'start' | 'center' | 'end';

export interface TooltipProps {
  content: string;
  children: React.ReactNode;
  side?: TooltipSide;
  align?: TooltipAlign;
  sideOffset?: number;
  className?: string;
}

const VIEWPORT_PADDING_PX = 12;

function computeSafeTooltipPosition(params: {
  triggerRect: DOMRect;
  tooltipRect: DOMRect;
  viewportWidth: number;
  viewportHeight: number;
  preferredSide: TooltipSide;
  align: TooltipAlign;
  sideOffset: number;
}): { left: number; top: number } {
  const {
    triggerRect,
    tooltipRect,
    viewportWidth,
    viewportHeight,
    preferredSide,
    align,
    sideOffset,
  } = params;

  const pad = VIEWPORT_PADDING_PX;
  const spaceAbove = triggerRect.top;
  const spaceBelow = viewportHeight - triggerRect.bottom;
  const spaceLeft = triggerRect.left;
  const spaceRight = viewportWidth - triggerRect.right;

  // 1. Resolve collision-free side (Auto-flip)
  let resolvedSide: TooltipSide = preferredSide;
  if (
    preferredSide === 'top' &&
    spaceAbove < tooltipRect.height + sideOffset + pad &&
    spaceBelow > spaceAbove
  ) {
    resolvedSide = 'bottom';
  } else if (
    preferredSide === 'bottom' &&
    spaceBelow < tooltipRect.height + sideOffset + pad &&
    spaceAbove > spaceBelow
  ) {
    resolvedSide = 'top';
  } else if (
    preferredSide === 'left' &&
    spaceLeft < tooltipRect.width + sideOffset + pad &&
    spaceRight > spaceLeft
  ) {
    resolvedSide = 'right';
  } else if (
    preferredSide === 'right' &&
    spaceRight < tooltipRect.width + sideOffset + pad &&
    spaceLeft > spaceRight
  ) {
    resolvedSide = 'left';
  }

  // 2. Compute raw coordinates for resolvedSide + align
  let rawLeft: number;
  let rawTop: number;

  if (resolvedSide === 'top' || resolvedSide === 'bottom') {
    if (align === 'start') {
      rawLeft = triggerRect.left;
    } else if (align === 'end') {
      rawLeft = triggerRect.right - tooltipRect.width;
    } else {
      rawLeft = triggerRect.left + triggerRect.width / 2 - tooltipRect.width / 2;
    }

    rawTop =
      resolvedSide === 'top'
        ? triggerRect.top - tooltipRect.height - sideOffset
        : triggerRect.bottom + sideOffset;
  } else {
    rawLeft =
      resolvedSide === 'left'
        ? triggerRect.left - tooltipRect.width - sideOffset
        : triggerRect.right + sideOffset;

    if (align === 'start') {
      rawTop = triggerRect.top;
    } else if (align === 'end') {
      rawTop = triggerRect.bottom - tooltipRect.height;
    } else {
      rawTop = triggerRect.top + triggerRect.height / 2 - tooltipRect.height / 2;
    }
  }

  // 3. Strict horizontal & vertical clamping (>= 12px from every viewport edge)
  const maxLeft = Math.max(pad, viewportWidth - tooltipRect.width - pad);
  const maxTop = Math.max(pad, viewportHeight - tooltipRect.height - pad);

  return {
    left: Math.round(Math.min(Math.max(pad, rawLeft), maxLeft)),
    top: Math.round(Math.min(Math.max(pad, rawTop), maxTop)),
  };
}

export function Tooltip({
  content,
  children,
  side = 'top',
  align = 'center',
  sideOffset = 8,
  className,
}: TooltipProps) {
  const triggerRef = React.useRef<HTMLDivElement | null>(null);
  const tooltipRef = React.useRef<HTMLDivElement | null>(null);
  const [portalBody, setPortalBody] = React.useState<HTMLElement | null>(null);

  const openFromTarget = (target: HTMLElement) => {
    const body = target.ownerDocument?.body ?? document.body;
    setPortalBody(body);
  };

  const closeTooltip = React.useCallback(() => {
    setPortalBody(null);
  }, []);

  // Measure and clamp synchronously before browser paint (zero flicker, works in main window & PiP)
  React.useLayoutEffect(() => {
    if (!portalBody || !content) return;
    const triggerEl = triggerRef.current;
    const tooltipEl = tooltipRef.current;
    if (!triggerEl || !tooltipEl) return;

    const ownerDoc = triggerEl.ownerDocument;
    const ownerWin = ownerDoc.defaultView ?? window;

    const updatePosition = () => {
      const triggerRect = triggerEl.getBoundingClientRect();
      // Hide if trigger became detached or invisible (0x0)
      if (triggerRect.width === 0 && triggerRect.height === 0) {
        closeTooltip();
        return;
      }

      const maxAllowedWidth = Math.max(140, ownerWin.innerWidth - VIEWPORT_PADDING_PX * 2);
      tooltipEl.style.maxWidth = `${maxAllowedWidth}px`;

      const tooltipRect = tooltipEl.getBoundingClientRect();
      const { left, top } = computeSafeTooltipPosition({
        triggerRect,
        tooltipRect,
        viewportWidth: ownerWin.innerWidth,
        viewportHeight: ownerWin.innerHeight,
        preferredSide: side,
        align,
        sideOffset,
      });

      tooltipEl.style.left = `${left}px`;
      tooltipEl.style.top = `${top}px`;
      tooltipEl.style.opacity = '1';
      tooltipEl.style.transform = 'translate3d(0, 0, 0) scale(1)';
    };

    updatePosition();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTooltip();
    };

    ownerWin.addEventListener('resize', updatePosition);
    ownerWin.addEventListener('scroll', closeTooltip, true);
    ownerWin.addEventListener('keydown', handleKeyDown);

    return () => {
      ownerWin.removeEventListener('resize', updatePosition);
      ownerWin.removeEventListener('scroll', closeTooltip, true);
      ownerWin.removeEventListener('keydown', handleKeyDown);
    };
  }, [portalBody, content, side, align, sideOffset, closeTooltip]);

  return (
    <div
      ref={triggerRef}
      onPointerEnter={(e) => openFromTarget(e.currentTarget)}
      onPointerLeave={closeTooltip}
      onFocus={(e) => openFromTarget(e.currentTarget)}
      onBlur={closeTooltip}
      className={cn('relative inline-flex', className)}
    >
      {children}

      {portalBody &&
        content.trim().length > 0 &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
              opacity: 0,
              transform: 'translate3d(0, 2px, 0) scale(0.97)',
            }}
            className="pointer-events-none z-[120] truncate whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#10111a]/92 px-2.5 py-1.5 text-[11.5px] font-medium leading-none text-white/95 shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-[opacity,transform] duration-150"
          >
            {content}
          </div>,
          portalBody,
        )}
    </div>
  );
}
