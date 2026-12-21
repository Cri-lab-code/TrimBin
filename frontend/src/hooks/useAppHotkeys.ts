import { useEffect, useRef } from 'react';
import {
  CommandId,
  buildCommandRegistry,
  isEditableTarget,
  resolveDirectCommand,
  resolveSequenceCommand,
} from '../utils/commandRegistry';

const SILENCE_HOLD_MS = 180;
const SPACE_HOLD_MS = 220;
const SEQUENCE_TIMEOUT_MS = 900;

export interface UseAppHotkeysProps {
  isPlaying: boolean;
  togglePlay: () => void;
  startPreviewPlay: () => void;
  stopPreviewPlay: () => void;
  splitClip: (sourceTimeSec: number) => void;
  toggleDeleteSelectedClip: (clipId?: string) => void;
  selectedClipId: string | null;
  selectedSilenceId: string | null;
  resolveTargetSilenceId: () => string | null;
  onNoSilenceTarget?: () => void;
  toggleKeepSelectedSilence: (silenceId?: string) => void;
  startAuditionSilence: (silenceId?: string) => boolean;
  stopAuditionSilence: () => void;
  sourceCurrentTime: number;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  jumpNextCut: () => void;
  jumpPrevCut: () => void;
  toggleMute: () => void;
  toggleAutoSkip: () => void;
  toggleFullscreen: () => void;
  navigateTab: (tab: 'silence' | 'sections' | 'transcribe' | 'export') => void;
  toggleSidebar: () => void;
  toggleLogs: () => void;
}

export function useAppHotkeys({
  isPlaying,
  togglePlay,
  startPreviewPlay,
  stopPreviewPlay,
  splitClip,
  toggleDeleteSelectedClip,
  selectedClipId,
  selectedSilenceId,
  resolveTargetSilenceId,
  onNoSilenceTarget,
  toggleKeepSelectedSilence,
  startAuditionSilence,
  stopAuditionSilence,
  sourceCurrentTime,
  canUndo,
  canRedo,
  undo,
  redo,
  jumpNextCut,
  jumpPrevCut,
  toggleMute,
  toggleAutoSkip,
  toggleFullscreen,
  navigateTab,
  toggleSidebar,
  toggleLogs,
}: UseAppHotkeysProps): void {
  const sequenceRef = useRef<{ code: string; timer: number } | null>(null);
  const spaceHoldRef = useRef<{
    timer: number | null;
    isPreviewing: boolean;
    wasPaused: boolean;
  }>({ timer: null, isPreviewing: false, wasPaused: false });
  const rHoldRef = useRef<{
    timer: number | null;
    isAuditioning: boolean;
    isPressed: boolean;
    targetId: string | null;
  }>({ timer: null, isAuditioning: false, isPressed: false, targetId: null });

  useEffect(() => {
    const clearSequence = () => {
      if (sequenceRef.current) {
        window.clearTimeout(sequenceRef.current.timer);
        sequenceRef.current = null;
      }
    };

    const commands = buildCommandRegistry({
      'play-pause': togglePlay,
      'prev-cut': jumpPrevCut,
      'next-cut': jumpNextCut,
      'toggle-mute': toggleMute,
      'toggle-autoskip': toggleAutoSkip,
      'toggle-fullscreen': toggleFullscreen,
      'split-clip': () => splitClip(sourceCurrentTime),
      'delete-clip': () => {
        if (selectedClipId) toggleDeleteSelectedClip(selectedClipId);
      },
      'toggle-silence': () => {
        const targetId = resolveTargetSilenceId();
        if (targetId) {
          toggleKeepSelectedSilence(targetId);
        } else {
          onNoSilenceTarget?.();
        }
      },
      undo: () => {
        if (canUndo) undo();
      },
      redo: () => {
        if (canRedo) redo();
      },
      'nav-silence': () => navigateTab('silence'),
      'nav-clips': () => navigateTab('sections'),
      'nav-text': () => navigateTab('transcribe'),
      'nav-export': () => navigateTab('export'),
      'toggle-sidebar': toggleSidebar,
      'toggle-logs': toggleLogs,
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) {
        return;
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const isCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      // Prevent accidental browser reload
      if (
        (isCmdOrCtrl && (e.key === 'r' || e.key === 'R' || e.code === 'KeyR')) ||
        e.code === 'F5' ||
        e.key === 'F5'
      ) {
        e.preventDefault();
        return;
      }

      // Check active G-chord navigation sequence
      if (sequenceRef.current && !isCmdOrCtrl && !e.altKey) {
        const seqId = resolveSequenceCommand(sequenceRef.current.code, e.code);
        clearSequence();
        if (seqId) {
          e.preventDefault();
          commands[seqId].run();
          return;
        }
      }

      // Start G navigation chord
      if (!isCmdOrCtrl && !e.altKey && !e.shiftKey && e.code === 'KeyG') {
        clearSequence();
        const timer = window.setTimeout(() => {
          sequenceRef.current = null;
        }, SEQUENCE_TIMEOUT_MS);
        sequenceRef.current = { code: 'KeyG', timer };
        return;
      }

      const commandId: CommandId | null = resolveDirectCommand(e, isCmdOrCtrl);
      if (!commandId) return;

      // Tap-vs-Hold for Space when paused (tap toggles play; hold >220ms previews)
      if (commandId === 'play-pause') {
        e.preventDefault();
        if (e.repeat) return;

        if (isPlaying) {
          // Immediate pause on keydown for zero perceived latency
          spaceHoldRef.current.wasPaused = false;
          spaceHoldRef.current.isPreviewing = false;
          togglePlay();
          return;
        }

        spaceHoldRef.current.wasPaused = true;
        spaceHoldRef.current.isPreviewing = false;
        if (spaceHoldRef.current.timer !== null) {
          window.clearTimeout(spaceHoldRef.current.timer);
        }
        spaceHoldRef.current.timer = window.setTimeout(() => {
          spaceHoldRef.current.timer = null;
          spaceHoldRef.current.isPreviewing = true;
          startPreviewPlay();
        }, SPACE_HOLD_MS);
        return;
      }

      // Tap-vs-Hold for R on silence slice (tap toggles keep/cut; hold >180ms auditions)
      if (commandId === 'toggle-silence') {
        e.preventDefault();
        if (e.repeat) return;

        const targetId = resolveTargetSilenceId();
        rHoldRef.current.isPressed = true;
        rHoldRef.current.targetId = targetId;
        rHoldRef.current.isAuditioning = false;
        if (rHoldRef.current.timer !== null) {
          window.clearTimeout(rHoldRef.current.timer);
          rHoldRef.current.timer = null;
        }
        rHoldRef.current.timer = window.setTimeout(() => {
          rHoldRef.current.timer = null;
          if (!rHoldRef.current.targetId) {
            onNoSilenceTarget?.();
            return;
          }
          const started = startAuditionSilence(rHoldRef.current.targetId);
          rHoldRef.current.isAuditioning = started;
        }, SILENCE_HOLD_MS);
        return;
      }

      // Execute all other commands through the unified registry
      if (commandId === 'delete-clip' && !selectedClipId) return;
      e.preventDefault();
      commands[commandId].run();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const state = spaceHoldRef.current;
        if (!state.wasPaused) return;

        if (state.timer !== null) {
          window.clearTimeout(state.timer);
          state.timer = null;
          state.wasPaused = false;
          commands['play-pause'].run();
          return;
        }

        if (state.isPreviewing) {
          state.isPreviewing = false;
          state.wasPaused = false;
          stopPreviewPlay();
        }
      }

      if (e.code === 'KeyR' || e.key.toLowerCase() === 'r') {
        const state = rHoldRef.current;
        if (!state.isPressed && state.timer === null && !state.isAuditioning) return;

        state.isPressed = false;
        if (state.timer !== null) {
          window.clearTimeout(state.timer);
          state.timer = null;
          const targetId = state.targetId ?? resolveTargetSilenceId();
          state.targetId = null;
          if (targetId) {
            toggleKeepSelectedSilence(targetId);
          } else {
            onNoSilenceTarget?.();
          }
          return;
        }

        state.targetId = null;
        if (state.isAuditioning) {
          state.isAuditioning = false;
          stopAuditionSilence();
        }
      }
    };

    const handleBlur = () => {
      clearSequence();
      if (spaceHoldRef.current.timer !== null) {
        window.clearTimeout(spaceHoldRef.current.timer);
        spaceHoldRef.current.timer = null;
      }
      if (spaceHoldRef.current.isPreviewing) {
        spaceHoldRef.current.isPreviewing = false;
        stopPreviewPlay();
      }
      spaceHoldRef.current.wasPaused = false;

      if (rHoldRef.current.timer !== null) {
        window.clearTimeout(rHoldRef.current.timer);
        rHoldRef.current.timer = null;
      }
      if (rHoldRef.current.isAuditioning) {
        rHoldRef.current.isAuditioning = false;
        stopAuditionSilence();
      }
      rHoldRef.current.isPressed = false;
      rHoldRef.current.targetId = null;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      clearSequence();
    };
  }, [
    isPlaying,
    togglePlay,
    startPreviewPlay,
    stopPreviewPlay,
    canUndo,
    canRedo,
    undo,
    redo,
    splitClip,
    toggleDeleteSelectedClip,
    selectedClipId,
    selectedSilenceId,
    resolveTargetSilenceId,
    onNoSilenceTarget,
    toggleKeepSelectedSilence,
    startAuditionSilence,
    stopAuditionSilence,
    sourceCurrentTime,
    jumpNextCut,
    jumpPrevCut,
    toggleMute,
    toggleAutoSkip,
    toggleFullscreen,
    navigateTab,
    toggleSidebar,
    toggleLogs,
  ]);
}
