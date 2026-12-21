import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Checks whether point `p` lies inside triangle (a, b, c) using barycentric sign areas.
 * Used as a pointer safe triangle so diagonal hover toward nested submenus never closes the parent.
 */
export function isPointInTriangle(p: Point2D, a: Point2D, b: Point2D, c: Point2D): boolean {
  const sign = (p1: Point2D, p2: Point2D, p3: Point2D): number =>
    (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);

  const d1 = sign(p, a, b);
  const d2 = sign(p, b, c);
  const d3 = sign(p, c, a);

  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Hook that determines whether the pointer is traveling diagonally from a parent item
 * toward an open submenu panel.
 */
export function useSafeTriangle(
  submenuRect: DOMRect | null,
  side: 'left' | 'right' = 'right'
) {
  const lastPointerRef = useRef<Point2D | null>(null);

  const recordPointer = useCallback((e: React.MouseEvent | PointerEvent) => {
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const isHeadingToSubmenu = useCallback(
    (nextPoint: Point2D): boolean => {
      const origin = lastPointerRef.current;
      if (!origin || !submenuRect) return false;
      const edgeX = side === 'right' ? submenuRect.left : submenuRect.right;
      const topCorner: Point2D = { x: edgeX, y: submenuRect.top - 8 };
      const bottomCorner: Point2D = { x: edgeX, y: submenuRect.bottom + 8 };
      return isPointInTriangle(nextPoint, origin, topCorner, bottomCorner);
    },
    [submenuRect, side]
  );

  return { recordPointer, isHeadingToSubmenu };
}

/**
 * Keeps multi-select / filter toggle items in a stable order while the popover is open.
 * Selected items are promoted to the top only on close + reopen.
 */
export function useStableToggleOrder<T>(
  items: T[],
  isOpen: boolean,
  getKey: (item: T) => string,
  isSelected: (item: T) => boolean
): T[] {
  const orderRef = useRef<string[] | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  if (isOpen && !wasOpenRef.current) {
    const selectedKeys: string[] = [];
    const restKeys: string[] = [];
    for (const item of items) {
      const key = getKey(item);
      if (isSelected(item)) {
        selectedKeys.push(key);
      } else {
        restKeys.push(key);
      }
    }
    orderRef.current = [...selectedKeys, ...restKeys];
  } else if (!isOpen && wasOpenRef.current) {
    orderRef.current = null;
  }
  wasOpenRef.current = isOpen;

  if (!orderRef.current) return items;

  const rank = new Map<string, number>();
  orderRef.current.forEach((key, idx) => rank.set(key, idx));

  return [...items].sort((a, b) => {
    const ra = rank.get(getKey(a)) ?? Number.MAX_SAFE_INTEGER;
    const rb = rank.get(getKey(b)) ?? Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}

export type PopoverAlign = 'start' | 'end' | 'center';
export type PopoverSide = 'bottom' | 'top';

export interface AnchoredPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  anchorPoint?: Point2D | null;
  side?: PopoverSide;
  align?: PopoverAlign;
  offset?: number;
  className?: string;
  autoFocusSelector?: string;
  role?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

export const AnchoredPopover: React.FC<AnchoredPopoverProps> = ({
  open,
  onClose,
  anchorRef,
  anchorPoint,
  side = 'bottom',
  align = 'start',
  offset = 6,
  className = '',
  autoFocusSelector,
  role = 'dialog',
  ariaLabel,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<{
    left: number;
    top: number;
    transformOrigin: string;
    ready: boolean;
  }>({
    left: 0,
    top: 0,
    transformOrigin: 'top left',
    ready: false,
  });

  useLayoutEffect(() => {
    if (!open || !panelRef.current) {
      setStyle((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const panelRect = panelRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    const anchorRect = anchorPoint
      ? new DOMRect(anchorPoint.x, anchorPoint.y, 0, 0)
      : anchorRef.current?.getBoundingClientRect();

    if (!anchorRect) return;

    let resolvedSide: PopoverSide = side;
    if (side === 'bottom' && anchorRect.bottom + offset + panelRect.height > vh - margin) {
      if (anchorRect.top - offset - panelRect.height >= margin) {
        resolvedSide = 'top';
      }
    } else if (side === 'top' && anchorRect.top - offset - panelRect.height < margin) {
      if (anchorRect.bottom + offset + panelRect.height <= vh - margin) {
        resolvedSide = 'bottom';
      }
    }

    const top =
      resolvedSide === 'bottom'
        ? anchorRect.bottom + offset
        : anchorRect.top - offset - panelRect.height;

    let left = anchorRect.left;
    let originX = 'left';

    if (align === 'end') {
      left = anchorRect.right - panelRect.width;
      originX = 'right';
    } else if (align === 'center') {
      left = anchorRect.left + anchorRect.width / 2 - panelRect.width / 2;
      originX = 'center';
    }

    if (left + panelRect.width > vw - margin) {
      left = vw - panelRect.width - margin;
      originX = 'right';
    }
    if (left < margin) {
      left = margin;
      originX = 'left';
    }

    const clampedTop = Math.max(margin, Math.min(vh - panelRect.height - margin, top));
    const originY = resolvedSide === 'bottom' ? 'top' : 'bottom';

    setStyle({
      left,
      top: clampedTop,
      transformOrigin: `${originY} ${originX}`,
      ready: true,
    });
  }, [open, anchorRef, anchorPoint, side, align, offset]);

  useEffect(() => {
    if (!open) return;

    if (autoFocusSelector) {
      const raf = requestAnimationFrame(() => {
        const el = panelRef.current?.querySelector<HTMLElement>(autoFocusSelector);
        el?.focus();
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [open, autoFocusSelector]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        anchorRef.current?.focus();
      }
    };

    const handleResize = () => onClose();

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  return createPortal(
    <div
      ref={panelRef}
      role={role}
      aria-label={ariaLabel}
      data-ready={style.ready ? 'true' : 'false'}
      className={`anchored-popover-surface ${className}`}
      style={{
        left: `${style.left}px`,
        top: `${style.top}px`,
        transformOrigin: style.transformOrigin,
      }}
    >
      {children}
    </div>,
    document.body
  );
};
