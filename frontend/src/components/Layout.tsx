import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  SelectedFile,
  AutoEditorInfo,
  TranscriptSegment,
  DependencyStatus,
  MediaMetadata,
  FillerWordItem,
  TranscribeProgressData,
} from '@/global';
import { useTimelineStore } from '../hooks/useTimelineStore';
import { usePlaybackEngine } from '../hooks/usePlaybackEngine';
import { useExportWorkflow } from '../hooks/useExportWorkflow';
import { useAppHotkeys } from '../hooks/useAppHotkeys';
import { useCutAnalysis } from '../hooks/useCutAnalysis';
import { useSystemIpcListeners } from '../hooks/useSystemIpcListeners';
import { useFileDropzone } from '../hooks/useFileDropzone';
import { SilenceSettings, DEFAULT_SILENCE_SETTINGS } from '../types/timeline';
import { TrimBinHeader } from './trimbin/TrimBinHeader';
import { TrimBinAlertBanner } from './trimbin/TrimBinAlertBanner';
import { TrimBinVideoStage } from './trimbin/TrimBinVideoStage';
import { TrimBinSidebar } from './trimbin/TrimBinSidebar';
import { TrimBinTimeline } from './trimbin/TrimBinTimeline';
import { TrimBinConsoleDrawer, ConsoleDrawerTab } from './trimbin/TrimBinConsoleDrawer';
import { AboutModal } from './trimbin/AboutModal';
import { DependencyModal } from './trimbin/DependencyModal';
import { ConsoleTooltipProvider } from './trimbin/ui/ConsoleTooltip';
import { ResizeCollapseHandle, readStoredPanelSize } from './trimbin/ui/ResizeCollapseHandle';
import { sanitizeFilePath } from '../utils/pathSanitizer';

const SIDEBAR_MIN_WIDTH = 260;
const SIDEBAR_MAX_WIDTH = 520;
const SIDEBAR_DEFAULT_WIDTH = 320;
const SIDEBAR_STORAGE_KEY = 'trimbin.sidebar.width';

const CONSOLE_MIN_HEIGHT = 120;
const CONSOLE_MAX_HEIGHT = 360;
const CONSOLE_DEFAULT_HEIGHT = 172;
const CONSOLE_STORAGE_KEY = 'trimbin.console.height';

export const Layout: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null);
  const [silenceSettings, setSilenceSettings] = useState<SilenceSettings>(DEFAULT_SILENCE_SETTINGS);
  const [activeTab, setActiveTab] = useState<'silence' | 'sections' | 'transcribe' | 'export'>('silence');
  const [sourceDuration, setSourceDuration] = useState<number>(0);
  const [mediaMetadata, setMediaMetadata] = useState<MediaMetadata | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Timeline state store (clips, slices, undo/redo history)
  const {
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
    resetTimeline,
  } = useTimelineStore(sourceDuration, silenceSettings);

  // Playback engine (60fps rAF tick, smart-skip, scrubbing, play/pause)
  const {
    isPlaying,
    setIsPlaying,
    sourceCurrentTime,
    setSourceCurrentTime,
    timelineCurrentTime,
    setTimelineCurrentTime,
    fps,
    setFps,
    isMuted,
    setIsMuted,
    smartSkipOn,
    setSmartSkipOn,
    seekSource,
    seekTimeline,
    handleTimeUpdate,
    togglePlay,
    startPreviewPlay,
    stopPreviewPlay,
    startAuditionRange,
    stopAuditionRange,
    jumpNextCut,
    jumpPrevCut,
  } = usePlaybackEngine({
    videoRef,
    selectedFile,
    activeMagneticClips,
    playableSegments,
    totalProjectDuration,
    sourceDuration,
    silenceAction: silenceSettings.silenceAction,
    speedFactor: silenceSettings.speedFactor,
  });

  // Export pipeline (codecs, CRF, output path, command string, execution)
  const {
    exportPath,
    setExportPath,
    exportAs,
    setExportAs,
    videoCodec,
    setVideoCodec,
    audioCodec,
    setAudioCodec,
    videoQualityCrf,
    setVideoQualityCrf,
    audioTrackMode,
    setAudioTrackMode,
    audioNormalize,
    setAudioNormalize,
    openWhenDone,
    setOpenWhenDone,
    commandString,
    alert,
    setAlert,
    runExport,
  } = useExportWorkflow({
    selectedFile,
    silenceSettings,
    cutRanges,
  });

  // Panel layout state (dual-purpose resize + collapse seams)
  const [sidebarWidth, setSidebarWidth] = useState<number>(() =>
    readStoredPanelSize(SIDEBAR_STORAGE_KEY, SIDEBAR_DEFAULT_WIDTH, SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH)
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [consoleHeight, setConsoleHeight] = useState<number>(() =>
    readStoredPanelSize(CONSOLE_STORAGE_KEY, CONSOLE_DEFAULT_HEIGHT, CONSOLE_MIN_HEIGHT, CONSOLE_MAX_HEIGHT)
  );
  const [consoleTab, setConsoleTab] = useState<ConsoleDrawerTab>('logs');
  const [settlePulseKey, setSettlePulseKey] = useState<number>(0);
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const statusHintTimerRef = useRef<number | null>(null);

  // Live refs so hotkeys resolve the current playhead and silence target without stale closures
  const selectedSilenceIdRef = useRef<string | null>(selectedSilenceId);
  selectedSilenceIdRef.current = selectedSilenceId;
  const silenceSlicesRef = useRef(silenceSlices);
  silenceSlicesRef.current = silenceSlices;
  const sourceCurrentTimeRef = useRef<number>(sourceCurrentTime);
  sourceCurrentTimeRef.current = sourceCurrentTime;

  const showStatusHint = useCallback((message: string) => {
    setStatusHint(message);
    if (statusHintTimerRef.current !== null) {
      window.clearTimeout(statusHintTimerRef.current);
    }
    statusHintTimerRef.current = window.setTimeout(() => {
      statusHintTimerRef.current = null;
      setStatusHint(null);
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (statusHintTimerRef.current !== null) {
        window.clearTimeout(statusHintTimerRef.current);
      }
    };
  }, []);

  const resolveTargetSilenceId = useCallback((): string | null => {
    const slices = silenceSlicesRef.current;
    const explicitId = selectedSilenceIdRef.current;
    if (explicitId) {
      const explicit = slices.find((s) => s.id === explicitId && s.isSilent);
      if (explicit) return explicit.id;
    }
    const cur = sourceCurrentTimeRef.current;
    const overlapping = slices.find((s) => s.isSilent && cur >= s.start && cur <= s.end);
    return overlapping ? overlapping.id : null;
  }, []);

  const toggleFullscreenFromHotkey = useCallback(() => {
    if (!selectedFile) return;
    if (!document.fullscreenElement) {
      const videoEl = videoRef.current;
      if (videoEl?.requestFullscreen) {
        videoEl.requestFullscreen().catch(() => {});
      }
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [selectedFile]);

  const startAuditionSilence = useCallback(
    (silenceId?: string): boolean => {
      const targetId = silenceId || resolveTargetSilenceId();
      if (!targetId) return false;
      const targetSlice = silenceSlicesRef.current.find((s) => s.id === targetId && s.isSilent);
      if (!targetSlice) return false;
      return startAuditionRange(targetSlice.start, targetSlice.end);
    },
    [resolveTargetSilenceId, startAuditionRange]
  );

  // Unified command-registry keyboard shortcuts + tap-vs-hold input
  useAppHotkeys({
    isPlaying,
    togglePlay,
    startPreviewPlay,
    stopPreviewPlay,
    splitClip,
    toggleDeleteSelectedClip,
    selectedClipId,
    selectedSilenceId,
    resolveTargetSilenceId,
    onNoSilenceTarget: () => showStatusHint('Select or move playhead over a silence slice to toggle/audition (R).'),
    toggleKeepSelectedSilence,
    startAuditionSilence,
    stopAuditionSilence: stopAuditionRange,
    sourceCurrentTime,
    canUndo,
    canRedo,
    undo,
    redo,
    jumpNextCut,
    jumpPrevCut,
    toggleMute: () => setIsMuted((m) => !m),
    toggleAutoSkip: () => setSmartSkipOn((v) => !v),
    toggleFullscreen: toggleFullscreenFromHotkey,
    navigateTab: setActiveTab,
    toggleSidebar: () => setIsSidebarCollapsed((v) => !v),
    toggleLogs: () => setIsConsoleOpen((v) => !v),
  });

  // Vocal hesitations (ehm, eee, uhm...) AI state
  const [cachedFillerWords, setCachedFillerWords] = useState<FillerWordItem[]>([]);
  const [isFillerCutsActive, setIsFillerCutsActive] = useState<boolean>(false);
  const [isDetectingFillers, setIsDetectingFillers] = useState<boolean>(false);
  const [fillerProgress, setFillerProgress] = useState<number>(0);
  const [fillerStats, setFillerStats] = useState<{ count: number; savedSec: number } | null>(null);
  const [fillerMode, setFillerMode] = useState<'hesitations_only' | 'all_fillers'>('hesitations_only');

  // Cut Analysis & Audio Calibration
  const {
    isAnalyzing,
    analysisProgress,
    setAnalysisProgress,
    isCalibrating,
    handleAnalyzeCuts,
    handleAutoCalibrateThreshold,
  } = useCutAnalysis({
    selectedFile,
    sourceDuration,
    silenceSettings,
    setSilenceSettings,
    setFps,
    setInitialSilenceAnalysis,
    setSilenceAnalysis,
    setSmartSkipOn,
    videoRef,
    setSourceCurrentTime,
    setAlert,
    isFillerCutsActive,
    cachedFillerWords,
    fillerMode,
    setFillerStats,
  });

  // Transcription state
  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [transcriptModel, setTranscriptModel] = useState<'tiny' | 'base' | 'turbo'>('base');
  const [transcriptLanguage, setTranscriptLanguage] = useState<string>('auto');
  const [transcriptStatusText, setTranscriptStatusText] = useState<string>('Ready to Transcribe');
  const [transcriptProgress, setTranscriptProgress] = useState<number>(0);

  const handleResetTranscript = useCallback(() => {
    setTranscriptSegments([]);
    setTranscriptProgress(0);
    setTranscriptStatusText('Ready to Transcribe');
  }, []);

  useEffect(() => {
    if (window.electron?.onTranscribeProgress) {
      const unsub = window.electron.onTranscribeProgress((data: TranscribeProgressData) => {
        if (typeof data?.progress === 'number') {
          setFillerProgress(data.progress);
        }
      });
      return unsub;
    }
  }, []);

  const handleToggleFillerCuts = useCallback(async () => {
    if (!selectedFile?.path) {
      setAlert({
        message: 'No media file loaded. Please load a video or audio file first.',
        type: 'error',
      });
      return;
    }

    if (isFillerCutsActive) {
      removeFillerCuts();
      setIsFillerCutsActive(false);
      setFillerStats(null);
      return;
    }

    if (cachedFillerWords.length > 0) {
      const stats = applyFillerCuts(cachedFillerWords, {
        mode: fillerMode,
        padding: 0.01,
      });
      setIsFillerCutsActive(true);
      setFillerStats({ count: stats.appliedCount, savedSec: stats.totalSavedSeconds });
      return;
    }

    setIsDetectingFillers(true);
    setFillerProgress(5);

    try {
      if (window.electron?.transcribeAudio) {
        const res = await window.electron.transcribeAudio({
          inputFile: selectedFile.path,
          model: transcriptModel || 'base',
          language: transcriptLanguage || 'auto',
          duration: sourceDuration,
        });

        if (res?.success) {
          const fillers = Array.isArray(res.fillerWords) ? res.fillerWords : [];
          setCachedFillerWords(fillers);

          if (fillers.length === 0) {
            setAlert({
              message: 'No prolonged vocal hesitations (um, uh, erm) detected in track.',
              type: 'success',
            });
            setIsFillerCutsActive(false);
          } else {
            const stats = applyFillerCuts(fillers, {
              mode: fillerMode,
              padding: 0.01,
            });
            setIsFillerCutsActive(true);
            setFillerStats({ count: stats.appliedCount, savedSec: stats.totalSavedSeconds });
          }
        } else {
          throw new Error(res?.message || 'Error during local Whisper transcription.');
        }
      }
    } catch (err: unknown) {
      console.error('Filler detection error:', err);
      setAlert({
        message: err instanceof Error ? err.message : 'Error detecting vocal hesitations.',
        type: 'error',
      });
    } finally {
      setIsDetectingFillers(false);
      setFillerProgress(0);
    }
  }, [
    selectedFile,
    isFillerCutsActive,
    cachedFillerWords,
    fillerMode,
    transcriptModel,
    transcriptLanguage,
    sourceDuration,
    applyFillerCuts,
    removeFillerCuts,
    setAlert,
  ]);

  const handleFillerModeChange = useCallback(
    (mode: 'hesitations_only' | 'all_fillers') => {
      setFillerMode(mode);
      if (isFillerCutsActive && cachedFillerWords.length > 0) {
        const stats = applyFillerCuts(cachedFillerWords, {
          mode,
          padding: 0.01,
        });
        setFillerStats({ count: stats.appliedCount, savedSec: stats.totalSavedSeconds });
      }
    },
    [isFillerCutsActive, cachedFillerWords, applyFillerCuts]
  );

  // System status and background tasks
  const [autoEditorInfo, setAutoEditorInfo] = useState<AutoEditorInfo | null>(null);
  const [dependencyStatus, setDependencyStatus] = useState<DependencyStatus | null>(null);
  const [showDependencyModal, setShowDependencyModal] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false);
  const [isAboutOpen, setIsAboutOpen] = useState<boolean>(false);
  const prevProcessingRef = useRef<boolean>(false);
  const prevAnalyzingRef = useRef<boolean>(false);

  // Trigger calm amber -> green LED settle on completed export or analysis
  useEffect(() => {
    if (prevProcessingRef.current && !isProcessing && alert?.type !== 'error') {
      setSettlePulseKey((k) => k + 1);
    }
    prevProcessingRef.current = isProcessing;
  }, [isProcessing, alert?.type]);

  useEffect(() => {
    if (prevAnalyzingRef.current && !isAnalyzing) {
      setSettlePulseKey((k) => k + 1);
    }
    prevAnalyzingRef.current = isAnalyzing;
  }, [isAnalyzing]);

  const handleShowUndoToast = useCallback(
    (message: string) => {
      setAlert({
        message,
        type: 'success',
        undoAction: undo,
      });
    },
    [undo, setAlert]
  );

  const handleShowAiChanges = useCallback(() => {
    setActiveTab('sections');
    setIsSidebarCollapsed(false);
  }, []);

  const refreshDependencies = useCallback(async () => {
    try {
      if (window.electron?.checkDependencies) {
        const status = await window.electron.checkDependencies();
        setDependencyStatus(status);
        setAutoEditorInfo({
          available: status.autoEditor.available,
          path: status.autoEditor.path,
          version: status.autoEditor.version,
          error: status.autoEditor.error,
        });
        if (!status.allReady) {
          setShowDependencyModal(true);
        }
      }
    } catch (err) {
      console.error('Failed to check dependencies:', err);
    }
  }, []);

  const { logs, setLogs, progress, setProgress } = useSystemIpcListeners({
    refreshDependencies,
    setExportPath,
    setAnalysisProgress,
  });

  const loadMediaFile = useCallback(
    async (filePath: string, fileName?: string) => {
      if (!filePath || filePath.trim().length === 0) {
        setAlert({
          message: 'Invalid or undetectable file path during drop.',
          type: 'error',
        });
        return;
      }

      const clean = sanitizeFilePath(filePath);
      const name = fileName || clean.split(/[\\/]/).pop() || 'video';

      resetTimeline();
      setMediaMetadata(null);
      setSourceCurrentTime(0);
      setTimelineCurrentTime(0);
      setIsPlaying(false);
      setAlert(null);
      setCachedFillerWords([]);
      setIsFillerCutsActive(false);
      setFillerStats(null);
      setIsDetectingFillers(false);
      setFillerProgress(0);

      setSelectedFile({ name, path: clean });

      if (typeof window !== 'undefined' && window.electron && typeof window.electron.getMediaMetadata === 'function') {
        try {
          const meta = await window.electron.getMediaMetadata(clean);
          if (meta) {
            setMediaMetadata(meta);
          }
          if (meta && typeof meta.duration === 'number' && meta.duration > 0) {
            setSourceDuration(meta.duration);
            initTimeline(meta.duration, name);

            if (silenceSettings.isAutoThreshold) {
              handleAutoCalibrateThreshold(clean, true);
            } else {
              handleAnalyzeCuts(true, clean);
            }
            return;
          }
        } catch (metaErr) {
          console.warn('[MEDIA LOAD] getMediaMetadata error, falling back to video element:', metaErr);
        }
      }

      if (videoRef.current) {
        videoRef.current.currentTime = 0;
        const dur = videoRef.current.duration;
        if (dur && !isNaN(dur) && dur > 0) {
          setSourceDuration(dur);
          initTimeline(dur, name);

          if (silenceSettings.isAutoThreshold) {
            handleAutoCalibrateThreshold(clean, true);
          } else {
            handleAnalyzeCuts(true, clean);
          }
        }
      }
    },
    [
      resetTimeline,
      initTimeline,
      silenceSettings.isAutoThreshold,
      handleAutoCalibrateThreshold,
      handleAnalyzeCuts,
      setSourceCurrentTime,
      setTimelineCurrentTime,
      setIsPlaying,
      setAlert,
    ]
  );

  const { isDragging, handleDragOver, handleDragLeave, handleDrop } = useFileDropzone({
    onFileDrop: loadMediaFile,
  });

  const handleBrowseFile = async () => {
    try {
      const filePath = await window.electron.openFileDialog();
      if (filePath) {
        loadMediaFile(filePath);
      }
    } catch (err) {
      console.error('File dialog error:', err);
    }
  };

  const handleBrowseFolder = async () => {
    try {
      const folderPath = await window.electron.openFolderDialog();
      if (folderPath) {
        setExportPath(folderPath);
      }
    } catch (err) {
      console.error('Folder dialog error:', err);
    }
  };

  const handleLoadedMetadata = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const dur = e.currentTarget.duration;
      if (!dur || isNaN(dur) || !selectedFile) return;

      setSourceDuration(dur);

      if (clips.length === 0) {
        initTimeline(dur, selectedFile.name);
        if (silenceSettings.isAutoThreshold) {
          handleAutoCalibrateThreshold(selectedFile.path, true);
        } else {
          handleAnalyzeCuts(true, selectedFile.path);
        }
      }
    },
    [
      selectedFile,
      clips.length,
      initTimeline,
      silenceSettings.isAutoThreshold,
      handleAutoCalibrateThreshold,
      handleAnalyzeCuts,
    ]
  );

  const handleExportAsChange = (format: string) => {
    setExportAs(format);
    const isTimelineProject = [
      'premiere',
      'after-effects',
      'aftereffects',
      'final-cut-pro',
      'davinci',
      'davinci-xml',
      'davinci-fcpxml',
      'resolve',
      'kdenlive',
      'shotcut',
    ].includes(format);
    setOpenWhenDone(isTimelineProject);
  };

  const hasActiveClips = !!selectedFile;
  const isWhisperRunning = transcriptProgress > 0 && transcriptProgress < 100;

  return (
    <ConsoleTooltipProvider>
    <div className="h-screen w-screen flex flex-col vulcanite-leather-bg overflow-hidden select-none font-sans text-slate-200">
      {/* 1. Brushed Dark Console Header with Brass Badges */}
      <TrimBinHeader
        projectName={hasActiveClips && selectedFile ? selectedFile.name : ''}
        isProcessing={isProcessing}
        progress={progress}
        savedPercentage={hasActiveClips ? savedPercentage : undefined}
        cutsCount={hasActiveClips ? cutsCount : undefined}
        runtimeBreakdown={hasActiveClips ? runtimeBreakdown : undefined}
        autoEditorInfo={autoEditorInfo}
        dependencyStatus={dependencyStatus}
        onOpenDependencies={() => setShowDependencyModal(true)}
        isConsoleOpen={isConsoleOpen}
        onToggleConsole={() => setIsConsoleOpen((v) => !v)}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={() => setIsSidebarCollapsed((v) => !v)}
        onOpenAbout={() => setIsAboutOpen(true)}
        settlePulseKey={settlePulseKey}
      />

      {/* Progress Line Bar during active operations */}
      {isProcessing && (
        <div className="h-1 w-full bg-[var(--bg-inset)] overflow-hidden relative shrink-0 shadow-inner z-50">
          <div
            className="h-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 transition-transform duration-200 origin-left shadow-glow-amber"
            style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, progress / 100))})` }}
          />
        </div>
      )}

      {/* Alert Notification Toast Banner */}
      <TrimBinAlertBanner
        alert={
          alert && (alert.type === 'error' || alert.type === 'success')
            ? {
                message: alert.message,
                type: alert.type,
                filePath: alert.filePath,
                undoAction: alert.undoAction,
              }
            : null
        }
        isProcessing={isProcessing}
        onDismiss={() => setAlert(null)}
      />

      {/* Non-intrusive Transient Hotkey Hint */}
      {statusHint && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[9000] px-3 py-1.5 rounded-[3px] panel-inset border border-[var(--border-default)] text-[10px] font-mono text-[var(--text-primary)] shadow-modal-elevation pointer-events-none"
        >
          {statusHint}
        </div>
      )}

      {/* 2. Top Stage Area (Light Table Viewport + Inspector Audio Rack) */}
      <div className="flex-1 flex overflow-hidden min-h-0 bg-[var(--bg-chassis)] panel-groove">
        {/* TrimBin Center TV Monitor Stage */}
        <TrimBinVideoStage
          selectedFile={selectedFile}
          videoRef={videoRef}
          isPlaying={isPlaying}
          hasActiveClips={hasActiveClips}
          onTogglePlay={togglePlay}
          onJumpPrevCut={jumpPrevCut}
          onJumpNextCut={jumpNextCut}
          smartSkipOn={smartSkipOn}
          onToggleSmartSkip={() => setSmartSkipOn((v) => !v)}
          currentTime={timelineCurrentTime}
          duration={totalProjectDuration}
          fps={fps}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onBrowseFile={handleBrowseFile}
          onLoadFile={loadMediaFile}
          isDragging={isDragging}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted((m) => !m)}
        />

        {/* Dual-Purpose Resize / Collapse Seam between Video Stage and Inspector */}
        <ResizeCollapseHandle
          orientation="vertical"
          size={sidebarWidth}
          minSize={SIDEBAR_MIN_WIDTH}
          maxSize={SIDEBAR_MAX_WIDTH}
          isCollapsed={isSidebarCollapsed}
          deltaSign={1}
          storageKey={SIDEBAR_STORAGE_KEY}
          tooltipLabel={
            isSidebarCollapsed
              ? 'Click to expand Inspector'
              : 'Drag to resize • Click to collapse'
          }
          tooltipShortcut="]"
          ariaLabel="Resize or collapse Inspector sidebar"
          onResize={(next) => {
            if (isSidebarCollapsed) setIsSidebarCollapsed(false);
            setSidebarWidth(next);
          }}
          onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)}
        />

        {/* Right Brushed Metal Inspector Rack */}
        <TrimBinSidebar
          width={sidebarWidth}
          isCollapsed={isSidebarCollapsed}
          videoRef={videoRef}
          isPlaying={isPlaying}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          selectedFile={selectedFile}
          silenceSettings={silenceSettings}
          onSilenceSettingsChange={setSilenceSettings}
          isAnalyzing={isAnalyzing}
          analysisProgress={analysisProgress}
          hasAnalyzedSilence={silenceSlices.length > 0}
          onAnalyzeCuts={handleAnalyzeCuts}
          onAutoCalibrate={handleAutoCalibrateThreshold}
          isCalibrating={isCalibrating}
          onToggleFillerCuts={handleToggleFillerCuts}
          isFillerCutsActive={isFillerCutsActive}
          isDetectingFillers={isDetectingFillers}
          fillerProgress={fillerProgress}
          fillerStats={fillerStats}
          fillerMode={fillerMode}
          onFillerModeChange={handleFillerModeChange}
          clips={clips}
          silenceSlices={silenceSlices}
          selectedClipId={selectedClipId}
          onSelectClip={selectClip}
          onToggleDeleteClip={toggleDeleteSelectedClip}
          onToggleKeepSilence={toggleKeepSelectedSilence}
          onBatchSetSilenceKept={batchSetSilenceKept}
          lastAiSummary={lastAiSummary}
          onUndoLastAi={undo}
          onShowAiChanges={handleShowAiChanges}
          onDismissAiSummary={dismissAiSummary}
          onCutTimeRange={cutTimeRange}
          onRestoreTimeRange={restoreTimeRange}
          onShowUndoToast={handleShowUndoToast}
          exportAs={exportAs}
          onExportAsChange={handleExportAsChange}
          videoCodec={videoCodec}
          onVideoCodecChange={setVideoCodec}
          audioCodec={audioCodec}
          onAudioCodecChange={setAudioCodec}
          videoQualityCrf={videoQualityCrf}
          onVideoQualityCrfChange={setVideoQualityCrf}
          audioTrackMode={audioTrackMode}
          onAudioTrackModeChange={setAudioTrackMode}
          audioNormalize={audioNormalize}
          onAudioNormalizeChange={setAudioNormalize}
          audioStreams={mediaMetadata?.audioStreams}
          openWhenDone={openWhenDone}
          onToggleOpenWhenDone={() => setOpenWhenDone((v) => !v)}
          exportPath={exportPath}
          onExportPathChange={setExportPath}
          onBrowseFolder={handleBrowseFolder}
          onRunExport={() => runExport(setIsProcessing, setProgress)}
          isProcessing={isProcessing}
          exportProgress={progress}
          selectedFileName={selectedFile?.name}
          onSeekToTime={seekSource}
          currentTime={sourceCurrentTime}
          duration={sourceDuration}
          transcriptSegments={transcriptSegments}
          onTranscriptSegmentsChange={setTranscriptSegments}
          onFillerWordsChange={setCachedFillerWords}
          transcriptModel={transcriptModel}
          onTranscriptModelChange={setTranscriptModel}
          transcriptLanguage={transcriptLanguage}
          onTranscriptLanguageChange={setTranscriptLanguage}
          transcriptStatusText={transcriptStatusText}
          onTranscriptStatusTextChange={setTranscriptStatusText}
          transcriptProgress={transcriptProgress}
          onTranscriptProgressChange={setTranscriptProgress}
          onResetTranscript={handleResetTranscript}
        />
      </div>

      {/* 3. Bottom Multi-Track NLE Magnetic Ripple Timeline */}
      <TrimBinTimeline
        selectedFile={selectedFile}
        sourceDuration={sourceDuration}
        totalProjectDuration={totalProjectDuration}
        timelineCurrentTime={timelineCurrentTime}
        fps={fps}
        activeMagneticClips={activeMagneticClips}
        silenceSlices={silenceSlices}
        selectedClipId={selectedClipId}
        selectedSilenceId={selectedSilenceId}
        canUndo={canUndo}
        canRedo={canRedo}
        onSelectClip={selectClip}
        onSelectSilence={selectSilence}
        onToggleKeepSilence={toggleKeepSelectedSilence}
        onSplitClip={splitClip}
        onToggleDeleteClip={toggleDeleteSelectedClip}
        onUndo={undo}
        onRedo={redo}
        onSeekTimeline={seekTimeline}
      />

      {/* Dual-Purpose Resize / Collapse Seam above Console Drawer */}
      {isConsoleOpen && (
        <ResizeCollapseHandle
          orientation="horizontal"
          size={consoleHeight}
          minSize={CONSOLE_MIN_HEIGHT}
          maxSize={CONSOLE_MAX_HEIGHT}
          isCollapsed={!isConsoleOpen}
          deltaSign={1}
          storageKey={CONSOLE_STORAGE_KEY}
          tooltipLabel="Drag to resize • Click to collapse"
          tooltipShortcut="`"
          ariaLabel="Resize or collapse Console drawer"
          onResize={setConsoleHeight}
          onToggleCollapse={() => setIsConsoleOpen((v) => !v)}
        />
      )}

      {/* 4. Collapsible Multi-Tab Terminal & Job Drawer */}
      <TrimBinConsoleDrawer
        isOpen={isConsoleOpen}
        onToggle={() => setIsConsoleOpen((v) => !v)}
        commandString={commandString}
        logs={logs}
        onClearLogs={() => setLogs([])}
        progress={progress}
        isProcessing={isProcessing}
        height={consoleHeight}
        whisperStatusText={transcriptStatusText}
        whisperProgress={transcriptProgress}
        whisperSegmentCount={transcriptSegments.length}
        isTranscribing={isWhisperRunning}
        exportFormat={exportAs}
        exportPath={exportPath}
        activeTab={consoleTab}
        onActiveTabChange={setConsoleTab}
      />

      {/* 5. About TrimBin & Credits Modal */}
      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
      />

      {/* 6. System Engine Dependencies Setup Modal */}
      <DependencyModal
        isOpen={showDependencyModal}
        status={dependencyStatus}
        onRefresh={refreshDependencies}
        onClose={() => setShowDependencyModal(false)}
      />
    </div>
    </ConsoleTooltipProvider>
  );
};

export default Layout;
