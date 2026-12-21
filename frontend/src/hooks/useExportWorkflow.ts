import { useState, useMemo, useCallback } from 'react';
import { SelectedFile } from '@/global';
import { SilenceSettings, CutRange } from '../types/timeline';

export const getOutputExtension = (format: string, inputPath?: string): string => {
  switch (format) {
    case 'after-effects':
    case 'aftereffects':
      return '.aep';
    case 'premiere':
      return '.prproj';
    case 'final-cut-pro':
    case 'resolve-fcpxml':
    case 'davinci-fcpxml':
      return '.fcpxml';
    case 'davinci':
    case 'davinci-xml':
    case 'resolve':
    case 'resolve-fcp7':
    case 'vegas':
    case 'sony-vegas':
      return '.xml';
    case 'kdenlive':
      return '.kdenlive';
    case 'shotcut':
      return '.mlt';
    case 'clipchamp':
      return '.json';
    case 'audio':
      return '.wav';
    case 'json':
      return '.json';
    default:
      if (inputPath) {
        const match = inputPath.match(/\.[^/.]+$/);
        if (match) return match[0];
      }
      return '.mp4';
  }
};

export interface ExportAlert {
  message: string;
  type: 'normal' | 'error' | 'success' | null;
  filePath?: string;
  undoAction?: () => void;
}

export interface UseExportWorkflowProps {
  selectedFile: SelectedFile | null;
  silenceSettings: SilenceSettings;
  cutRanges: CutRange[];
}

export interface UseExportWorkflowReturn {
  exportPath: string;
  setExportPath: React.Dispatch<React.SetStateAction<string>>;
  exportAs: string;
  setExportAs: React.Dispatch<React.SetStateAction<string>>;
  videoCodec: string;
  setVideoCodec: React.Dispatch<React.SetStateAction<string>>;
  audioCodec: string;
  setAudioCodec: React.Dispatch<React.SetStateAction<string>>;
  videoQualityCrf: number;
  setVideoQualityCrf: React.Dispatch<React.SetStateAction<number>>;
  audioTrackMode: 'mix' | 'separate';
  setAudioTrackMode: React.Dispatch<React.SetStateAction<'mix' | 'separate'>>;
  audioNormalize: 'off' | 'ebu' | 'peak';
  setAudioNormalize: React.Dispatch<React.SetStateAction<'off' | 'ebu' | 'peak'>>;
  openWhenDone: boolean;
  setOpenWhenDone: React.Dispatch<React.SetStateAction<boolean>>;
  commandString: string;
  alert: ExportAlert | null;
  setAlert: React.Dispatch<React.SetStateAction<ExportAlert | null>>;
  runExport: (setIsProcessing: (val: boolean) => void, setProgress: (val: number) => void) => Promise<void>;
}

export function useExportWorkflow({
  selectedFile,
  silenceSettings,
  cutRanges,
}: UseExportWorkflowProps): UseExportWorkflowReturn {
  const [exportPath, setExportPath] = useState('');
  const [exportAs, setExportAs] = useState('premiere');
  const [videoCodec, setVideoCodec] = useState('auto');
  const [audioCodec, setAudioCodec] = useState('auto');
  const [videoQualityCrf, setVideoQualityCrf] = useState(21);
  const [audioTrackMode, setAudioTrackMode] = useState<'mix' | 'separate'>('mix');
  const [audioNormalize, setAudioNormalize] = useState<'off' | 'ebu' | 'peak'>('off');
  const [openWhenDone, setOpenWhenDone] = useState(false);
  const [alert, setAlert] = useState<ExportAlert | null>(null);

  const commandString = useMemo(() => {
    if (!selectedFile) {
      return 'auto-editor <input-file> --export premiere --margin 0.2s --edit audio:threshold=-25dB -o <output-path>';
    }
    const baseExt = getOutputExtension(exportAs, selectedFile.path);
    const baseName = selectedFile.name.replace(/\.[^/.]+$/, '');
    const outName = `${baseName}_edited${baseExt}`;
    const fullOut = exportPath ? `${exportPath}/${outName}` : outName;

    const isAfterEffects = exportAs === 'after-effects' || exportAs === 'aftereffects';
    if (isAfterEffects) {
      return `TrimBin After Effects Exporter: Generates Project (.aep) -> "${fullOut}"`;
    }

    const parts = ['auto-editor', `"${selectedFile.path}"`, '--export', exportAs];

    if (silenceSettings.isPaddingLinked || silenceSettings.paddingLeft === silenceSettings.paddingRight) {
      parts.push('--margin', `${silenceSettings.paddingLeft}s`);
    } else {
      parts.push('--margin', `"${silenceSettings.paddingLeft}s,${silenceSettings.paddingRight}s"`);
    }

    const streamParam = (silenceSettings.audioTrackIndex !== undefined && silenceSettings.audioTrackIndex >= 0)
      ? `,stream=${silenceSettings.audioTrackIndex}`
      : '';

    if (cutRanges.length > 0) {
      parts.push('--edit', 'none');
      const maxDisplayCuts = Math.min(cutRanges.length, 10);
      for (let i = 0; i < maxDisplayCuts; i++) {
        parts.push('--cut-out', `"${cutRanges[i].start}s,${cutRanges[i].end}s"`);
      }
      if (cutRanges.length > 10) {
        parts.push(`... (+${cutRanges.length - 10} cuts)`);
      }
    } else if (silenceSettings.isAutoThreshold) {
      parts.push('--edit', streamParam ? `audio:stream=${silenceSettings.audioTrackIndex}` : 'audio');
    } else {
      parts.push('--edit', `audio:threshold=${silenceSettings.threshold}dB${streamParam}`);
    }

    if (silenceSettings.silenceAction === 'speedup') {
      parts.push('--when-silent', `speed:${silenceSettings.speedFactor || 4}`);
    }

    if (silenceSettings.crossDissolveDuration && silenceSettings.crossDissolveDuration > 0) {
      parts.push('--transition', `dissolve:${silenceSettings.crossDissolveDuration}s`);
    }

    if (audioTrackMode === 'mix') {
      parts.push('--mix-audio-streams');
    }

    if (audioNormalize !== 'off') {
      parts.push('--audio-normalize', audioNormalize);
    }

    if (videoCodec !== 'auto') {
      parts.push('--video-codec', videoCodec);
    }
    if (audioCodec !== 'auto') {
      parts.push('--audio-codec', audioCodec);
    }
    if (!openWhenDone) {
      parts.push('--no-open');
    }
    parts.push('-o', `"${fullOut}"`);

    return parts.join(' ');
  }, [selectedFile, exportAs, silenceSettings, videoCodec, audioCodec, audioNormalize, openWhenDone, exportPath, cutRanges]);

  const runExport = useCallback(
    async (setIsProcessing: (val: boolean) => void, setProgress: (val: number) => void) => {
      if (!selectedFile) {
        setAlert({
          message: 'Please select a video file to process first.',
          type: 'error',
        });
        return;
      }

      setIsProcessing(true);
      setProgress(0);
      setAlert(null);

      const baseExt = getOutputExtension(exportAs, selectedFile.path);
      const baseName = selectedFile.name.replace(/\.[^/.]+$/, '');
      const outName = `${baseName}_edited${baseExt}`;
      const fullOut = exportPath ? `${exportPath}/${outName}` : outName;

      const customExportArgs: string[] = [];

      if (audioTrackMode === 'mix') {
        customExportArgs.push('--mix-audio-streams');
      }

      try {
        const result = await window.electron.runCommand({
          inputFile: selectedFile.path,
          exportFormat: exportAs,
          ...silenceSettings,
          loudness: silenceSettings.threshold,
          margin: silenceSettings.paddingLeft,
          videoCodec,
          audioCodec,
          openWhenDone,
          outputFolder: exportPath,
          outputFilePath: fullOut,
          cutRanges: cutRanges.length > 0 ? cutRanges : undefined,
          customArgs: customExportArgs,
          silenceAction: silenceSettings.silenceAction,
          speedFactor: silenceSettings.speedFactor,
          crossDissolveDuration: silenceSettings.crossDissolveDuration,
          audioTrackIndex: silenceSettings.audioTrackIndex,
          audioNormalize,
          audioTrackMode,
          timebase: silenceSettings.timebase,
        });

        if (result.success) {
          const isAfterEffects = exportAs === 'after-effects' || exportAs === 'aftereffects';
          const isResolve = exportAs === 'davinci';
          const isVegas = exportAs === 'vegas' || exportAs === 'sony-vegas';
          let successMsg = `Export completed successfully! Saved to: ${fullOut}`;
          if (isAfterEffects) {
            successMsg = `Exported for Adobe After Effects! Project saved to: ${fullOut}`;
          } else if (exportAs === 'premiere') {
            successMsg = `Exported for Adobe Premiere Pro! Project saved to: ${fullOut}`;
          } else if (isResolve) {
            successMsg = 'Exported for DaVinci Resolve! In DaVinci: open a project and press Cmd+Shift+I (or drag file into Media Pool).';
          } else if (isVegas) {
            successMsg = `Exported for VEGAS Pro! In VEGAS Pro: File > Import > Final Cut Pro 7 / Premiere XML (*.xml). Saved to: ${fullOut}`;
          }
          setAlert({
            message: successMsg,
            type: 'success',
            filePath: fullOut,
          });
        } else {
          setAlert({
            message: result.message || "Export error occurred.",
            type: 'error',
          });
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Unexpected error during export.";
        console.error('Export execution error:', err);
        setAlert({
          message,
          type: 'error',
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [selectedFile, exportAs, exportPath, silenceSettings, videoCodec, audioCodec, audioNormalize, openWhenDone, cutRanges, audioTrackMode]
  );

  return {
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
  };
}
