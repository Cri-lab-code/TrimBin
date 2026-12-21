import React, { useState } from 'react';
import { Terminal, Copy, Check, X, Trash2, Mic, Download } from 'lucide-react';
import { ConsoleTooltip } from './ui/ConsoleTooltip';

export type ConsoleDrawerTab = 'logs' | 'whisper' | 'export';

interface TrimBinConsoleDrawerProps {
  isOpen: boolean;
  onToggle: () => void;
  commandString: string;
  logs: string[];
  onClearLogs: () => void;
  progress: number;
  isProcessing: boolean;
  height?: number;
  whisperStatusText?: string;
  whisperProgress?: number;
  whisperSegmentCount?: number;
  isTranscribing?: boolean;
  exportFormat?: string;
  exportPath?: string;
  activeTab?: ConsoleDrawerTab;
  onActiveTabChange?: (tab: ConsoleDrawerTab) => void;
}

export const TrimBinConsoleDrawer: React.FC<TrimBinConsoleDrawerProps> = ({
  isOpen,
  onToggle,
  commandString,
  logs,
  onClearLogs,
  progress,
  isProcessing,
  height = 172,
  whisperStatusText = 'Idle',
  whisperProgress = 0,
  whisperSegmentCount = 0,
  isTranscribing = false,
  exportFormat = 'premiere',
  exportPath = '',
  activeTab: controlledTab,
  onActiveTabChange,
}) => {
  const [copied, setCopied] = useState(false);
  const [internalTab, setInternalTab] = useState<ConsoleDrawerTab>('logs');
  const activeTab = controlledTab ?? internalTab;

  const setActiveTab = (tab: ConsoleDrawerTab) => {
    setInternalTab(tab);
    onActiveTabChange?.(tab);
  };

  if (!isOpen) {
    return null;
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(commandString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const tabItems: { id: ConsoleDrawerTab; label: string; icon: React.ReactNode; badge?: string; active?: boolean }[] = [
    {
      id: 'logs',
      label: 'LOGS',
      icon: <Terminal className="w-3 h-3" strokeWidth={2.3} />,
      badge: logs.length > 0 ? String(logs.length) : undefined,
    },
    {
      id: 'whisper',
      label: 'WHISPER',
      icon: <Mic className="w-3 h-3" strokeWidth={2.3} />,
      badge: isTranscribing
        ? `${Math.round(whisperProgress)}%`
        : whisperSegmentCount > 0
        ? String(whisperSegmentCount)
        : undefined,
      active: isTranscribing,
    },
    {
      id: 'export',
      label: 'EXPORT JOB',
      icon: <Download className="w-3 h-3" strokeWidth={2.3} />,
      badge: isProcessing ? `${Math.round(progress)}%` : undefined,
      active: isProcessing,
    },
  ];

  return (
    <div
      className="mx-2 mb-2 select-none shrink-0 z-40 rounded-[6px] overflow-hidden shadow-panel-bevel border border-[var(--border-default)] console-panel flex flex-col"
      style={{ height: `${height}px` }}
    >
      {/* Console Drawer Header Rail with Non-Modal Task Tabs */}
      <div className="h-7 px-2 flex items-center justify-between text-[var(--text-silkscreen-bright)] border-b border-[var(--border-subtle)] bg-gradient-to-r from-[var(--bg-panel-sub)] via-[var(--bg-panel)] to-[var(--bg-chassis)] shrink-0">
        <div className="flex items-center gap-1">
          {tabItems.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-5 px-2 rounded-[2px] flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-wider border cursor-pointer transition-hardware ${
                  selected
                    ? 'bg-[var(--accent-amber-subtle)] border-[var(--accent-amber-border)] text-[var(--text-accent-bright)]'
                    : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel-hover)]'
                }`}
              >
                <span className={selected ? 'text-amber-400' : 'text-slate-400'}>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`px-1 rounded-[2px] text-[8px] font-mono font-bold ${
                      tab.active
                        ? 'bg-amber-500/25 text-amber-200 animate-pulse'
                        : 'bg-[var(--bg-inset)] text-slate-400 border border-[var(--border-subtle)]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          {activeTab === 'logs' && (
            <ConsoleTooltip label="Clear Terminal Logs" placement="top">
              <button
                type="button"
                onClick={onClearLogs}
                className="console-btn-tactile h-5 px-2 text-[9px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-2.5 h-2.5 text-red-400" strokeWidth={2.4} />
                <span>CLEAR</span>
              </button>
            </ConsoleTooltip>
          )}

          <ConsoleTooltip commandId="toggle-logs" label="Collapse Console Drawer" placement="top">
            <button
              type="button"
              onClick={onToggle}
              aria-label="Close Console Drawer"
              className="console-btn-tactile w-5 h-5 p-0 flex items-center justify-center rounded-[2px] cursor-pointer"
            >
              <X className="w-3 h-3 text-slate-300" strokeWidth={2.4} />
            </button>
          </ConsoleTooltip>
        </div>
      </div>

      {/* Body Viewport */}
      <div className="flex-1 min-h-0 p-2 bg-[var(--bg-inset)] flex flex-col gap-2 overflow-hidden">
        {activeTab === 'logs' && (
          <>
            <div className="flex items-center justify-between p-1.5 px-2 rounded-[3px] bg-[var(--bg-inset-sub)] border border-[var(--border-subtle)] shadow-inset-well shrink-0">
              <code className="text-[10px] text-amber-300 font-mono font-bold tracking-wide truncate mr-2 select-text">
                {commandString || 'auto-editor --version'}
              </code>
              <ConsoleTooltip label={copied ? 'Copied!' : 'Copy CLI Command'} delay={200} placement="left">
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copy CLI Command"
                  className="console-btn-tactile w-6 h-5 p-0 rounded-[2px] shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3 h-3 text-emerald-400" strokeWidth={2.4} />
                  ) : (
                    <Copy className="w-3 h-3 text-amber-300" strokeWidth={2.4} />
                  )}
                </button>
              </ConsoleTooltip>
            </div>

            <div className="flex-1 min-h-0 p-2 overflow-y-auto space-y-1 select-text rounded-[3px] bg-[var(--terminal-screen)] border border-[var(--border-subtle)] shadow-inset-deep">
              {logs.length > 0 ? (
                logs.map((line, idx) => (
                  <div
                    key={idx}
                    className={
                      'text-[9.5px] font-mono leading-relaxed whitespace-pre-wrap ' +
                      (line.includes('Error') || line.includes('FAILED')
                        ? 'text-red-400 font-bold'
                        : line.includes('SUCCESS') || line.includes('Completed')
                        ? 'text-emerald-400 font-bold'
                        : line.includes('[START]') || line.includes('Running')
                        ? 'text-amber-300 font-semibold'
                        : 'text-slate-300')
                    }
                  >
                    {line}
                  </div>
                ))
              ) : (
                <div className="text-[10px] font-mono text-slate-600 italic">
                  Terminal ready. Waiting for tasks...
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'whisper' && (
          <div className="flex-1 min-h-0 p-2.5 rounded-[3px] bg-[var(--terminal-screen)] border border-[var(--border-subtle)] shadow-inset-deep flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-[var(--text-secondary)] uppercase tracking-wider font-bold">
                Whisper Local Transcription
              </span>
              <span className={isTranscribing ? 'text-amber-300 font-bold' : 'text-emerald-400 font-bold'}>
                {isTranscribing ? `RUNNING ${Math.round(whisperProgress)}%` : whisperSegmentCount > 0 ? `${whisperSegmentCount} SEGMENTS` : 'IDLE'}
              </span>
            </div>
            <div className="text-[10.5px] font-mono text-[var(--text-primary)] truncate">
              {whisperStatusText}
            </div>
            <div className="h-2 rounded-[2px] bg-[var(--bg-inset-sub)] border border-[var(--border-subtle)] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-600 via-amber-500 to-amber-400 transition-transform duration-150 origin-left"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, whisperProgress / 100))})` }}
              />
            </div>
          </div>
        )}

        {activeTab === 'export' && (
          <div className="flex-1 min-h-0 p-2.5 rounded-[3px] bg-[var(--terminal-screen)] border border-[var(--border-subtle)] shadow-inset-deep flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-[var(--text-secondary)] uppercase tracking-wider font-bold">
                Export Pipeline • {exportFormat.toUpperCase()}
              </span>
              <span className={isProcessing ? 'text-amber-300 font-bold' : 'text-slate-400 font-bold'}>
                {isProcessing ? `RENDERING ${Math.round(progress)}%` : 'STANDBY'}
              </span>
            </div>
            <div className="text-[9.5px] font-mono text-[var(--text-secondary)] truncate">
              Target: {exportPath || 'Default output folder'}
            </div>
            <div className="h-2 rounded-[2px] bg-[var(--bg-inset-sub)] border border-[var(--border-subtle)] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-600 via-emerald-500 to-emerald-400 transition-transform duration-150 origin-left"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress / 100))})` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
