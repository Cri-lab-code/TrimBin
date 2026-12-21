import { Scissors, Loader2, FastForward, Link as LinkIcon, Unlink, RotateCcw, ChevronRight } from 'lucide-react';
import { AudioStreamInfo } from '@/global';
import React from 'react';
import { SilenceSettings, AiChangeSummary, DEFAULT_SILENCE_SETTINGS } from '../../types/timeline';
import { formatLinearAmplitude } from '../../utils/audioCalibration';
import { KnurledKnob } from './KnurledKnob';
import { PresetBar } from './PresetBar';
import { ConsoleTooltip } from './ui/ConsoleTooltip';

const THRESHOLD_STEPS = [-40, -30, -25, -20, -15];
const MIN_CUT_STEPS = [0.0, 0.1, 0.2, 0.5, 1.0];
const MIN_CLIP_STEPS = [0.0, 0.05, 0.1, 0.25, 0.5];
const TIMEBASE_OPTIONS = [
  { value: 'auto', label: 'AUTO (SOURCE)' },
  { value: '24', label: '24 FPS' },
  { value: '25', label: '25 FPS' },
  { value: '29.97', label: '29.97 NTSC' },
  { value: '30', label: '30 FPS' },
  { value: '50', label: '50 FPS' },
  { value: '60', label: '60 FPS' },
];

export interface SilenceTabProps {
  settings: SilenceSettings;
  onSettingsChange: (newSettings: SilenceSettings) => void;
  isAnalyzing: boolean;
  analysisProgress: number;
  onAnalyzeCuts: () => void;
  onAutoCalibrate?: () => void;
  isCalibrating?: boolean;
  audioStreams?: AudioStreamInfo[];
  onToggleFillerCuts?: () => void;
  isFillerCutsActive?: boolean;
  isDetectingFillers?: boolean;
  fillerProgress?: number;
  fillerStats?: { count: number; savedSec: number } | null;
  fillerMode?: 'hesitations_only' | 'all_fillers';
  onFillerModeChange?: (mode: 'hesitations_only' | 'all_fillers') => void;
  lastAiSummary?: AiChangeSummary | null;
  onUndoLastAi?: () => void;
  onShowAiChanges?: () => void;
  onDismissAiSummary?: () => void;
}

export const SilenceTab: React.FC<SilenceTabProps> = ({
  settings,
  onSettingsChange,
  isAnalyzing,
  analysisProgress,
  onAnalyzeCuts,
  onAutoCalibrate,
  isCalibrating = false,
  audioStreams,
  onToggleFillerCuts,
  isFillerCutsActive = false,
  isDetectingFillers = false,
  fillerProgress = 0,
  fillerStats = null,
  fillerMode = 'hesitations_only',
  onFillerModeChange,
  lastAiSummary = null,
  onUndoLastAi,
  onShowAiChanges,
  onDismissAiSummary,
}) => {
  const {
    isAdvancedMode,
    threshold,
    isAutoThreshold,
    minSilenceDuration,
    paddingLeft,
    paddingRight,
    isPaddingLinked,
    minClipDuration,
    silenceAction = 'cut',
    speedFactor = 4,
    crossDissolveDuration = 0,
    audioTrackIndex,
    timebase = 'auto',
  } = settings;

  const advancedModifiedCount =
    (minSilenceDuration !== DEFAULT_SILENCE_SETTINGS.minSilenceDuration ? 1 : 0) +
    (minClipDuration !== DEFAULT_SILENCE_SETTINGS.minClipDuration ? 1 : 0) +
    (!isPaddingLinked ? 1 : 0) +
    (silenceAction !== DEFAULT_SILENCE_SETTINGS.silenceAction ? 1 : 0) +
    (crossDissolveDuration !== DEFAULT_SILENCE_SETTINGS.crossDissolveDuration ? 1 : 0) +
    (timebase !== (DEFAULT_SILENCE_SETTINGS.timebase || 'auto') ? 1 : 0) +
    (audioTrackIndex !== undefined ? 1 : 0);

  const handleTriggerAutoCalibrate = () => {
    if (isAutoThreshold) {
      onSettingsChange({
        ...settings,
        isAutoThreshold: false,
      });
    } else {
      if (onAutoCalibrate) {
        onAutoCalibrate();
      } else {
        onSettingsChange({
          ...settings,
          isAutoThreshold: true,
        });
        onAnalyzeCuts();
      }
    }
  };

  const handlePaddingLeftChange = (val: number) => {
    const clamped = Math.max(0, Math.min(2.0, parseFloat(val.toFixed(2))));
    if (isPaddingLinked) {
      onSettingsChange({
        ...settings,
        paddingLeft: clamped,
        paddingRight: clamped,
      });
    } else {
      onSettingsChange({
        ...settings,
        paddingLeft: clamped,
      });
    }
  };

  const handlePaddingRightChange = (val: number) => {
    const clamped = Math.max(0, Math.min(2.0, parseFloat(val.toFixed(2))));
    onSettingsChange({
      ...settings,
      paddingRight: clamped,
    });
  };

  return (
    <div className="space-y-2 select-none">
      {/* Mode Switcher */}
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-[var(--text-accent-bright)] uppercase tracking-widest">
          <span>{isAdvancedMode ? 'ADVANCED RACK' : 'SILENCE DETECTOR'}</span>
          {!isAdvancedMode && advancedModifiedCount > 0 && (
            <span className="chip-badge-accent px-1 py-0.5 text-[7.5px] font-mono font-bold uppercase tracking-normal">
              {advancedModifiedCount} adv
            </span>
          )}
        </div>
        <ConsoleTooltip
          label={isAdvancedMode ? 'Collapse Advanced Rack' : 'Show Advanced Parameters'}
          delay={300}
          placement="left"
        >
          <button
            type="button"
            onClick={() => onSettingsChange({ ...settings, isAdvancedMode: !isAdvancedMode })}
            className="btn-tactile px-2 py-0.5 text-[9px] font-mono cursor-pointer rounded-[2px] gap-1"
          >
            <ChevronRight
              className={`w-2.5 h-2.5 text-amber-400 transition-transform duration-150 ${
                isAdvancedMode ? 'rotate-90' : ''
              }`}
              strokeWidth={2.5}
            />
            <span>{isAdvancedMode ? 'SIMPLE' : 'ADVANCED'}</span>
          </button>
        </ConsoleTooltip>
      </div>

      {/* Undoable AI Change Summary ("Guide" Pattern) */}
      {lastAiSummary && (
        <div className="p-2 rounded-[3px] panel-inset border border-[var(--accent-amber-border)] space-y-1.5">
          <div className="flex items-center justify-between text-[8.5px] font-mono">
            <span className="font-bold text-[var(--text-accent-bright)] uppercase tracking-wider">
              Scan Committed ({lastAiSummary.totalCuts} cuts)
            </span>
            <span className="text-emerald-400 font-bold">
              -{lastAiSummary.totalRemovedSec.toFixed(1)}s
            </span>
          </div>
          <div className="grid grid-cols-1 gap-0.5 text-[8.5px] font-mono text-[var(--text-secondary)]">
            <div className="flex justify-between">
              <span>Long dead air (&gt;10s)</span>
              <span className="text-[var(--text-primary)] font-bold">{lastAiSummary.longDeadAirCount}</span>
            </div>
            <div className="flex justify-between">
              <span>Short pauses (&lt;1s)</span>
              <span className="text-[var(--text-primary)] font-bold">{lastAiSummary.shortPauseCount}</span>
            </div>
            <div className="flex justify-between">
              <span>Protected manual splits</span>
              <span className="text-amber-300 font-bold">{lastAiSummary.protectedManualSplits}</span>
            </div>
          </div>
          <div className="flex items-center gap-1 pt-0.5">
            {onShowAiChanges && (
              <button
                type="button"
                onClick={onShowAiChanges}
                className="btn-tactile flex-1 h-5 text-[8px]"
              >
                Show changes
              </button>
            )}
            {onUndoLastAi && (
              <button
                type="button"
                onClick={onUndoLastAi}
                className="btn-tactile flex-1 h-5 text-[8px] gap-1"
              >
                <RotateCcw className="w-2.5 h-2.5 text-amber-400" strokeWidth={2.4} />
                <span>Undo</span>
              </button>
            )}
            {onDismissAiSummary && (
              <button
                type="button"
                onClick={onDismissAiSummary}
                className="btn-tactile h-5 px-1.5 text-[8px]"
              >
                OK
              </button>
            )}
          </div>
        </div>
      )}

      {/* Acoustic Scanner Master Trigger */}
      <div className="p-2 rounded-[3px] panel-surface space-y-1.5">
        <div className="flex items-center justify-between text-[9px] font-mono font-bold text-[var(--timeline-track-label)] uppercase tracking-wider">
          <span>ACOUSTIC SCANNER</span>
          <span className="text-[8px] text-amber-300 font-mono font-bold bg-[var(--well-inset)] px-1.5 py-0.5 rounded-[2px] border border-[var(--border-subtle)]">
            AUTO-EDITOR 31
          </span>
        </div>

        <div className="panel-inset p-1">
          <button
            type="button"
            onClick={onAnalyzeCuts}
            disabled={isAnalyzing || isCalibrating}
            className={`btn-actuator ${isAnalyzing ? 'is-engaged' : ''}`}
          >
            <div className="flex items-center justify-center gap-2">
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  <span className="font-sans font-bold text-xs">ANALYZING AUDIO CUTS ({analysisProgress}%)...</span>
                </>
              ) : (
                <>
                  <Scissors className="w-4 h-4 text-amber-400" />
                  <span className="font-sans font-bold text-xs">CALCULATE & APPLY CUTS</span>
                </>
              )}
            </div>
          </button>
        </div>
      </div>

      {/* Controls Container */}
      {!isAdvancedMode ? (
        /* Simple Mode Controls */
        <div className="p-2 rounded-[3px] panel-surface space-y-2">
          {/* Signal Level Readout */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[8px] font-mono font-bold text-[var(--timeline-track-label)] uppercase">
              <span>SENSITIVITY THRESHOLD</span>
              <div className="flex items-center gap-2">
                <span className="text-amber-400">
                  RMS: <span className="font-bold">{formatLinearAmplitude(threshold)}</span>
                </span>
                <span className="text-amber-400 font-bold bg-[var(--well-inset)] px-1.5 py-0.5 rounded-[2px] border border-[var(--border-subtle)]">
                  {threshold} dB
                </span>
              </div>
            </div>

            <div className="h-[10px] w-full bg-[var(--timeline-readout-bg)] border border-black/80 rounded-[3px] p-[1.5px] shadow-inset-well relative flex items-center gap-[2px] overflow-hidden">
              {Array.from({ length: 24 }).map((_, i) => {
                const ratio = i / 23;
                const minDb = -60;
                const maxDb = 0;
                const currentRatio = Math.max(0, Math.min(1, (threshold - minDb) / (maxDb - minDb)));
                const isActive = ratio <= currentRatio;
                const isOverload = ratio > 0.85;
                const isCaution = ratio > 0.65 && ratio <= 0.85;

                let activeColor = 'bg-amber-400 shadow-amber-bloom';
                if (isOverload) activeColor = 'bg-red-500 shadow-laser-glow';
                else if (isCaution) activeColor = 'bg-amber-500 shadow-amber-bloom';

                return (
                  <div
                    key={i}
                    className={`flex-1 h-full rounded-[1px] transition-colors ${
                      isActive ? activeColor : 'bg-[var(--bg-panel-sub)]'
                    }`}
                  />
                );
              })}

              <div
                className="absolute top-0 bottom-0 w-[2.5px] bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 rounded-[1px] shadow-amber-bloom pointer-events-none z-10 -translate-x-1/2"
                style={{
                  left: `${Math.max(2, Math.min(98, ((threshold - (-60)) / (0 - (-60))) * 100))}%`,
                }}
              />
            </div>
            <div className="flex justify-between text-[7.5px] font-mono text-amber-400/50 font-bold px-0.5">
              <span>-60 dB</span>
              <span>-30 dB</span>
              <span>0 dB</span>
            </div>
          </div>

          {/* Dual Knurled Knobs */}
          <div className="grid grid-cols-2 gap-2 pt-0 pb-1.5 border-b border-[var(--border-panel-groove)]">
            <KnurledKnob
              label="THRESHOLD"
              value={threshold}
              min={-60}
              max={0}
              step={1}
              unit=" dB"
              onChange={(val) => {
                onSettingsChange({
                  ...settings,
                  threshold: Math.round(val),
                  isAutoThreshold: false,
                });
              }}
            />
            <KnurledKnob
              label="PADDING"
              value={paddingLeft}
              min={0}
              max={2.0}
              step={0.05}
              unit="s"
              onChange={handlePaddingLeftChange}
            />
          </div>

          {/* Modular Preset Threshold Bar */}
          <PresetBar
            currentThreshold={threshold}
            onSelectThreshold={(val: number) => {
              onSettingsChange({
                ...settings,
                threshold: val,
                isAutoThreshold: false,
              });
            }}
          />

          {/* Auto-Calibrate Noise Floor Toggle */}
          <div className="pt-1.5 border-t border-[var(--border-panel-groove)] flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-[8.5px] font-mono font-bold text-[var(--timeline-track-label)] uppercase">
                AUTO-CALIBRATE NOISE FLOOR:
              </span>
              <button
                type="button"
                onClick={handleTriggerAutoCalibrate}
                disabled={isCalibrating}
                className={`btn-tactile px-2 py-0.5 text-[8.5px] gap-1 ${
                  isAutoThreshold ? 'active' : ''
                }`}
              >
                <span className={isAutoThreshold ? 'led-amber' : 'w-1.5 h-1.5 rounded-full bg-slate-600'} />
                <span>{isCalibrating ? 'CALIBRATING...' : isAutoThreshold ? 'ENGAGED' : 'OFF'}</span>
              </button>
            </div>
            <div className="text-[7.5px] font-mono text-slate-400">
              Calibrates threshold to ambient noise floor factoring in padding ({paddingLeft.toFixed(2)}s)
            </div>
          </div>

          {/* Vocal Hesitations & Filler Words Cut (Ehm, Eee...) */}
          <div className="pt-2 border-t border-[var(--border-panel-groove)] flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="text-[8.5px] font-mono font-bold text-[var(--timeline-track-label)] uppercase">
                  CUT HESITATIONS (UM, UH...):
                </span>
                <span className="text-[7.5px] font-mono font-bold text-purple-300 px-1.5 py-0.5 rounded-[2px] bg-purple-950/40 border border-purple-800/50">
                  AI
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleFillerCuts}
                disabled={isDetectingFillers || isCalibrating || isAnalyzing}
                className={`btn-tactile px-2 py-0.5 text-[8.5px] gap-1 ${
                  isFillerCutsActive ? 'active border-purple-500/60 shadow-[0_0_8px_rgba(168,85,247,0.3)]' : ''
                }`}
                title="Automatically detect and cut vocal hesitations (um, uh, erm)"
              >
                <span
                  className={
                    isFillerCutsActive
                      ? 'w-1.5 h-1.5 rounded-full bg-purple-400 shadow-[0_0_6px_rgba(168,85,247,0.9)]'
                      : isDetectingFillers
                      ? 'w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse'
                      : 'w-1.5 h-1.5 rounded-full bg-slate-600'
                  }
                />
                <span>
                  {isDetectingFillers
                    ? (fillerProgress > 0 ? `ANALYZING... ${fillerProgress}%` : 'ANALYZING...')
                    : isFillerCutsActive
                    ? 'ENGAGED'
                    : 'OFF'}
                </span>
              </button>
            </div>

            <div className="flex items-center justify-between text-[7.5px] font-mono">
              <span className="text-slate-400">
                {isFillerCutsActive && fillerStats
                  ? `Removed ${fillerStats.count} vocal hesitations (-${fillerStats.savedSec.toFixed(1)}s)`
                  : 'Phonetically detects and cuts prolonged filler sounds'}
              </span>
              {isFillerCutsActive && fillerStats && (
                <span className="text-purple-300 font-bold">
                  -{fillerStats.savedSec.toFixed(1)}s
                </span>
              )}
            </div>

            {/* Mode switch: UM/UH Only vs + Filler Words */}
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[7px] font-mono text-slate-500 uppercase tracking-tight">FILTER:</span>
              <div className="inline-flex rounded-[2px] panel-inset p-[1px] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  disabled={isDetectingFillers}
                  onClick={() => onFillerModeChange?.('hesitations_only')}
                  className={`px-1.5 py-0.5 text-[7px] font-mono font-bold rounded-[1px] transition-hardware cursor-pointer ${
                    fillerMode === 'hesitations_only'
                      ? 'bg-purple-600/30 text-purple-200 border border-purple-500/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Cut only vocal sounds and hesitations (um, uh, erm, ah)"
                >
                  UM/UH ONLY
                </button>
                <button
                  type="button"
                  disabled={isDetectingFillers}
                  onClick={() => onFillerModeChange?.('all_fillers')}
                  className={`px-1.5 py-0.5 text-[7px] font-mono font-bold rounded-[1px] transition-hardware cursor-pointer ${
                    fillerMode === 'all_fillers'
                      ? 'bg-purple-600/30 text-purple-200 border border-purple-500/50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Also cut verbal filler words and phrases"
                >
                  + FILLER WORDS
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Advanced Rack Controls (Auto-Editor 31 Complete Rack) */
        <div className="p-2.5 rounded-[5px] bg-[var(--timeline-track-lane)] border border-[var(--border-panel-groove)] shadow-panel-bevel space-y-3">
          {/* Threshold & Noise Floor Calibration */}
          <div className="space-y-1">
            <div className="flex justify-between items-center text-[9px] font-mono font-bold text-slate-300 uppercase">
              <span>MANUAL THRESHOLD:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTriggerAutoCalibrate}
                  disabled={isCalibrating}
                  className={`px-1.5 py-0.5 text-[8px] font-mono font-bold rounded-[2px] border ${
                    isAutoThreshold
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/60'
                      : 'bg-[var(--bg-inset)] text-slate-400 border-[var(--border-default)]'
                  }`}
                >
                  {isCalibrating ? 'CALIBRATING...' : isAutoThreshold ? 'AUTO-NOISE ON' : 'AUTO-CALIBRATE'}
                </button>
                <span className="text-amber-400 font-bold">{threshold} dB</span>
              </div>
            </div>
            {/* Milled Fader Track with Film Sprocket Stops */}
            <div className="flex items-center gap-1.5">
              <div
                className="w-1.5 h-3.5 rounded-[1px] bg-[var(--sprocket-hole)] border border-[var(--sprocket-border)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.95)] shrink-0"
                title="Min: -60 dB"
              />
              <div className="relative flex-1 flex items-center">
                <input
                  type="range"
                  min="-60"
                  max="0"
                  step="1"
                  value={threshold}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      threshold: parseInt(e.target.value, 10),
                      isAutoThreshold: false,
                    })
                  }
                  className="skeuo-slider w-full"
                />
              </div>
              <div
                className="w-1.5 h-3.5 rounded-[1px] bg-[var(--sprocket-hole)] border border-[var(--sprocket-border)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.95)] shrink-0"
                title="Max: 0 dB"
              />
            </div>
            {/* Silkscreen Calibration Scale */}
            <div className="px-2.5 flex justify-between text-[7px] font-mono text-[var(--text-silkscreen)] select-none">
              <span>-60</span>
              <span>-45</span>
              <span className="text-[var(--text-accent)] font-bold">-25</span>
              <span>-10</span>
              <span>0 dB</span>
            </div>
            <p className="text-[7.5px] font-mono text-[var(--text-muted)]">
              Dynamic auto-calibration: tunes threshold to noise floor with padding offset ({paddingLeft.toFixed(2)}s).
            </p>
          </div>

          {/* Vocal Hesitations (Um, Uh...) Cut in Advanced Rack */}
          <div className="pt-2 border-t border-[var(--border-panel-groove)] space-y-1">
            <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-300 uppercase">
              <div className="flex items-center gap-1.5">
                <span>CUT VOCAL HESITATIONS:</span>
                <span className="text-[7.5px] font-mono font-bold text-purple-300 px-1.5 py-0.5 rounded-[2px] bg-purple-950/40 border border-purple-800/50">
                  AI
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleFillerCuts}
                disabled={isDetectingFillers || isCalibrating || isAnalyzing}
                className={`px-1.5 py-0.5 text-[8px] font-mono font-bold rounded-[2px] border transition-hardware cursor-pointer ${
                  isFillerCutsActive
                    ? 'bg-purple-900/40 text-purple-200 border-purple-500/60 shadow-[0_0_8px_rgba(168,85,247,0.3)]'
                    : 'bg-[var(--bg-inset)] text-slate-400 border-[var(--border-default)]'
                }`}
              >
                {isDetectingFillers
                  ? (fillerProgress > 0 ? `ANALYZING... ${fillerProgress}%` : 'ANALYZING...')
                  : isFillerCutsActive
                  ? 'ENGAGED'
                  : 'OFF'}
              </button>
            </div>
            <div className="flex items-center justify-between text-[7.5px] font-mono text-slate-400">
              <span>{isFillerCutsActive && fillerStats ? `Removed ${fillerStats.count} vocal hesitations (-${fillerStats.savedSec.toFixed(1)}s)` : 'Phonetically cuts prolonged filler sounds (um, uh, erm)'}</span>
              {isFillerCutsActive && fillerStats && <span className="text-purple-300 font-bold">-{fillerStats.savedSec.toFixed(1)}s</span>}
            </div>
          </div>

          {/* Asymmetric Lead-in & Lead-out Padding (--margin) */}
          <div className="pt-2 border-t border-[var(--border-panel-groove)] space-y-1.5">
            <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-300 uppercase">
              <span>LEAD-IN / LEAD-OUT PADDING (--margin)</span>
              <button
                type="button"
                onClick={() =>
                  onSettingsChange({
                    ...settings,
                    isPaddingLinked: !isPaddingLinked,
                    paddingRight: !isPaddingLinked ? paddingLeft : paddingRight,
                  })
                }
                className="btn-tactile px-1.5 py-0.5 text-[8px] flex items-center gap-1"
                title={isPaddingLinked ? 'Unlink lead-in/lead-out padding' : 'Link lead-in/lead-out padding'}
              >
                {isPaddingLinked ? <LinkIcon className="w-2.5 h-2.5 text-amber-400" /> : <Unlink className="w-2.5 h-2.5 text-slate-400" />}
                <span>{isPaddingLinked ? 'LINKED' : 'ASYMMETRIC'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <div className="flex justify-between text-[8px] font-mono text-[var(--text-secondary)]">
                  <span>LEAD-IN (START):</span>
                  <span className="text-[var(--text-accent)] font-bold">{paddingLeft.toFixed(2)}s</span>
                </div>
                <div className="flex items-center gap-1">
                  <div
                    className="w-1 h-3 rounded-[1px] bg-[var(--sprocket-hole)] border border-[var(--sprocket-border)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.95)] shrink-0"
                    title="0s"
                  />
                  <div className="relative flex-1 flex items-center">
                    <input
                      type="range"
                      min="0"
                      max="2.0"
                      step="0.05"
                      value={paddingLeft}
                      onChange={(e) => handlePaddingLeftChange(parseFloat(e.target.value))}
                      className="skeuo-slider w-full"
                    />
                  </div>
                  <div
                    className="w-1 h-3 rounded-[1px] bg-[var(--sprocket-hole)] border border-[var(--sprocket-border)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.95)] shrink-0"
                    title="2.0s"
                  />
                </div>
                <div className="px-2 flex justify-between text-[6.5px] font-mono text-[var(--text-silkscreen)] select-none">
                  <span>0s</span>
                  <span>0.5s</span>
                  <span className="text-[var(--text-accent)] font-bold">1.0s</span>
                  <span>2.0s</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[8px] font-mono text-[var(--text-secondary)]">
                  <span>LEAD-OUT (END):</span>
                  <span className="text-[var(--text-accent)] font-bold">{paddingRight.toFixed(2)}s</span>
                </div>
                <div className="flex items-center gap-1">
                  <div
                    className="w-1 h-3 rounded-[1px] bg-[var(--sprocket-hole)] border border-[var(--sprocket-border)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.95)] shrink-0"
                    title="0s"
                  />
                  <div className="relative flex-1 flex items-center">
                    <input
                      type="range"
                      min="0"
                      max="2.0"
                      step="0.05"
                      disabled={isPaddingLinked}
                      value={paddingRight}
                      onChange={(e) => handlePaddingRightChange(parseFloat(e.target.value))}
                      className="skeuo-slider w-full"
                    />
                  </div>
                  <div
                    className="w-1 h-3 rounded-[1px] bg-[var(--sprocket-hole)] border border-[var(--sprocket-border)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.95)] shrink-0"
                    title="2.0s"
                  />
                </div>
                <div className="px-2 flex justify-between text-[6.5px] font-mono text-[var(--text-silkscreen)] select-none">
                  <span>0s</span>
                  <span>0.5s</span>
                  <span className="text-[var(--text-accent)] font-bold">1.0s</span>
                  <span>2.0s</span>
                </div>
              </div>
            </div>
          </div>

          {/* Auto-Editor 31 Core Smoothing (--smooth mincut,minclip) */}
          <div className="pt-2 border-t border-[var(--border-panel-groove)] space-y-2">
            <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-300 uppercase">
              <span>CORE SMOOTHING ENGINE (--smooth)</span>
              <span className="text-[8px] font-mono text-amber-400">
                {minSilenceDuration.toFixed(2)}s / {minClipDuration.toFixed(2)}s
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[8px] font-mono text-slate-400">
                <span>MIN SILENCE CUT (MIN-CUT):</span>
                <span className="text-amber-400 font-bold">{minSilenceDuration.toFixed(2)}s</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {MIN_CUT_STEPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSettingsChange({ ...settings, minSilenceDuration: s })}
                    className={`btn-tactile text-[8px] h-5 ${minSilenceDuration === s ? 'active' : ''}`}
                  >
                    {s}s
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[8px] font-mono text-slate-400">
                <span>MIN SPEECH CLIP (MIN-CLIP):</span>
                <span className="text-amber-400 font-bold">{minClipDuration.toFixed(2)}s</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {MIN_CLIP_STEPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSettingsChange({ ...settings, minClipDuration: s })}
                    className={`btn-tactile text-[8px] h-5 ${minClipDuration === s ? 'active' : ''}`}
                  >
                    {s}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Timeline Timebase / Frame Rate (--time-base) */}
          <div className="pt-2 border-t border-[var(--border-panel-groove)] space-y-1">
            <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-300 uppercase">
              <span>TIMELINE TIMEBASE (--time-base)</span>
              <span className="text-[8px] font-mono text-amber-400 font-bold">{timebase.toUpperCase()}</span>
            </div>
            <select
              value={timebase}
              onChange={(e) => onSettingsChange({ ...settings, timebase: e.target.value })}
              className="w-full bg-[var(--well-inset)] border border-[var(--border-default)] rounded-[3px] px-2 py-1 text-xs font-mono text-slate-200 focus:border-amber-500 focus:outline-none"
            >
              {TIMEBASE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Silence Action Mode (--when-silent) */}
          <div className="pt-2 border-t border-[var(--border-panel-groove)] space-y-1.5">
            <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-300 uppercase">
              <span>SILENCE ACTION (--when-silent)</span>
              <span className="text-[8px] font-mono text-amber-400 font-bold">
                {silenceAction === 'speedup' ? `TIMELAPSE (${speedFactor}x)` : 'CUT & RIPPLE'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSettingsChange({ ...settings, silenceAction: 'cut' })}
                className={`px-2 py-1 text-[9px] font-mono font-bold rounded-[2px] border transition-colors flex items-center justify-center gap-1.5 ${
                  silenceAction === 'cut'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-sm'
                    : 'bg-[var(--bg-inset)] text-slate-400 border-[var(--border-default)]'
                }`}
              >
                <Scissors className="w-3 h-3 text-amber-400" />
                <span>CUT (DELETE)</span>
              </button>
              <button
                type="button"
                onClick={() => onSettingsChange({ ...settings, silenceAction: 'speedup' })}
                className={`px-2 py-1 text-[9px] font-mono font-bold rounded-[2px] border transition-colors flex items-center justify-center gap-1.5 ${
                  silenceAction === 'speedup'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/60 shadow-sm'
                    : 'bg-[var(--bg-inset)] text-slate-400 border-[var(--border-default)]'
                }`}
              >
                <FastForward className="w-3 h-3 text-amber-400" />
                <span>SPEED-UP</span>
              </button>
            </div>

            {silenceAction === 'speedup' && (
              <div className="grid grid-cols-4 gap-1 pt-0.5">
                {[2, 4, 8, 16].map((factor) => (
                  <button
                    key={factor}
                    type="button"
                    onClick={() => onSettingsChange({ ...settings, speedFactor: factor })}
                    className={`btn-tactile text-[8.5px] h-5 ${speedFactor === factor ? 'active' : ''}`}
                  >
                    {factor}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Cross-Dissolve Transitions (--transition) */}
          <div className="pt-2 border-t border-[var(--border-panel-groove)] space-y-1.5">
            <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-300 uppercase">
              <span>CROSS-DISSOLVE (--transition)</span>
              <span className="text-[8px] font-mono text-amber-400 font-bold">
                {crossDissolveDuration > 0 ? `${Math.round(crossDissolveDuration * 1000)}ms` : 'OFF'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {[0, 0.1, 0.2, 0.3, 0.5].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSettingsChange({ ...settings, crossDissolveDuration: d })}
                  className={`btn-tactile text-[8px] h-5 ${crossDissolveDuration === d ? 'active' : ''}`}
                >
                  {d === 0 ? 'OFF' : `${Math.round(d * 1000)}ms`}
                </button>
              ))}
            </div>
          </div>

          {/* Multi-Track Audio Stream Selector (--edit audio:...,stream=X) */}
          {audioStreams && audioStreams.length > 1 && (
            <div className="pt-2 border-t border-[var(--border-panel-groove)] space-y-1">
              <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-300 uppercase">
                <span>AUDIO DETECTION STREAM</span>
                <span className="text-[8px] font-mono text-amber-400 font-bold">
                  {audioTrackIndex === undefined ? 'ALL STREAMS' : `TRACK #${audioTrackIndex + 1}`}
                </span>
              </div>
              <select
                value={audioTrackIndex === undefined ? '' : String(audioTrackIndex)}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    audioTrackIndex: e.target.value === '' ? undefined : parseInt(e.target.value, 10),
                  })
                }
                className="w-full bg-[var(--well-inset)] border border-[var(--border-default)] rounded-[3px] px-2 py-1 text-xs font-mono text-slate-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="">All Audio Tracks (Mixed)</option>
                {audioStreams.map((stream) => (
                  <option key={stream.streamIndex} value={stream.streamIndex}>
                    Track {stream.index + 1}: {stream.title || stream.codec.toUpperCase()} ({stream.channels} ch)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
