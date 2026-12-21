import { UserClip, ComputedTimelineClip, SilenceSlice, PlayableSegment, CutRange } from '../types/timeline';
import { SilenceCut, FillerWordItem } from '@/global';

let idCounter = 1;
export const generateId = (prefix: string = 'id'): string => {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}_${idCounter++}`;
};

export function createInitialClips(duration: number, fileName: string = 'Video Clip'): UserClip[] {
  if (duration <= 0) return [];
  return [
    {
      id: generateId('clip'),
      name: fileName.replace(/\.[^/.]+$/, ''),
      sourceStart: 0,
      sourceEnd: parseFloat(duration.toFixed(3)),
      isDeleted: false,
    },
  ];
}

export function convertCutsToSilenceSlices(
  silenceCuts: SilenceCut[],
  duration: number,
  options?: {
    silenceAction?: 'cut' | 'speedup';
    speedFactor?: number;
  }
): SilenceSlice[] {
  if (duration <= 0) return [];
  if (!silenceCuts || silenceCuts.length === 0) {
    return [
      {
        id: generateId('slice'),
        start: 0,
        end: parseFloat(duration.toFixed(3)),
        isSilent: false,
      },
    ];
  }

  const sortedCuts = [...silenceCuts]
    .map((c) => ({
      inSec: Math.max(0, Math.min(duration, c.inSec)),
      outSec: Math.max(0, Math.min(duration, c.outSec)),
    }))
    .filter((c) => c.outSec > c.inSec)
    .sort((a, b) => a.inSec - b.inSec);

  const slices: SilenceSlice[] = [];
  let currentPos = 0;

  for (const cut of sortedCuts) {
    if (cut.inSec > currentPos + 0.01) {
      slices.push({
        id: generateId('speech'),
        start: parseFloat(currentPos.toFixed(3)),
        end: parseFloat(cut.inSec.toFixed(3)),
        isSilent: false,
      });
    }

    slices.push({
      id: generateId('silence'),
      start: parseFloat(cut.inSec.toFixed(3)),
      end: parseFloat(cut.outSec.toFixed(3)),
      isSilent: true,
      action: options?.silenceAction || 'cut',
      speed: options?.speedFactor || 4,
    });

    currentPos = cut.outSec;
  }

  if (currentPos < duration - 0.01) {
    slices.push({
      id: generateId('speech'),
      start: parseFloat(currentPos.toFixed(3)),
      end: parseFloat(duration.toFixed(3)),
      isSilent: false,
    });
  }

  return slices;
}

export function computeMagneticTimeline(clips: UserClip[]): {
  activeClips: ComputedTimelineClip[];
  totalProjectDuration: number;
} {
  let currentOffset = 0;
  const activeClips: ComputedTimelineClip[] = [];

  for (const clip of clips) {
    if (!clip.isDeleted) {
      const dur = parseFloat((clip.sourceEnd - clip.sourceStart).toFixed(3));
      if (dur > 0.001) {
        const start = parseFloat(currentOffset.toFixed(3));
        const end = parseFloat((currentOffset + dur).toFixed(3));
        activeClips.push({
          ...clip,
          timelineStart: start,
          timelineEnd: end,
          duration: dur,
        });
        currentOffset += dur;
      }
    }
  }

  return {
    activeClips,
    totalProjectDuration: parseFloat(currentOffset.toFixed(3)),
  };
}

export function getSourceTime(
  timelineTime: number,
  activeClips: ComputedTimelineClip[]
): number {
  if (activeClips.length === 0) return 0;

  for (const clip of activeClips) {
    if (timelineTime >= clip.timelineStart && timelineTime <= clip.timelineEnd) {
      const offsetInClip = timelineTime - clip.timelineStart;
      return parseFloat((clip.sourceStart + offsetInClip).toFixed(3));
    }
  }

  if (timelineTime <= 0) return activeClips[0].sourceStart;
  return activeClips[activeClips.length - 1].sourceEnd;
}

export function getTimelineTime(
  sourceTime: number,
  activeClips: ComputedTimelineClip[]
): number {
  if (activeClips.length === 0) return 0;

  for (const clip of activeClips) {
    if (sourceTime >= clip.sourceStart && sourceTime <= clip.sourceEnd) {
      const offset = sourceTime - clip.sourceStart;
      return parseFloat((clip.timelineStart + offset).toFixed(3));
    }
  }

  // if time falls into a deleted gap, snap to next active clip start
  if (sourceTime < activeClips[0].sourceStart) {
    return 0;
  }

  for (let i = 0; i < activeClips.length - 1; i++) {
    if (sourceTime > activeClips[i].sourceEnd && sourceTime < activeClips[i + 1].sourceStart) {
      return activeClips[i + 1].timelineStart;
    }
  }

  return activeClips[activeClips.length - 1].timelineEnd;
}

export function computePlayableSegments(
  clips: UserClip[],
  silenceSlices: SilenceSlice[],
  duration: number
): PlayableSegment[] {
  const activeClips = clips.filter((c) => !c.isDeleted);
  if (activeClips.length === 0) return [];

  if (!silenceSlices || silenceSlices.length === 0) {
    return activeClips.map((c) => ({
      clipId: c.id,
      start: c.sourceStart,
      end: c.sourceEnd,
      duration: parseFloat((c.sourceEnd - c.sourceStart).toFixed(3)),
    }));
  }

  const speechSlices = silenceSlices.filter((s) => !s.isSilent || s.isKept === true);
  const segments: PlayableSegment[] = [];

  for (const clip of activeClips) {
    for (const slice of speechSlices) {
      const segStart = Math.max(clip.sourceStart, slice.start);
      const segEnd = Math.min(clip.sourceEnd, slice.end);

      if (segEnd > segStart + 0.01) {
        segments.push({
          clipId: clip.id,
          start: parseFloat(segStart.toFixed(3)),
          end: parseFloat(segEnd.toFixed(3)),
          duration: parseFloat((segEnd - segStart).toFixed(3)),
        });
      }
    }
  }

  return segments.sort((a, b) => a.start - b.start);
}

export function computeCutRanges(
  clips: UserClip[],
  silenceSlices: SilenceSlice[],
  duration: number,
  options?: {
    silenceAction?: 'cut' | 'speedup';
    speedFactor?: number;
  }
): CutRange[] {
  if (duration <= 0) return [];
  const playable = computePlayableSegments(clips, silenceSlices, duration);
  const deletedClips = clips.filter((c) => c.isDeleted);

  if (playable.length === 0) {
    const isSpeedup = options?.silenceAction === 'speedup';
    return [{
      start: 0,
      end: parseFloat(duration.toFixed(3)),
      duration: parseFloat(duration.toFixed(3)),
      reason: 'silence',
      action: isSpeedup ? 'speedup' : 'cut',
      speed: isSpeedup ? (options?.speedFactor || 4) : 99999,
    }];
  }

  const cutRanges: CutRange[] = [];
  let currentPos = 0;

  const determineRangeAction = (start: number, end: number): { reason: 'silence' | 'deleted_clip'; action: 'cut' | 'speedup'; speed?: number } => {
    // If the gap falls entirely inside a user-deleted clip, always cut
    const isDeletedClip = deletedClips.some((dc) => dc.sourceStart <= start + 0.02 && dc.sourceEnd >= end - 0.02);
    if (isDeletedClip) {
      return { reason: 'deleted_clip', action: 'cut' };
    }

    // Otherwise it's a silence cut
    const matchedSlice = silenceSlices.find((s) => s.isSilent && s.start <= start + 0.05 && s.end >= end - 0.05);
    const action = matchedSlice?.action || options?.silenceAction || 'cut';
    const speed = action === 'speedup' ? (matchedSlice?.speed || options?.speedFactor || 4) : undefined;
    return { reason: 'silence', action, speed };
  };

  for (const seg of playable) {
    if (seg.start > currentPos + 0.01) {
      const start = parseFloat(currentPos.toFixed(3));
      const end = parseFloat(seg.start.toFixed(3));
      const dur = parseFloat((end - start).toFixed(3));
      const { reason, action, speed } = determineRangeAction(start, end);
      cutRanges.push({
        start,
        end,
        duration: dur,
        reason,
        action,
        speed,
      });
    }
    currentPos = Math.max(currentPos, seg.end);
  }

  if (currentPos < duration - 0.01) {
    const start = parseFloat(currentPos.toFixed(3));
    const end = parseFloat(duration.toFixed(3));
    const dur = parseFloat((end - start).toFixed(3));
    const { reason, action, speed } = determineRangeAction(start, end);
    cutRanges.push({
      start,
      end,
      duration: dur,
      reason,
      action,
      speed,
    });
  }

  return cutRanges.sort((a, b) => a.start - b.start);
}

export function splitClipAtTime(
  clips: UserClip[],
  sourceTimeSec: number
): { clips: UserClip[]; newClipId: string | null } {
  const time = parseFloat(sourceTimeSec.toFixed(3));
  const targetIndex = clips.findIndex(
    (c) => !c.isDeleted && time > c.sourceStart + 0.02 && time < c.sourceEnd - 0.02
  );

  if (targetIndex === -1) {
    return { clips, newClipId: null };
  }

  const targetClip = clips[targetIndex];
  const firstHalf: UserClip = {
    ...targetClip,
    sourceEnd: time,
  };

  const secondHalf: UserClip = {
    id: generateId('clip'),
    name: `${targetClip.name.replace(/_part\d+$/, '')}_part`,
    sourceStart: time,
    sourceEnd: targetClip.sourceEnd,
    isDeleted: false,
  };

  const nextClips = [
    ...clips.slice(0, targetIndex),
    firstHalf,
    secondHalf,
    ...clips.slice(targetIndex + 1),
  ];

  return { clips: nextClips, newClipId: secondHalf.id };
}

// toggle clip deletion (soft delete with ripple collapse)
export function toggleDeleteClip(
  clips: UserClip[],
  clipId: string
): UserClip[] {
  return clips.map((c) => {
    if (c.id === clipId) {
      return { ...c, isDeleted: !c.isDeleted };
    }
    return c;
  });
}

/**
 * Reverts any filler cut slices back to normal speech and merges adjacent speech slices.
 */
export function removeFillerCutsFromTimeline(slices: SilenceSlice[]): SilenceSlice[] {
  if (!slices || slices.length === 0) return [];

  const converted = slices.map((s) => {
    if (s.sliceType === 'filler') {
      return {
        ...s,
        isSilent: false,
        sliceType: undefined,
        fillerWord: undefined,
        action: undefined,
      };
    }
    return s;
  });

  const merged: SilenceSlice[] = [];
  for (const s of converted) {
    if (merged.length === 0) {
      merged.push({ ...s });
    } else {
      const prev = merged[merged.length - 1];
      if (
        prev.isSilent === s.isSilent &&
        (!prev.isSilent || (prev.action === s.action && prev.isKept === s.isKept))
      ) {
        prev.end = Math.max(prev.end, s.end);
      } else {
        merged.push({ ...s });
      }
    }
  }
  return merged;
}

/**
 * Non-destructively injects vocal hesitation cuts (ehm, eee, uhm...) into the timeline's silence slices.
 */
export function injectFillerCutsIntoTimeline(
  currentSlices: SilenceSlice[],
  fillerWords: FillerWordItem[],
  options?: {
    padding?: number;
    mode?: 'hesitations_only' | 'all_fillers';
    silenceAction?: 'cut' | 'speedup';
  }
): {
  slices: SilenceSlice[];
  appliedCount: number;
  totalSavedSeconds: number;
} {
  if (!currentSlices || currentSlices.length === 0) {
    return { slices: currentSlices, appliedCount: 0, totalSavedSeconds: 0 };
  }

  // Always start from cleaned slices to avoid duplicate cuts on re-runs
  const baseSlices = removeFillerCutsFromTimeline(currentSlices);
  if (!fillerWords || fillerWords.length === 0) {
    return { slices: baseSlices, appliedCount: 0, totalSavedSeconds: 0 };
  }

  const mode = options?.mode || 'hesitations_only';
  const padding = options?.padding ?? 0.01;

  const validFillers = fillerWords
    .filter((f) => {
      if (mode === 'hesitations_only') return f.tier === 'hesitation';
      return true;
    })
    .map((f) => ({
      word: f.word || f.cleanWord,
      start: Math.max(0, parseFloat((f.start - padding).toFixed(3))),
      end: parseFloat((f.end + padding).toFixed(3)),
    }))
    .filter((f) => f.end > f.start)
    .sort((a, b) => a.start - b.start);

  if (validFillers.length === 0) {
    return { slices: baseSlices, appliedCount: 0, totalSavedSeconds: 0 };
  }

  let workingSlices = [...baseSlices];
  let appliedCount = 0;
  let totalSavedSeconds = 0;

  for (const filler of validFillers) {
    const nextSlices: SilenceSlice[] = [];
    let fillerConsumed = false;

    for (const slice of workingSlices) {
      if (slice.isSilent) {
        nextSlices.push(slice);
        continue;
      }

      // Check overlap with speech slice
      const overlapStart = Math.max(slice.start, filler.start);
      const overlapEnd = Math.min(slice.end, filler.end);

      if (overlapEnd - overlapStart >= 0.03) {
        fillerConsumed = true;
        const saved = overlapEnd - overlapStart;
        totalSavedSeconds += saved;

        // 1. Speech preceding the filler
        if (overlapStart - slice.start >= 0.02) {
          nextSlices.push({
            id: generateId('speech'),
            start: parseFloat(slice.start.toFixed(3)),
            end: parseFloat(overlapStart.toFixed(3)),
            isSilent: false,
          });
        }

        // 2. The cut filler slice
        nextSlices.push({
          id: generateId('filler'),
          start: parseFloat(overlapStart.toFixed(3)),
          end: parseFloat(overlapEnd.toFixed(3)),
          isSilent: true,
          sliceType: 'filler',
          fillerWord: filler.word,
          action: options?.silenceAction || 'cut',
        });

        // 3. Speech trailing the filler
        if (slice.end - overlapEnd >= 0.02) {
          nextSlices.push({
            id: generateId('speech'),
            start: parseFloat(overlapEnd.toFixed(3)),
            end: parseFloat(slice.end.toFixed(3)),
            isSilent: false,
          });
        }
      } else {
        nextSlices.push(slice);
      }
    }

    if (fillerConsumed) {
      appliedCount++;
    }
    workingSlices = nextSlices;
  }

  workingSlices.sort((a, b) => a.start - b.start);

  const cleanMerged: SilenceSlice[] = [];
  for (const s of workingSlices) {
    if (cleanMerged.length === 0) {
      cleanMerged.push({ ...s });
    } else {
      const prev = cleanMerged[cleanMerged.length - 1];
      if (!prev.isSilent && !s.isSilent) {
        prev.end = Math.max(prev.end, s.end);
      } else {
        cleanMerged.push({ ...s });
      }
    }
  }

  return {
    slices: cleanMerged,
    appliedCount,
    totalSavedSeconds: parseFloat(totalSavedSeconds.toFixed(2)),
  };
}
