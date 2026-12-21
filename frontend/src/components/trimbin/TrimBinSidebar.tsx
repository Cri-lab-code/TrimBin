import React from 'react';
import { UserClip, SilenceSlice, SilenceSettings, AiChangeSummary } from '../../types/timeline';
import { SidebarModeSwitcher, SidebarTabMode } from './sidebar/SidebarModeSwitcher';
import { SilenceTab } from './SilenceTab';
import { ClipsTab } from './sidebar/ClipsTab';
import { TranscribePanel } from './TranscribePanel';
import { ExportTab } from './sidebar/ExportTab';
import { AmberLedTimecode } from './AmberLedTimecode';
import { VuMeter } from './VuMeter';

export interface TrimBinSidebarProps {
  isPlaying?: boolean;
  videoRef?: React.RefObject<HTMLVideoElement> | null;
  activeTab: SidebarTabMode;
  onTabChange: (tab: SidebarTabMode) => void;
  selectedFile?: { name: string; path: string } | null;
  silenceSettings: SilenceSettings;
  onSilenceSettingsChange: (newSettings: SilenceSettings) => void;
  isAnalyzing: boolean;
  analysisProgress: number;
  hasAnalyzedSilence: boolean;
  onAnalyzeCuts: () => void;
  onAutoCalibrate?: () => void;
  isCalibrating?: boolean;
  onToggleFillerCuts?: () => void;
  isFillerCutsActive?: boolean;
  isDetectingFillers?: boolean;
  fillerProgress?: number;
  fillerStats?: { count: number; savedSec: number } | null;
  fillerMode?: 'hesitations_only' | 'all_fillers';
  onFillerModeChange?: (mode: 'hesitations_only' | 'all_fillers') => void;
  clips: UserClip[];
  silenceSlices?: SilenceSlice[];
  selectedClipId: string | null;
  onSelectClip: (clipId: string | null) => void;
  onToggleDeleteClip: (clipId?: string) => void;
  onToggleKeepSilence?: (silenceId: string) => void;
  onBatchSetSilenceKept?: (kept: boolean, sliceIds?: string[]) => void;
  lastAiSummary?: AiChangeSummary | null;
  onUndoLastAi?: () => void;
  onShowAiChanges?: () => void;
  onDismissAiSummary?: () => void;
  width?: number;
  isCollapsed?: boolean;
  onCutTimeRange?: (startSec: number, endSec: number, label?: string) => boolean;
  onRestoreTimeRange?: (startSec: number, endSec: number) => boolean;
  onShowUndoToast?: (message: string) => void;
  exportAs: string;
  onExportAsChange: (format: string) => void;
  videoCodec: string;
  onVideoCodecChange: (codec: string) => void;
  audioCodec: string;
  onAudioCodecChange: (codec: string) => void;
  videoQualityCrf?: number;
  onVideoQualityCrfChange?: (val: number) => void;
  audioTrackMode?: 'mix' | 'separate';
  onAudioTrackModeChange?: (mode: 'mix' | 'separate') => void;
  audioNormalize?: 'off' | 'ebu' | 'peak';
  onAudioNormalizeChange?: (mode: 'off' | 'ebu' | 'peak') => void;
  audioStreams?: import('@/global').AudioStreamInfo[];
  openWhenDone: boolean;
  onToggleOpenWhenDone: () => void;
  exportPath: string;
  onExportPathChange: (path: string) => void;
  onBrowseFolder: () => void;
  onRunExport: () => void;
  isProcessing: boolean;
  exportProgress: number;
  selectedFileName?: string;
  onSeekToTime: (timeSec: number) => void;
  currentTime: number;
  duration: number;
  transcriptSegments: import('@/global').TranscriptSegment[];
  onTranscriptSegmentsChange: (segments: import('@/global').TranscriptSegment[]) => void;
  onFillerWordsChange?: (fillers: import('@/global').FillerWordItem[]) => void;
  transcriptModel: 'tiny' | 'base' | 'turbo';
  onTranscriptModelChange: (model: 'tiny' | 'base' | 'turbo') => void;
  transcriptLanguage: string;
  onTranscriptLanguageChange: (lang: string) => void;
  transcriptStatusText: string;
  onTranscriptStatusTextChange: (status: string) => void;
  transcriptProgress: number;
  onTranscriptProgressChange: (prog: number) => void;
  onResetTranscript: () => void;
}

export const TrimBinSidebar: React.FC<TrimBinSidebarProps> = ({
  isPlaying = false,
  videoRef,
  activeTab,
  onTabChange,
  selectedFile,
  silenceSettings,
  onSilenceSettingsChange,
  isAnalyzing,
  analysisProgress,
  onAnalyzeCuts,
  onAutoCalibrate,
  isCalibrating,
  onToggleFillerCuts,
  isFillerCutsActive,
  isDetectingFillers,
  fillerProgress,
  fillerStats,
  fillerMode,
  onFillerModeChange,
  clips,
  silenceSlices = [],
  selectedClipId,
  onSelectClip,
  onToggleDeleteClip,
  onToggleKeepSilence,
  onBatchSetSilenceKept,
  lastAiSummary = null,
  onUndoLastAi,
  onShowAiChanges,
  onDismissAiSummary,
  width = 320,
  isCollapsed = false,
  onCutTimeRange,
  onRestoreTimeRange,
  onShowUndoToast,
  exportAs,
  onExportAsChange,
  videoCodec,
  onVideoCodecChange,
  audioCodec,
  onAudioCodecChange,
  videoQualityCrf,
  onVideoQualityCrfChange,
  audioTrackMode,
  onAudioTrackModeChange,
  audioNormalize = 'off',
  onAudioNormalizeChange,
  audioStreams,
  openWhenDone,
  onToggleOpenWhenDone,
  exportPath,
  onExportPathChange,
  onBrowseFolder,
  onRunExport,
  isProcessing,
  exportProgress,
  onSeekToTime,
  currentTime,
  duration,
  transcriptSegments,
  onTranscriptSegmentsChange,
  onFillerWordsChange,
  transcriptModel,
  onTranscriptModelChange,
  transcriptLanguage,
  onTranscriptLanguageChange,
  transcriptStatusText,
  onTranscriptStatusTextChange,
  transcriptProgress,
  onTranscriptProgressChange,
  onResetTranscript,
}) => {
  if (isCollapsed) {
    return null;
  }

  return (
    <aside
      style={{ width: `${width}px` }}
      className="shrink-0 bg-[var(--panel-surface)] flex flex-col p-2 select-none overflow-hidden h-full"
    >
      {/* Top Header VU & SMPTE Display */}
      <div className="space-y-1.5 mb-2 shrink-0">
        <VuMeter isPlaying={isPlaying} videoRef={videoRef} />
        <AmberLedTimecode seconds={currentTime} />
        <SidebarModeSwitcher activeTab={activeTab} onTabChange={onTabChange} />
      </div>

      {/* Active Tab Panel Viewport */}
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto pr-0.5">
        {activeTab === 'silence' && (
          <SilenceTab
            settings={silenceSettings}
            onSettingsChange={onSilenceSettingsChange}
            isAnalyzing={isAnalyzing}
            analysisProgress={analysisProgress}
            onAnalyzeCuts={onAnalyzeCuts}
            onAutoCalibrate={onAutoCalibrate}
            isCalibrating={isCalibrating}
            audioStreams={audioStreams}
            onToggleFillerCuts={onToggleFillerCuts}
            isFillerCutsActive={isFillerCutsActive}
            isDetectingFillers={isDetectingFillers}
            fillerProgress={fillerProgress}
            fillerStats={fillerStats}
            fillerMode={fillerMode}
            onFillerModeChange={onFillerModeChange}
            lastAiSummary={lastAiSummary}
            onUndoLastAi={onUndoLastAi}
            onShowAiChanges={onShowAiChanges}
            onDismissAiSummary={onDismissAiSummary}
          />
        )}

        {activeTab === 'sections' && (
          <ClipsTab
            clips={clips}
            silenceSlices={silenceSlices}
            selectedClipId={selectedClipId}
            currentTime={currentTime}
            onSelectClip={onSelectClip}
            onToggleDeleteClip={onToggleDeleteClip}
            onToggleKeepSilence={onToggleKeepSilence}
            onBatchSetSilenceKept={onBatchSetSilenceKept}
            onSeekToTime={onSeekToTime}
          />
        )}

        {activeTab === 'transcribe' && (
          <TranscribePanel
            selectedFile={selectedFile || null}
            currentTime={currentTime}
            duration={duration}
            onSeekToTime={onSeekToTime}
            transcriptSegments={transcriptSegments}
            onTranscriptSegmentsChange={onTranscriptSegmentsChange}
            onFillerWordsChange={onFillerWordsChange}
            transcriptModel={transcriptModel}
            onTranscriptModelChange={onTranscriptModelChange}
            transcriptLanguage={transcriptLanguage}
            onTranscriptLanguageChange={onTranscriptLanguageChange}
            transcriptStatusText={transcriptStatusText}
            onTranscriptStatusTextChange={onTranscriptStatusTextChange}
            transcriptProgress={transcriptProgress}
            onTranscriptProgressChange={onTranscriptProgressChange}
            onResetTranscript={onResetTranscript}
            onCutTimeRange={onCutTimeRange}
            onRestoreTimeRange={onRestoreTimeRange}
            onShowUndoToast={onShowUndoToast}
          />
        )}

        {activeTab === 'export' && (
          <ExportTab
            exportAs={exportAs}
            onExportAsChange={onExportAsChange}
            videoCodec={videoCodec}
            onVideoCodecChange={onVideoCodecChange}
            audioCodec={audioCodec}
            onAudioCodecChange={onAudioCodecChange}
            videoQualityCrf={videoQualityCrf}
            onVideoQualityCrfChange={onVideoQualityCrfChange}
            audioTrackMode={audioTrackMode}
            onAudioTrackModeChange={onAudioTrackModeChange}
            audioNormalize={audioNormalize}
            onAudioNormalizeChange={onAudioNormalizeChange}
            openWhenDone={openWhenDone}
            onToggleOpenWhenDone={onToggleOpenWhenDone}
            exportPath={exportPath}
            onExportPathChange={onExportPathChange}
            onBrowseFolder={onBrowseFolder}
            onRunExport={onRunExport}
            isProcessing={isProcessing}
            exportProgress={exportProgress}
          />
        )}
      </div>
    </aside>
  );
};
