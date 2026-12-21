export interface UserClip {
  id: string;
  name: string;
  sourceStart: number;
  sourceEnd: number;
  isDeleted: boolean;
}

export interface ComputedTimelineClip extends UserClip {
  timelineStart: number;
  timelineEnd: number;
  duration: number;
}

export type SilenceActionMode = 'cut' | 'speedup';
export type AudioNormalizeMode = 'off' | 'ebu' | 'peak';

export interface SilenceSlice {
  id: string;
  start: number;
  end: number;
  isSilent: boolean;
  isKept?: boolean;
  action?: SilenceActionMode;
  speed?: number;
  sliceType?: 'silence' | 'filler';
  fillerWord?: string;
}

export interface PlayableSegment {
  clipId: string;
  start: number;
  end: number;
  duration: number;
  isSilent?: boolean;
  speed?: number;
}

export interface CutRange {
  start: number;
  end: number;
  duration: number;
  reason: 'silence' | 'deleted_clip';
  action?: SilenceActionMode;
  speed?: number;
}

export interface AiChangeSummary {
  id: string;
  totalCuts: number;
  longDeadAirCount: number;
  mediumSilenceCount: number;
  shortPauseCount: number;
  protectedManualSplits: number;
  totalRemovedSec: number;
  timestamp: number;
}

export interface TimelineSnapshot {
  clips: UserClip[];
  silenceSlices: SilenceSlice[];
}

export interface TimelineHistory {
  past: TimelineSnapshot[];
  future: TimelineSnapshot[];
}

export interface SilenceSettings {
  isAdvancedMode: boolean;
  threshold: number;
  isAutoThreshold: boolean;
  minSilenceDuration: number;
  paddingLeft: number;
  paddingRight: number;
  isPaddingLinked: boolean;
  minClipDuration: number;
  silenceAction: SilenceActionMode;
  speedFactor: number;
  crossDissolveDuration: number;
  audioTrackIndex?: number;
  audioTrackMode?: 'mix' | 'separate';
  timebase?: string;
  isFillerCutEnabled?: boolean;
  fillerCutMode?: 'hesitations_only' | 'all_fillers';
}

export const DEFAULT_SILENCE_SETTINGS: SilenceSettings = {
  isAdvancedMode: false,
  threshold: -25,
  isAutoThreshold: false,
  minSilenceDuration: 0.0,
  paddingLeft: 0.2,
  paddingRight: 0.2,
  isPaddingLinked: true,
  minClipDuration: 0.0,
  silenceAction: 'cut',
  speedFactor: 4,
  crossDissolveDuration: 0,
  audioTrackIndex: undefined,
  audioTrackMode: 'mix',
  timebase: 'auto',
  isFillerCutEnabled: false,
  fillerCutMode: 'hesitations_only',
};
