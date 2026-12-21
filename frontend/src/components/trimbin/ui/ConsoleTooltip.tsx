import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
} from 'react';
import { createPortal } from 'react-dom';
import { CommandId, getCommandMeta } from '../../../utils/commandRegistry';

const DEFAULT_DELAY_MS = 750;
const WARMUP_COOLDOWN_MS = 350;

interface ActiveTooltipState {
  id: string;
  label: string;
  shortcut?: string;
  rect: DOMRect;
  placement: 'top' | 'bottom' | 'left' | 'right';
  instant: boolean;
}

interface TooltipContextValue {
  scheduleOpen: (
    id: string,
    rect: DOMRect,
    label: string,
    shortcut: string | undefined,
    delay: number,
    placement: 'top' | 'bottom' | 'left' | 'right'
  ) => void;
  close: (id: string) => void;
  cancelPending: (id: string) => void;
}

const ConsoleTooltipContext = createContext<TooltipContextValue | null>(null);

export const ConsoleTooltipProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [active, setActive] = useState<ActiveTooltipState | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; origin: string }>({
    left: 0,
    top: 0,
    origin: 'center bottom',
  });
  const openTimerRef = useRef<number | null>(null);
  const warmUntilRef = useRef<number>(0);
  const activeIdRef = useRef<string | null>(null);
  const pendingIdRef = useRef<string | null>(null);
  const tooltipElRef = useRef<HTMLDivElement | null>(null);

  const clearOpenTimer = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  };

  const scheduleOpen = useCallback(
    (
      id: string,
      rect: DOMRect,
      label: string,
      shortcut: string | undefined,
      delay: number,
      placement: 'top' | 'bottom' | 'left' | 'right'
    ) => {
      clearOpenTimer();
      pendingIdRef.current = id;

      const isWarm = activeIdRef.current !== null || Date.now() < warmUntilRef.current;
      const effectiveDelay = isWarm ? 0 : delay;

      const commit = () => {
        activeIdRef.current = id;
        pendingIdRef.current = null;
        setActive({ id, label, shortcut, rect, placement, instant: isWarm });
      };

      if (effectiveDelay <= 0) {
        commit();
      } else {
        openTimerRef.current = window.setTimeout(commit, effectiveDelay);
      }
    },
    []
  );

  const cancelPending = useCallback((id: string) => {
    if (pendingIdRef.current === id) {
      clearOpenTimer();
      pendingIdRef.current = null;
    }
  }, []);

  const close = useCallback((id: string) => {
    cancelPending(id);
    if (activeIdRef.current === id) {
      activeIdRef.current = null;
      warmUntilRef.current = Date.now() + WARMUP_COOLDOWN_MS;
      setActive(null);
    }
  }, [cancelPending]);

  useEffect(() => {
    const dismissAll = () => {
      clearOpenTimer();
      pendingIdRef.current = null;
      if (activeIdRef.current !== null) {
        activeIdRef.current = null;
        warmUntilRef.current = Date.now() + WARMUP_COOLDOWN_MS;
        setActive(null);
      }
    };
    window.addEventListener('pointerdown', dismissAll, true);
    window.addEventListener('scroll', dismissAll, true);
    window.addEventListener('blur', dismissAll);
    return () => {
      clearOpenTimer();
      window.removeEventListener('pointerdown', dismissAll, true);
      window.removeEventListener('scroll', dismissAll, true);
      window.removeEventListener('blur', dismissAll);
    };
  }, []);

  useLayoutEffect(() => {
    if (!active || !tooltipElRef.current) return;
    const tipRect = tooltipElRef.current.getBoundingClientRect();
    const { rect, placement } = active;
    const margin = 8;
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = 0;
    let top = 0;
    let origin = 'center bottom';

    if (placement === 'top') {
      left = rect.left + rect.width / 2 - tipRect.width / 2;
      top = rect.top - tipRect.height - gap;
      origin = 'center bottom';
      if (top < margin) {
        top = rect.bottom + gap;
        origin = 'center top';
      }
    } else if (placement === 'bottom') {
      left = rect.left + rect.width / 2 - tipRect.width / 2;
      top = rect.bottom + gap;
      origin = 'center top';
      if (top + tipRect.height > vh - margin) {
        top = rect.top - tipRect.height - gap;
        origin = 'center bottom';
      }
    } else if (placement === 'left') {
      left = rect.left - tipRect.width - gap;
      top = rect.top + rect.height / 2 - tipRect.height / 2;
      origin = 'right center';
      if (left < margin) {
        left = rect.right + gap;
        origin = 'left center';
      }
    } else {
      left = rect.right + gap;
      top = rect.top + rect.height / 2 - tipRect.height / 2;
      origin = 'left center';
      if (left + tipRect.width > vw - margin) {
        left = rect.left - tipRect.width - gap;
        origin = 'right center';
      }
    }

    left = Math.max(margin, Math.min(vw - tipRect.width - margin, left));
    top = Math.max(margin, Math.min(vh - tipRect.height - margin, top));

    setCoords({ left, top, origin });
  }, [active]);

  return (
    <ConsoleTooltipContext.Provider value={{ scheduleOpen, close, cancelPending }}>
      {children}
      {active &&
        createPortal(
          <div
            ref={tooltipElRef}
            role="tooltip"
            className={`console-tooltip-surface ${active.instant ? 'console-tooltip-instant' : ''}`}
            style={{
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              transformOrigin: coords.origin,
            }}
          >
            <span className="console-tooltip-label">{active.label}</span>
            {active.shortcut && (
              <kbd className="console-tooltip-kbd">{active.shortcut}</kbd>
            )}
          </div>,
          document.body
        )}
    </ConsoleTooltipContext.Provider>
  );
};

export interface ConsoleTooltipProps {
  label?: string;
  shortcut?: string;
  commandId?: CommandId;
  delay?: number;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  disabled?: boolean;
  className?: string;
  children: React.ReactElement;
}

let tooltipSeq = 0;

export const ConsoleTooltip: React.FC<ConsoleTooltipProps> = ({
  label,
  shortcut,
  commandId,
  delay = DEFAULT_DELAY_MS,
  placement = 'top',
  disabled = false,
  className,
  children,
}) => {
  const ctx = useContext(ConsoleTooltipContext);
  const idRef = useRef<string>('');
  if (!idRef.current) {
    tooltipSeq += 1;
    idRef.current = `ctip_${tooltipSeq}`;
  }

  const meta = commandId ? getCommandMeta(commandId) : undefined;
  const resolvedLabel = label ?? meta?.label ?? '';
  const resolvedShortcut = shortcut ?? meta?.shortcut;

  useEffect(() => {
    const id = idRef.current;
    return () => {
      ctx?.close(id);
    };
  }, [ctx]);

  if (disabled || !resolvedLabel || !ctx) {
    return children;
  }

  const triggerOpen = (el: HTMLElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    ctx.scheduleOpen(idRef.current, rect, resolvedLabel, resolvedShortcut, delay, placement);
  };

  const triggerClose = () => {
    ctx.close(idRef.current);
  };

  const child = React.Children.only(children) as React.ReactElement<{
    onMouseEnter?: (e: React.MouseEvent<HTMLElement>) => void;
    onMouseLeave?: (e: React.MouseEvent<HTMLElement>) => void;
    onFocus?: (e: React.FocusEvent<HTMLElement>) => void;
    onBlur?: (e: React.FocusEvent<HTMLElement>) => void;
    onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
    className?: string;
  }>;

  const isDisabledChild = Boolean(
    (child.props as { disabled?: boolean }).disabled
  );

  // Disabled native buttons do not fire mouse events; wrap cleanly only when needed.
  if (isDisabledChild) {
    return (
      <span
        className={`inline-flex ${className ?? ''}`}
        onMouseEnter={(e) => triggerOpen(e.currentTarget)}
        onMouseLeave={triggerClose}
        onPointerDown={triggerClose}
      >
        {child}
      </span>
    );
  }

  return React.cloneElement(child, {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      triggerOpen(e.currentTarget);
      child.props.onMouseEnter?.(e);
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      triggerClose();
      child.props.onMouseLeave?.(e);
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(':focus-visible')) {
        triggerOpen(e.currentTarget);
      }
      child.props.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      triggerClose();
      child.props.onBlur?.(e);
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      triggerClose();
      child.props.onPointerDown?.(e);
    },
  });
};
