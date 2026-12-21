import React, { useRef, useState } from 'react';
import { AutoEditorInfo, DependencyStatus } from '@/global';
import { RuntimeBreakdown } from '../../hooks/useTimelineStore';
import { formatTimecode } from '../../utils/timecode';
import { ConsoleTooltip } from './ui/ConsoleTooltip';
import { AnchoredPopover } from './ui/AnchoredPopover';

interface TrimBinHeaderProps {
  projectName: string;
  autoEditorInfo?: AutoEditorInfo | null;
  dependencyStatus?: DependencyStatus | null;
  onToggleConsole: () => void;
  isConsoleOpen: boolean;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onOpenAbout?: () => void;
  onOpenDependencies?: () => void;
  cutsCount?: number;
  savedPercentage?: number;
  runtimeBreakdown?: RuntimeBreakdown;
  isProcessing?: boolean;
  progress?: number;
  settlePulseKey?: number;
}

export const TrimBinHeader: React.FC<TrimBinHeaderProps> = ({
  projectName,
  dependencyStatus,
  onToggleConsole,
  isConsoleOpen,
  isSidebarCollapsed = false,
  onToggleSidebar,
  onOpenAbout,
  onOpenDependencies,
  cutsCount,
  savedPercentage,
  runtimeBreakdown,
  isProcessing = false,
  settlePulseKey = 0,
}) => {
  const isEngineReady = dependencyStatus ? dependencyStatus.allReady : true;
  const [metricsOpen, setMetricsOpen] = useState(false);
  const metricsAnchorRef = useRef<HTMLButtonElement | null>(null);
  const cutsAnchorRef = useRef<HTMLButtonElement | null>(null);
  const [cutsAnchorActive, setCutsAnchorActive] = useState<'cuts' | 'saved'>('saved');

  const openBreakdown = (source: 'cuts' | 'saved') => {
    setCutsAnchorActive(source);
    setMetricsOpen((prev) => (prev && cutsAnchorActive === source ? false : true));
  };

  const activeAnchorRef = cutsAnchorActive === 'cuts' ? cutsAnchorRef : metricsAnchorRef;

  return (
    <header
      key={settlePulseKey > 0 ? `hdr-settle-${settlePulseKey}` : 'hdr-idle'}
      className={`h-8 px-2.5 flex items-center justify-between select-none z-30 shrink-0 border-b border-black/95 bg-[var(--bg-panel)] shadow-panel-bevel relative ${
        settlePulseKey > 0 ? 'header-status-settle' : ''
      }`}
    >
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/10 to-transparent pointer-events-none" />
      <div className="flex items-center gap-2 min-w-0">
        <ConsoleTooltip
          label={projectName ? `Active media: ${projectName}` : 'No media loaded yet'}
          delay={350}
          placement="bottom"
        >
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] bg-[var(--bg-inset)] border border-[var(--border-subtle)] shadow-inset-well max-w-xs min-w-0">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isProcessing
                  ? 'bg-amber-400 animate-pulse'
                  : settlePulseKey > 0
                  ? 'led-settle-complete'
                  : projectName
                  ? 'bg-emerald-500/80'
                  : 'bg-slate-600'
              }`}
              aria-hidden="true"
            />
            <span className="text-[8.5px] font-mono font-bold tracking-widest text-amber-500/90 uppercase shrink-0">
              BIN:
            </span>
            <span className="text-[10.5px] font-mono font-bold text-[var(--text-accent-bright)] truncate tracking-tight">
              {projectName || 'Untitled_Bin.mp4'}
            </span>
          </div>
        </ConsoleTooltip>

        {cutsCount !== undefined && cutsCount > 0 && (
          <div className="hidden sm:flex items-center gap-1">
            <ConsoleTooltip
              label="Total active cut regions • Click for runtime breakdown"
              delay={200}
              placement="bottom"
            >
              <button
                ref={cutsAnchorRef}
                type="button"
                onClick={() => openBreakdown('cuts')}
                className={`px-1.5 py-0.5 rounded-[2px] bg-[var(--bg-inset)] border text-[8.5px] font-mono font-bold text-amber-300 shadow-inset-well cursor-pointer transition-hardware ${
                  metricsOpen && cutsAnchorActive === 'cuts'
                    ? 'border-[var(--accent-amber-border)] text-[var(--text-accent-bright)]'
                    : 'border-[var(--border-subtle)] hover:border-[var(--border-default)]'
                }`}
              >
                {cutsCount.toLocaleString()} CUTS
              </button>
            </ConsoleTooltip>

            <ConsoleTooltip
              label="Estimated runtime saved • Click for breakdown"
              delay={200}
              placement="bottom"
            >
              <button
                ref={metricsAnchorRef}
                type="button"
                onClick={() => openBreakdown('saved')}
                className={`px-1.5 py-0.5 rounded-[2px] bg-[var(--bg-inset)] border text-[8.5px] font-mono font-bold text-amber-300 shadow-inset-well cursor-pointer transition-hardware ${
                  metricsOpen && cutsAnchorActive === 'saved'
                    ? 'border-[var(--accent-amber-border)] text-[var(--text-accent-bright)]'
                    : 'border-[var(--border-subtle)] hover:border-[var(--border-default)]'
                }`}
              >
                {savedPercentage ?? 0}% SAVED
              </button>
            </ConsoleTooltip>
          </div>
        )}
      </div>

      {/* Honest Runtime Breakdown Popover */}
      <AnchoredPopover
        open={metricsOpen}
        onClose={() => setMetricsOpen(false)}
        anchorRef={activeAnchorRef}
        side="bottom"
        align="start"
        ariaLabel="Runtime breakdown"
        className="w-60 p-2.5 select-none"
      >
        <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-[var(--border-subtle)]">
          <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-[var(--text-accent-bright)]">
            Runtime Breakdown
          </span>
          <span className="text-[8.5px] font-mono font-bold text-amber-400">
            {cutsCount?.toLocaleString() ?? 0} cuts
          </span>
        </div>

        <dl className="space-y-1.5 text-[10px] font-mono">
          <div className="flex items-center justify-between">
            <dt className="text-[var(--text-secondary)]">Original Runtime</dt>
            <dd className="text-[var(--text-primary)] font-semibold">
              {formatTimecode(runtimeBreakdown?.originalRuntimeSec ?? 0)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-[var(--text-secondary)]">Auto-Removed Silence</dt>
            <dd className="text-amber-300 font-semibold">
              -{formatTimecode(runtimeBreakdown?.autoRemovedSilenceSec ?? 0)}
            </dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-[var(--text-secondary)]">Manual Edits</dt>
            <dd className="text-rose-300 font-semibold">
              -{formatTimecode(runtimeBreakdown?.manualEditsSec ?? 0)}
            </dd>
          </div>
          <div className="pt-1.5 mt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
            <dt className="text-[var(--text-primary)] font-bold uppercase text-[9px]">
              Final Runtime
            </dt>
            <dd className="text-emerald-400 font-bold">
              {formatTimecode(runtimeBreakdown?.finalRuntimeSec ?? 0)}
            </dd>
          </div>
        </dl>
      </AnchoredPopover>

      <div className="flex items-center justify-end gap-1">
        {/* Engines Status Button */}
        {onOpenDependencies && (
          <ConsoleTooltip
            label={
              isEngineReady
                ? 'Local engines ready (auto-editor / ffmpeg / Whisper)'
                : 'Missing engine dependencies • Click to configure'
            }
            delay={200}
            placement="bottom"
          >
            <button
              type="button"
              onClick={onOpenDependencies}
              className={`console-btn-tactile h-6 px-2 text-[9px] gap-1.5 font-mono uppercase tracking-wider rounded-[2px] ${
                !isEngineReady ? 'border-amber-500/70 text-amber-200' : ''
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isEngineReady ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'
                }`}
                aria-hidden="true"
              />
              <span>ENGINES</span>
            </button>
          </ConsoleTooltip>
        )}

        {/* About Button */}
        {onOpenAbout && (
          <ConsoleTooltip label="About TrimBin & Credits" delay={750} placement="bottom">
            <button
              type="button"
              onClick={onOpenAbout}
              className="console-btn-tactile h-6 px-2 text-[9px] font-mono uppercase tracking-wider rounded-[2px]"
            >
              ABOUT
            </button>
          </ConsoleTooltip>
        )}

        {/* Logs Console Drawer Toggle with Animated Bar Geometry */}
        <ConsoleTooltip commandId="toggle-logs" delay={750} placement="bottom">
          <button
            type="button"
            onClick={onToggleConsole}
            className={`console-btn-tactile h-6 px-2 text-[9px] gap-1.5 font-mono uppercase tracking-wider rounded-[2px] ${
              isConsoleOpen ? 'is-active' : ''
            }`}
            aria-pressed={isConsoleOpen}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="1"
                y="1.5"
                width="10"
                height="9"
                rx="1"
                stroke="currentColor"
                strokeWidth="1.2"
              />
              <rect
                x="2.2"
                y="7"
                width="7.6"
                height="2.2"
                rx="0.4"
                fill="currentColor"
                className="header-icon-bar"
                style={{
                  transform: isConsoleOpen ? 'translateY(0px) scaleY(1)' : 'translateY(1.4px) scaleY(0.35)',
                  opacity: isConsoleOpen ? 1 : 0.45,
                }}
              />
            </svg>
            <span>LOGS</span>
          </button>
        </ConsoleTooltip>

        {/* Inspector Sidebar Toggle with Animated Pane Geometry */}
        {onToggleSidebar && (
          <ConsoleTooltip commandId="toggle-sidebar" delay={750} placement="bottom">
            <button
              type="button"
              onClick={onToggleSidebar}
              className={`console-btn-tactile h-6 w-7 p-0 flex items-center justify-center rounded-[2px] ${
                !isSidebarCollapsed ? 'is-active' : ''
              }`}
              aria-label="Toggle Inspector Sidebar"
              aria-pressed={!isSidebarCollapsed}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect
                  x="1"
                  y="1.5"
                  width="10"
                  height="9"
                  rx="1"
                  stroke="currentColor"
                  strokeWidth="1.2"
                />
                <rect
                  x="6.8"
                  y="2.7"
                  width="3"
                  height="6.6"
                  rx="0.4"
                  fill="currentColor"
                  className="header-icon-bar"
                  style={{
                    transform: isSidebarCollapsed
                      ? 'translateX(1.6px) scaleX(0.3)'
                      : 'translateX(0px) scaleX(1)',
                    opacity: isSidebarCollapsed ? 0.4 : 1,
                  }}
                />
              </svg>
            </button>
          </ConsoleTooltip>
        )}
      </div>
    </header>
  );
};
