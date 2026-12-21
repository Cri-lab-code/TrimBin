import { useState, useCallback, useMemo, useRef } from 'react';
import { FillerWordItem } from '@/global';
import {
  UserClip,
  ComputedTimelineClip,
  SilenceSlice,
  TimelineSnapshot,
  TimelineHistory,
  PlayableSegment,
  CutRange,
  SilenceSettings,
  AiChangeSummary,
} from '../types/timeline';
import {
  createInitialClips,
  computeMagneticTimeline,
  computePlayableSegments,
  computeCutRanges,
  splitClipAtTime,
  toggleDeleteClip as toggleDeleteClipUtil,
  injectFillerCutsIntoTimeline,
  removeFillerCutsFromTimeline,
  generateId,
} from '../utils/timelineEngine';

const MAX_HISTORY = 50;

export interface RuntimeBreakdown {
  originalRuntimeSec: number;
  autoRemovedSilenceSec: number;
  manualEditsSec: number;
  finalRuntimeSec: number;
}

export interface UseTimelineStoreReturn {
  clips: UserClip[];
  activeMagneticClips: ComputedTimelineClip[];
  totalProjectDuration: number;
  silenceSlices: SilenceSlice[];
  selectedClipId: string | null;
  selectedSilenceId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  playableSegments: PlayableSegment[];
  cutRanges: CutRange[];
  totalPlayableDuration: number;
  totalCutDuration: number;
  savedPercentage: number;
  cutsCount: number;
  runtimeBreakdown: RuntimeBreakdown;
  lastAiSummary: AiChangeSummary | null;

  initTimeline: (duration: number, fileName: string, initialSlices?: SilenceSlice[]) => void;
  setInitialSilenceAnalysis: (slices: SilenceSlice[]) => void;
  setSilenceAnalysis: (slices: SilenceSlice[]) => AiChangeSummary;
  splitClip: (sourceTimeSec: number) => void;
  toggleDeleteSelectedClip: (clipId?: string) => void;
  selectClip: (clipId: string | null) => void;
  selectSilence: (silenceId: string | null) => void;
  toggleKeepSelectedSilence: (silenceId?: string) => void;
  batchSetSilenceKept: (kept: boolean, sliceIds?: string[]) => void;
  cutTimeRange: (startSec: number, endSec: number, label?: string) => boolean;
  restoreTimeRange: (startSec: number, endSec: number) => boolean;
  applyFillerCuts: (
    fillerWords: FillerWordItem[],
    options?: { padding?: number; mode?: 'hesitations_only' | 'all_fillers' }
  ) => { appliedCount: number; totalSavedSeconds: number };
  removeFillerCuts: () => void;
  dismissAiSummary: () => void;
  undo: () => void;
  redo: () => void;
  clearHistory: () => void;
  resetTimeline: () => void;
}

function cloneSnapshot(clips: UserClip[], silenceSlices: SilenceSlice[]): TimelineSnapshot {
  return {
    clips: clips.map((c) => ({ ...c })),
    silenceSlices: silenceSlices.map((s) => ({ ...s })),
  };
}

function buildAiSummary(
  nextSlices: SilenceSlice[],
  currentClips: UserClip[]
): AiChangeSummary {
  const activeCuts = nextSlices.filter((s) => s.isSilent && !s.isKept);
  let longDeadAirCount = 0;
  let mediumSilenceCount = 0;
  let shortPauseCount = 0;
  let totalRemovedSec = 0;

  for (const s of activeCuts) {
    const dur = Math.max(0, s.end - s.start);
    totalRemovedSec += dur;
    if (dur > 10) longDeadAirCount += 1;
    else if (dur < 1) shortPauseCount += 1;
    else mediumSilenceCount += 1;
  }

  const protectedManualSplits = Math.max(0, currentClips.length - 1);

  return {
    id: generateId('aisum'),
    totalCuts: activeCuts.length,
    longDeadAirCount,
    mediumSilenceCount,
    shortPauseCount,
    protectedManualSplits,
    totalRemovedSec: parseFloat(totalRemovedSec.toFixed(2)),
    timestamp: Date.now(),
  };
}

export function useTimelineStore(
  duration: number,
  silenceSettings?: SilenceSettings
): UseTimelineStoreReturn {
  const [clips, setClips] = useState<UserClip[]>([]);
  const [silenceSlices, setSilenceSlices] = useState<SilenceSlice[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedSilenceId, setSelectedSilenceId] = useState<string | null>(null);
  const [lastAiSummary, setLastAiSummary] = useState<AiChangeSummary | null>(null);

  const [history, setHistory] = useState<TimelineHistory>({
    past: [],
    future: [],
  });

  // Always-fresh refs so optimistic synchronous updates never drop snapshots
  const clipsRef = useRef<UserClip[]>(clips);
  clipsRef.current = clips;
  const slicesRef = useRef<SilenceSlice[]>(silenceSlices);
  slicesRef.current = silenceSlices;

  const pushHistory = useCallback(
    (currentClips: UserClip[], currentSlices: SilenceSlice[]) => {
      const clipsToSave =
        currentClips.length > 0
          ? currentClips
          : duration > 0
          ? createInitialClips(duration, 'video')
          : [];

      if (clipsToSave.length === 0) return;

      const snapshot = cloneSnapshot(clipsToSave, currentSlices);
      setHistory((prev) => ({
        past: [...prev.past.slice(-(MAX_HISTORY - 1)), snapshot],
        future: [],
      }));
    },
    [duration]
  );

  const initTimeline = useCallback(
    (dur: number, fileName: string, initialSlices: SilenceSlice[] = []) => {
      const initialClips = createInitialClips(dur, fileName);
      clipsRef.current = initialClips;
      slicesRef.current = initialSlices;
      setClips(initialClips);
      setSilenceSlices(initialSlices);
      setSelectedClipId(initialClips.length > 0 ? initialClips[0].id : null);
      setSelectedSilenceId(null);
      setLastAiSummary(null);
      setHistory({ past: [], future: [] });
    },
    []
  );

  const setInitialSilenceAnalysis = useCallback((slices: SilenceSlice[]) => {
    slicesRef.current = slices;
    setSilenceSlices(slices);
    setSelectedSilenceId(null);
    setLastAiSummary(null);
    setHistory({ past: [], future: [] });
  }, []);

  const setSilenceAnalysis = useCallback(
    (slices: SilenceSlice[]): AiChangeSummary => {
      const prevClips = clipsRef.current;
      const prevSlices = slicesRef.current;
      pushHistory(prevClips, prevSlices);

      slicesRef.current = slices;
      setSilenceSlices(slices);
      setSelectedSilenceId(null);

      const summary = buildAiSummary(slices, prevClips);
      setLastAiSummary(summary);
      return summary;
    },
    [pushHistory]
  );

  const splitClip = useCallback(
    (sourceTimeSec: number) => {
      const prevClips = clipsRef.current;
      const { clips: nextClips, newClipId } = splitClipAtTime(prevClips, sourceTimeSec);
      if (newClipId) {
        pushHistory(prevClips, slicesRef.current);
        clipsRef.current = nextClips;
        setClips(nextClips);
        setSelectedClipId(newClipId);
      }
    },
    [pushHistory]
  );

  const toggleDeleteSelectedClip = useCallback(
    (clipId?: string) => {
      const targetId = clipId || selectedClipId;
      if (!targetId) return;

      const prevClips = clipsRef.current;
      const activeClips = prevClips.filter((c) => !c.isDeleted);
      const targetClip = prevClips.find((c) => c.id === targetId);
      if (!targetClip) return;
      if (!targetClip.isDeleted && activeClips.length <= 1) return;

      pushHistory(prevClips, slicesRef.current);
      const nextClips = toggleDeleteClipUtil(prevClips, targetId);
      clipsRef.current = nextClips;
      setClips(nextClips);
    },
    [selectedClipId, pushHistory]
  );

  const toggleKeepSelectedSilence = useCallback(
    (silenceId?: string) => {
      const targetId = silenceId || selectedSilenceId;
      if (!targetId) return;

      const prevSlices = slicesRef.current;
      const target = prevSlices.find((s) => s.id === targetId && s.isSilent);
      if (!target) return;

      pushHistory(clipsRef.current, prevSlices);
      const nextSlices = prevSlices.map((s) =>
        s.id === targetId && s.isSilent ? { ...s, isKept: !s.isKept } : s
      );
      slicesRef.current = nextSlices;
      setSilenceSlices(nextSlices);
    },
    [selectedSilenceId, pushHistory]
  );

  const batchSetSilenceKept = useCallback(
    (kept: boolean, sliceIds?: string[]) => {
      const prevSlices = slicesRef.current;
      const idSet = sliceIds ? new Set(sliceIds) : null;
      let changed = false;

      const nextSlices = prevSlices.map((s) => {
        if (!s.isSilent) return s;
        if (idSet && !idSet.has(s.id)) return s;
        if (Boolean(s.isKept) === kept) return s;
        changed = true;
        return { ...s, isKept: kept };
      });

      if (!changed) return;
      pushHistory(clipsRef.current, prevSlices);
      slicesRef.current = nextSlices;
      setSilenceSlices(nextSlices);
    },
    [pushHistory]
  );

  const cutTimeRange = useCallback(
    (startSec: number, endSec: number, label?: string): boolean => {
      const start = Math.max(0, parseFloat(startSec.toFixed(3)));
      const end = Math.min(duration > 0 ? duration : endSec, parseFloat(endSec.toFixed(3)));
      if (end <= start + 0.02) return false;

      const prevSlices = slicesRef.current;
      const baseSlices: SilenceSlice[] =
        prevSlices.length > 0
          ? prevSlices
          : duration > 0
          ? [
              {
                id: generateId('speech'),
                start: 0,
                end: parseFloat(duration.toFixed(3)),
                isSilent: false,
              },
            ]
          : [];

      if (baseSlices.length === 0) return false;

      const nextSlices: SilenceSlice[] = [];
      let modified = false;

      for (const slice of baseSlices) {
        const overlapStart = Math.max(slice.start, start);
        const overlapEnd = Math.min(slice.end, end);

        if (overlapEnd <= overlapStart + 0.01) {
          nextSlices.push(slice);
          continue;
        }

        modified = true;
        if (overlapStart - slice.start >= 0.02) {
          nextSlices.push({ ...slice, id: generateId('slice'), end: parseFloat(overlapStart.toFixed(3)) });
        }

        nextSlices.push({
          id: generateId('silence'),
          start: parseFloat(overlapStart.toFixed(3)),
          end: parseFloat(overlapEnd.toFixed(3)),
          isSilent: true,
          isKept: false,
          sliceType: label ? 'filler' : 'silence',
          fillerWord: label,
          action: silenceSettings?.silenceAction || 'cut',
          speed: silenceSettings?.speedFactor || 4,
        });

        if (slice.end - overlapEnd >= 0.02) {
          nextSlices.push({ ...slice, id: generateId('slice'), start: parseFloat(overlapEnd.toFixed(3)) });
        }
      }

      if (!modified) return false;
      pushHistory(clipsRef.current, prevSlices);
      const sorted = nextSlices.sort((a, b) => a.start - b.start);
      slicesRef.current = sorted;
      setSilenceSlices(sorted);
      return true;
    },
    [duration, pushHistory, silenceSettings?.silenceAction, silenceSettings?.speedFactor]
  );

  const restoreTimeRange = useCallback(
    (startSec: number, endSec: number): boolean => {
      const prevSlices = slicesRef.current;
      if (prevSlices.length === 0) return false;

      let modified = false;
      const nextSlices = prevSlices.map((s) => {
        if (!s.isSilent) return s;
        const overlaps = s.end > startSec + 0.01 && s.start < endSec - 0.01;
        if (overlaps && !s.isKept) {
          modified = true;
          return { ...s, isKept: true };
        }
        return s;
      });

      if (!modified) return false;
      pushHistory(clipsRef.current, prevSlices);
      slicesRef.current = nextSlices;
      setSilenceSlices(nextSlices);
      return true;
    },
    [pushHistory]
  );

  const selectClip = useCallback((clipId: string | null) => {
    setSelectedClipId(clipId);
  }, []);

  const selectSilence = useCallback((silenceId: string | null) => {
    setSelectedSilenceId(silenceId);
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;

      const previousSnapshot = prev.past[prev.past.length - 1];
      const newPast = prev.past.slice(0, prev.past.length - 1);
      const currentSnapshot = cloneSnapshot(clipsRef.current, slicesRef.current);

      clipsRef.current = previousSnapshot.clips;
      slicesRef.current = previousSnapshot.silenceSlices;
      setClips(previousSnapshot.clips);
      setSilenceSlices(previousSnapshot.silenceSlices);
      setLastAiSummary(null);

      return {
        past: newPast,
        future: [currentSnapshot, ...prev.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;

      const nextSnapshot = prev.future[0];
      const newFuture = prev.future.slice(1);
      const currentSnapshot = cloneSnapshot(clipsRef.current, slicesRef.current);

      clipsRef.current = nextSnapshot.clips;
      slicesRef.current = nextSnapshot.silenceSlices;
      setClips(nextSnapshot.clips);
      setSilenceSlices(nextSnapshot.silenceSlices);

      return {
        past: [...prev.past, currentSnapshot],
        future: newFuture,
      };
    });
  }, []);

  const applyFillerCuts = useCallback(
    (
      fillerWords: FillerWordItem[],
      options?: { padding?: number; mode?: 'hesitations_only' | 'all_fillers' }
    ) => {
      const prevSlices = slicesRef.current;
      const res = injectFillerCutsIntoTimeline(prevSlices, fillerWords, {
        padding: options?.padding ?? 0.01,
        mode: options?.mode ?? 'hesitations_only',
        silenceAction: silenceSettings?.silenceAction || 'cut',
      });
      pushHistory(clipsRef.current, prevSlices);
      slicesRef.current = res.slices;
      setSilenceSlices(res.slices);
      return { appliedCount: res.appliedCount, totalSavedSeconds: res.totalSavedSeconds };
    },
    [pushHistory, silenceSettings?.silenceAction]
  );

  const removeFillerCuts = useCallback(() => {
    const prevSlices = slicesRef.current;
    pushHistory(clipsRef.current, prevSlices);
    const cleaned = removeFillerCutsFromTimeline(prevSlices);
    slicesRef.current = cleaned;
    setSilenceSlices(cleaned);
  }, [pushHistory]);

  const dismissAiSummary = useCallback(() => {
    setLastAiSummary(null);
  }, []);

  const clearHistory = useCallback(() => {
    setHistory({ past: [], future: [] });
  }, []);

  const resetTimeline = useCallback(() => {
    clipsRef.current = [];
    slicesRef.current = [];
    setClips([]);
    setSilenceSlices([]);
    setSelectedClipId(null);
    setSelectedSilenceId(null);
    setLastAiSummary(null);
    setHistory({ past: [], future: [] });
  }, []);

  const { activeClips: activeMagneticClips, totalProjectDuration } = useMemo(() => {
    return computeMagneticTimeline(clips);
  }, [clips]);

  const playableSegments = useMemo(() => {
    return computePlayableSegments(clips, silenceSlices, duration);
  }, [clips, silenceSlices, duration]);

  const cutRanges = useMemo(() => {
    return computeCutRanges(clips, silenceSlices, duration, {
      silenceAction: silenceSettings?.silenceAction,
      speedFactor: silenceSettings?.speedFactor,
    });
  }, [clips, silenceSlices, duration, silenceSettings?.silenceAction, silenceSettings?.speedFactor]);

  const totalPlayableDuration = useMemo(() => {
    return parseFloat(
      playableSegments.reduce((acc, s) => acc + s.duration, 0).toFixed(3)
    );
  }, [playableSegments]);

  const totalCutDuration = useMemo(() => {
    return parseFloat(
      cutRanges.reduce((acc, c) => acc + c.duration, 0).toFixed(3)
    );
  }, [cutRanges]);

  const runtimeBreakdown = useMemo<RuntimeBreakdown>(() => {
    const originalRuntimeSec = Math.max(0, duration);
    if (originalRuntimeSec <= 0) {
      return {
        originalRuntimeSec: 0,
        autoRemovedSilenceSec: 0,
        manualEditsSec: 0,
        finalRuntimeSec: 0,
      };
    }

    const speed = silenceSettings?.speedFactor || 4;
    let autoRemovedSilenceSec = 0;
    let manualEditsSec = 0;

    for (const cut of cutRanges) {
      if (cut.reason === 'deleted_clip') {
        manualEditsSec += cut.duration;
      } else if (cut.action === 'speedup') {
        autoRemovedSilenceSec += Math.max(0, cut.duration - cut.duration / speed);
      } else {
        autoRemovedSilenceSec += cut.duration;
      }
    }

    const finalRuntimeSec = Math.max(
      0,
      originalRuntimeSec - autoRemovedSilenceSec - manualEditsSec
    );

    return {
      originalRuntimeSec: parseFloat(originalRuntimeSec.toFixed(2)),
      autoRemovedSilenceSec: parseFloat(autoRemovedSilenceSec.toFixed(2)),
      manualEditsSec: parseFloat(manualEditsSec.toFixed(2)),
      finalRuntimeSec: parseFloat(finalRuntimeSec.toFixed(2)),
    };
  }, [duration, cutRanges, silenceSettings?.speedFactor]);

  const savedPercentage = useMemo(() => {
    if (duration <= 0) return 0;
    const saved = runtimeBreakdown.autoRemovedSilenceSec + runtimeBreakdown.manualEditsSec;
    return Math.max(0, Math.min(100, Math.round((saved / duration) * 100)));
  }, [duration, runtimeBreakdown]);

  const cutsCount = cutRanges.length;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  return {
    clips,
    activeMagneticClips,
    totalProjectDuration,
    silenceSlices,
    selectedClipId,
    selectedSilenceId,
    canUndo,
    canRedo,
    playableSegments,
    cutRanges,
    totalPlayableDuration,
    totalCutDuration,
    savedPercentage,
    cutsCount,
    runtimeBreakdown,
    lastAiSummary,

    initTimeline,
    setInitialSilenceAnalysis,
    setSilenceAnalysis,
    splitClip,
    toggleDeleteSelectedClip,
    selectClip,
    selectSilence,
    toggleKeepSelectedSilence,
    batchSetSilenceKept,
    cutTimeRange,
    restoreTimeRange,
    applyFillerCuts,
    removeFillerCuts,
    dismissAiSummary,
    undo,
    redo,
    clearHistory,
    resetTimeline,
  };
}
