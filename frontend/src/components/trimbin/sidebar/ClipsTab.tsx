import React, { useState, useMemo } from 'react';
import { ChevronRight, RotateCcw, Trash2, FilterX } from 'lucide-react';
import { UserClip, SilenceSlice } from '../../../types/timeline';
import { formatTimecode } from '../../../utils/timecode';
import { ConsoleTooltip } from '../ui/ConsoleTooltip';

export type ClipFilterMode = 'all' | 'auto_silence' | 'manual' | 'speech';

interface ClipCardProps {
  clip: UserClip;
  index: number;
  isSelected: boolean;
  isCurrent: boolean;
  isExpanded: boolean;
  isOnlyActiveClip: boolean;
  filterMode: ClipFilterMode;
  onSeekToTime: (t: number) => void;
  onSelectClip: (id: string) => void;
  onToggleExpand: (id: string, e?: React.MouseEvent) => void;
  onToggleDeleteClip: (id: string) => void;
  onToggleKeepSilence?: (id: string) => void;
  silenceSlices: SilenceSlice[];
}

const ClipCard: React.FC<ClipCardProps> = React.memo(
  ({
    clip,
    index,
    isSelected,
    isCurrent,
    isExpanded,
    isOnlyActiveClip,
    filterMode,
    onSeekToTime,
    onSelectClip,
    onToggleExpand,
    onToggleDeleteClip,
    onToggleKeepSilence,
    silenceSlices,
  }) => {
    const clipDuration = (clip.sourceEnd - clip.sourceStart).toFixed(2);
    const [visibleSliceLimit, setVisibleSliceLimit] = useState<number>(30);

    const clipSlices = useMemo(() => {
      if (!isExpanded || !silenceSlices || silenceSlices.length === 0) return [];
      return silenceSlices.filter((slice) => {
        const inBounds =
          slice.start >= clip.sourceStart - 0.05 && slice.end <= clip.sourceEnd + 0.05;
        if (!inBounds) return false;
        if (filterMode === 'auto_silence') return slice.isSilent;
        if (filterMode === 'speech') return !slice.isSilent;
        return true;
      });
    }, [isExpanded, silenceSlices, clip.sourceStart, clip.sourceEnd, filterMode]);

    const renderedSlices = useMemo(() => {
      return clipSlices.slice(0, visibleSliceLimit);
    }, [clipSlices, visibleSliceLimit]);

    const sliceCountBadge = useMemo(() => {
      return silenceSlices.filter(
        (slice) =>
          slice.isSilent &&
          slice.start >= clip.sourceStart - 0.05 &&
          slice.end <= clip.sourceEnd + 0.05
      ).length;
    }, [silenceSlices, clip.sourceStart, clip.sourceEnd]);

    return (
      <div className="border-b border-[var(--border-subtle)] last:border-b-0">
        {/* Parent Clip Header — stronger visual weight & high-contrast chevron */}
        <div
          onClick={() => {
            onSeekToTime(clip.sourceStart);
            onSelectClip(clip.id);
            onToggleExpand(clip.id);
          }}
          className={`h-8 px-2 flex items-center justify-between gap-1.5 select-none font-mono text-[10px] cursor-pointer transition-hardware border-l-2 ${
            isSelected
              ? 'bg-[var(--accent-amber-subtle)] text-[var(--text-accent-bright)] border-l-[var(--amber-lamp)]'
              : isCurrent
              ? 'bg-[var(--bg-panel-hover)] text-[var(--text-accent)] border-l-amber-500/50'
              : clip.isDeleted
              ? 'bg-red-950/35 opacity-65 border-l-red-600/60'
              : 'bg-[var(--bg-panel-sub)] hover:bg-[var(--bg-panel-hover)] border-l-transparent'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <ChevronRight
              className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                isExpanded
                  ? 'rotate-90 text-amber-400'
                  : 'text-slate-300'
              }`}
              strokeWidth={2.5}
            />
            <span className="text-[8.5px] text-slate-400 font-bold w-4 shrink-0">
              {(index + 1).toString().padStart(2, '0')}
            </span>
            <span className="font-bold text-[var(--text-primary)] truncate max-w-[78px]">
              {clip.name}
            </span>
            {sliceCountBadge > 0 && (
              <span className="text-[7.5px] font-mono font-bold px-1 rounded-[2px] bg-[var(--bg-inset)] text-amber-400/90 border border-[var(--border-subtle)] shrink-0">
                {sliceCountBadge}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[8.5px] text-[var(--text-engraved)]">
              {formatTimecode(clip.sourceStart)}
            </span>
            <span className="text-[9px] font-bold text-amber-400">
              {clipDuration}s
            </span>
            <ConsoleTooltip
              label={
                isOnlyActiveClip
                  ? 'Cannot delete the only remaining active clip'
                  : clip.isDeleted
                  ? 'Restore deleted clip to timeline'
                  : 'Ripple delete clip from output'
              }
              delay={300}
              placement="left"
            >
              <button
                type="button"
                disabled={isOnlyActiveClip}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isOnlyActiveClip) {
                    onToggleDeleteClip(clip.id);
                  }
                }}
                className={`px-1.5 py-0.5 rounded-[2px] text-[8px] font-bold uppercase transition-hardware ${
                  isOnlyActiveClip
                    ? 'bg-slate-800 text-slate-500 opacity-40 cursor-not-allowed'
                    : clip.isDeleted
                    ? 'bg-red-950 text-red-300 border border-red-700 hover:bg-red-900 cursor-pointer'
                    : 'bg-[var(--bg-inset)] text-slate-300 hover:text-amber-300 border border-[var(--border-default)] cursor-pointer'
                }`}
              >
                {clip.isDeleted ? 'DEL' : 'CUT'}
              </button>
            </ConsoleTooltip>
          </div>
        </div>

        {/* Nested Silence / Speech Slices — lighter weight, recessed, smooth expand/collapse */}
        <div className="disclosure-grid" data-open={isExpanded ? 'true' : 'false'}>
          <div className="disclosure-grid-inner">
            <div className="panel-inset border-t border-[var(--border-subtle)] pl-5 pr-1.5 py-1.5 space-y-1 max-h-56 overflow-y-auto">
              {clipSlices.length > 0 ? (
                <>
                  {renderedSlices.map((slice) => {
                    const sliceDur = (slice.end - slice.start).toFixed(2);
                    const isKept = Boolean(slice.isKept);
                    return (
                      <div
                        key={slice.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSeekToTime(slice.start);
                        }}
                        className="flex items-center justify-between px-2 py-1 rounded-[2px] cursor-pointer text-[9px] font-mono transition-hardware border bg-[var(--bg-inset-sub)] hover:bg-[var(--bg-panel-hover)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      >
                        <span className="truncate">
                          {formatTimecode(slice.start)} – {formatTimecode(slice.end)}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[8.5px] text-slate-400">{sliceDur}s</span>
                          {slice.isSilent && onToggleKeepSilence ? (
                            <ConsoleTooltip
                              label={isKept ? 'Re-apply silence cut' : 'Restore silence slice'}
                              delay={250}
                              placement="left"
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleKeepSilence(slice.id);
                                }}
                                className={`px-1.5 py-0.5 rounded-[2px] text-[7.5px] font-bold uppercase tracking-wider border cursor-pointer transition-hardware ${
                                  isKept
                                    ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                                    : slice.sliceType === 'filler'
                                    ? 'bg-purple-950/70 text-purple-300 border-purple-700/60'
                                    : 'bg-rose-950/70 text-rose-300 border-rose-800/60'
                                }`}
                              >
                                {isKept
                                  ? 'Kept'
                                  : slice.sliceType === 'filler'
                                  ? slice.fillerWord || 'Filler'
                                  : 'Silence'}
                              </button>
                            </ConsoleTooltip>
                          ) : (
                            <span
                              className={`px-1.5 py-0.5 rounded-[2px] text-[7.5px] font-bold uppercase tracking-wider border ${
                                slice.isSilent
                                  ? 'bg-rose-950/70 text-rose-300 border-rose-800/60'
                                  : 'bg-amber-950/60 text-amber-300/90 border-amber-800/50'
                              }`}
                            >
                              {slice.isSilent ? 'Silence' : 'Speech'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {clipSlices.length > visibleSliceLimit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setVisibleSliceLimit((prev) => prev + 50);
                      }}
                      className="w-full py-1 text-[8.5px] font-mono font-bold text-amber-400 bg-[var(--bg-panel-sub)] hover:bg-[var(--bg-panel-hover)] rounded-[2px] border border-[var(--border-default)] transition-hardware text-center cursor-pointer"
                    >
                      + Show {Math.min(50, clipSlices.length - visibleSliceLimit)} more slices
                    </button>
                  )}
                </>
              ) : (
                <div className="text-center py-2 text-[9px] font-mono text-slate-500 italic">
                  No matching sub-slices in this clip range.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

ClipCard.displayName = 'ClipCard';

interface ClipsTabProps {
  clips: UserClip[];
  silenceSlices?: SilenceSlice[];
  selectedClipId: string | null;
  currentTime: number;
  onSelectClip: (clipId: string | null) => void;
  onToggleDeleteClip: (clipId?: string) => void;
  onToggleKeepSilence?: (silenceId: string) => void;
  onBatchSetSilenceKept?: (kept: boolean, sliceIds?: string[]) => void;
  onSeekToTime: (timeSec: number) => void;
}

const FILTER_CHIPS: { id: ClipFilterMode; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'auto_silence', label: 'AUTO SILENCE' },
  { id: 'manual', label: 'MANUAL' },
  { id: 'speech', label: 'SPEECH' },
];

export const ClipsTab: React.FC<ClipsTabProps> = ({
  clips,
  silenceSlices = [],
  selectedClipId,
  currentTime,
  onSelectClip,
  onToggleDeleteClip,
  onToggleKeepSilence,
  onBatchSetSilenceKept,
  onSeekToTime,
}) => {
  const [expandedClipIds, setExpandedClipIds] = useState<Set<string>>(new Set());
  const [filterMode, setFilterMode] = useState<ClipFilterMode>('all');

  const toggleClipExpand = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedClipIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const activeClipsCount = clips.filter((c) => !c.isDeleted).length;
  const silentSliceIds = useMemo(
    () => silenceSlices.filter((s) => s.isSilent).map((s) => s.id),
    [silenceSlices]
  );

  const filteredClips = useMemo(() => {
    if (filterMode === 'all') return clips;
    if (filterMode === 'manual') {
      return clips.filter((c) => c.isDeleted || clips.length > 1);
    }
    if (filterMode === 'auto_silence') {
      return clips.filter((c) =>
        silenceSlices.some(
          (s) => s.isSilent && s.start >= c.sourceStart - 0.05 && s.end <= c.sourceEnd + 0.05
        )
      );
    }
    if (filterMode === 'speech') {
      return clips.filter((c) =>
        silenceSlices.some(
          (s) => !s.isSilent && s.start >= c.sourceStart - 0.05 && s.end <= c.sourceEnd + 0.05
        )
      );
    }
    return clips;
  }, [clips, filterMode, silenceSlices]);

  const handleBatchRestore = () => {
    if (onBatchSetSilenceKept && silentSliceIds.length > 0) {
      onBatchSetSilenceKept(true, silentSliceIds);
      return;
    }
    if (selectedClipId) {
      const clip = clips.find((c) => c.id === selectedClipId);
      if (clip?.isDeleted) onToggleDeleteClip(clip.id);
    }
  };

  const handleBatchCut = () => {
    if (selectedClipId) {
      const clip = clips.find((c) => c.id === selectedClipId);
      if (clip && !clip.isDeleted && activeClipsCount > 1) {
        onToggleDeleteClip(clip.id);
        return;
      }
    }
    if (onBatchSetSilenceKept && silentSliceIds.length > 0) {
      onBatchSetSilenceKept(false, silentSliceIds);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 gap-1.5">
      {/* Sticky Header + Filter Chips */}
      <div className="shrink-0 space-y-1.5">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[10px] font-mono font-bold text-[var(--text-accent-bright)] uppercase tracking-widest">
            MAGNETIC CLIPS ({activeClipsCount}/{clips.length})
          </span>
          {filterMode !== 'all' && (
            <span className="text-[8.5px] font-mono text-amber-300">
              {filteredClips.length} shown
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap" role="tablist" aria-label="Clip filters">
          {FILTER_CHIPS.map((chip) => {
            const active = filterMode === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterMode(chip.id)}
                className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[8px] font-bold uppercase tracking-wider border cursor-pointer transition-hardware ${
                  active
                    ? 'chip-badge-accent'
                    : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-default)]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Dense List */}
      <div className="flex-1 min-h-0 overflow-y-auto border border-[var(--border-panel-groove)] rounded-[4px] bg-[var(--bg-inset)] shadow-inner">
        {filteredClips.length > 0 ? (
          filteredClips.map((clip, idx) => {
            const isCurrent = currentTime >= clip.sourceStart && currentTime < clip.sourceEnd;
            const isSelected = selectedClipId === clip.id;
            const isExpanded = expandedClipIds.has(clip.id);

            return (
              <ClipCard
                key={clip.id}
                clip={clip}
                index={idx}
                isSelected={isSelected}
                isCurrent={isCurrent}
                isExpanded={isExpanded}
                isOnlyActiveClip={activeClipsCount <= 1 && !clip.isDeleted}
                filterMode={filterMode}
                onSeekToTime={onSeekToTime}
                onSelectClip={onSelectClip}
                onToggleExpand={toggleClipExpand}
                onToggleDeleteClip={onToggleDeleteClip}
                onToggleKeepSilence={onToggleKeepSilence}
                silenceSlices={silenceSlices}
              />
            );
          })
        ) : (
          <div className="p-4 text-center text-xs font-mono text-slate-500">
            {clips.length === 0
              ? 'No clips generated. Import a media file to begin.'
              : 'No clips match the active filter.'}
          </div>
        )}
      </div>

      {/* Pinned Sticky Batch Actions Footer */}
      <div className="shrink-0 flex items-center gap-1 pt-0.5">
        <ConsoleTooltip label="Restore all filtered silence slices or deleted clip" delay={300} placement="top">
          <button
            type="button"
            disabled={silentSliceIds.length === 0 && !selectedClipId}
            onClick={handleBatchRestore}
            className="btn-tactile flex-1 h-6 text-[8.5px] gap-1 disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-2.5 h-2.5 text-emerald-400" strokeWidth={2.4} />
            <span>RESTORE</span>
          </button>
        </ConsoleTooltip>

        <ConsoleTooltip label="Delete selected clip or cut all silence slices" delay={300} placement="top">
          <button
            type="button"
            disabled={silentSliceIds.length === 0 && (!selectedClipId || activeClipsCount <= 1)}
            onClick={handleBatchCut}
            className="btn-tactile flex-1 h-6 text-[8.5px] gap-1 disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-2.5 h-2.5 text-rose-400" strokeWidth={2.4} />
            <span>DELETE</span>
          </button>
        </ConsoleTooltip>

        <ConsoleTooltip label="Reset clip filter to ALL" delay={300} placement="top">
          <button
            type="button"
            disabled={filterMode === 'all'}
            onClick={() => setFilterMode('all')}
            className="btn-tactile h-6 px-2 text-[8.5px] gap-1 disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <FilterX className="w-2.5 h-2.5 text-amber-400" strokeWidth={2.4} />
            <span>CLEAR</span>
          </button>
        </ConsoleTooltip>
      </div>
    </div>
  );
};
