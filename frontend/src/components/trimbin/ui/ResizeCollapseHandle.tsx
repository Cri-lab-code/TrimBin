import React, { useRef, useState, useCallback, useEffect } from 'react';
import { ConsoleTooltip } from './ConsoleTooltip';

const DRAG_CLICK_THRESHOLD_PX = 3;

export interface ResizeCollapseHandleProps {
  orientation: 'vertical' | 'horizontal';
  size: number;
  minSize: number;
  maxSize: number;
  isCollapsed: boolean;
  /** Sign multiplier so dragging left expands a right sidebar (+1) or dragging up expands a bottom drawer (+1). */
  deltaSign?: 1 | -1;
  storageKey?: string;
  tooltipLabel: string;
  tooltipShortcut?: string;
  onResize: (nextSize: number) => void;
  onToggleCollapse: () => void;
  ariaLabel: string;
}

export function readStoredPanelSize(
  storageKey: string,
  fallback: number,
  minSize: number,
  maxSize: number
): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(minSize, Math.min(maxSize, Math.round(parsed)));
  } catch {
    return fallback;
  }
}

export const ResizeCollapseHandle: React.FC<ResizeCollapseHandleProps> = ({
  orientation,
  size,
  minSize,
  maxSize,
  isCollapsed,
  deltaSign = 1,
  storageKey,
  tooltipLabel,
  tooltipShortcut,
  onResize,
  onToggleCollapse,
  ariaLabel,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const startPosRef = useRef<{ x: number; y: number; size: number; moved: boolean } | null>(null);
  const latestSizeRef = useRef<number>(size);

  useEffect(() => {
    latestSizeRef.current = size;
  }, [size]);

  const commitStorage = useCallback(
    (value: number) => {
      if (!storageKey) return;
      try {
        window.localStorage.setItem(storageKey, String(Math.round(value)));
      } catch {
        // Ignore storage quota errors in restricted sandboxes
      }
    },
    [storageKey]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      startPosRef.current = {
        x: e.clientX,
        y: e.clientY,
        size: isCollapsed ? minSize : size,
        moved: false,
      };
      setIsDragging(true);
    },
    [isCollapsed, minSize, size]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const start = startPosRef.current;
      if (!start) return;

      const delta = orientation === 'vertical' ? start.x - e.clientX : start.y - e.clientY;
      const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);

      if (!start.moved && dist > DRAG_CLICK_THRESHOLD_PX) {
        start.moved = true;
      }

      if (start.moved) {
        const next = Math.max(
          minSize,
          Math.min(maxSize, Math.round(start.size + delta * deltaSign))
        );
        latestSizeRef.current = next;
        onResize(next);
      }
    },
    [orientation, minSize, maxSize, deltaSign, onResize]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const start = startPosRef.current;
      if (!start) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      startPosRef.current = null;
      setIsDragging(false);

      if (!start.moved) {
        onToggleCollapse();
      } else {
        commitStorage(latestSizeRef.current);
      }
    },
    [onToggleCollapse, commitStorage]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onToggleCollapse();
      } else if (orientation === 'vertical' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const step = e.shiftKey ? 32 : 12;
        const delta = e.key === 'ArrowLeft' ? step : -step;
        const next = Math.max(minSize, Math.min(maxSize, size + delta * deltaSign));
        onResize(next);
        commitStorage(next);
      } else if (orientation === 'horizontal' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        const step = e.shiftKey ? 32 : 12;
        const delta = e.key === 'ArrowUp' ? step : -step;
        const next = Math.max(minSize, Math.min(maxSize, size + delta * deltaSign));
        onResize(next);
        commitStorage(next);
      }
    },
    [orientation, minSize, maxSize, size, deltaSign, onResize, onToggleCollapse, commitStorage]
  );

  const isVertical = orientation === 'vertical';

  return (
    <ConsoleTooltip
      label={tooltipLabel}
      shortcut={tooltipShortcut}
      delay={350}
      placement={isVertical ? 'left' : 'top'}
    >
      <div
        role="separator"
        tabIndex={0}
        aria-orientation={orientation}
        aria-label={ariaLabel}
        aria-valuenow={isCollapsed ? 0 : size}
        aria-valuemin={minSize}
        aria-valuemax={maxSize}
        data-dragging={isDragging ? 'true' : 'false'}
        data-collapsed={isCollapsed ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className={`resize-collapse-seam ${
          isVertical ? 'resize-collapse-seam-v' : 'resize-collapse-seam-h'
        }`}
      >
        <span className="resize-collapse-grip" aria-hidden="true" />
      </div>
    </ConsoleTooltip>
  );
};
