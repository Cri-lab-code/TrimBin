import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { findAutoEditorBinary, findAutoEditorBinaryAsync, getAugmentedEnv, loadEnginePaths } from './binaryFinder';
import { parseCutXml, CutTimelineData } from './cutParser';
import { sanitizeAudioForAutoEditor, getMediaMetadata } from './ffmpegService';
import { normalizePathForSystem } from './pathUtils';
import { getTrackedTempPath, deleteTempFile, deleteTempFileSync } from './tempFileManager';
import {
  trackChildProcess,
  createLineSplitter,
  parseAutoEditorProgressLine,
  resolveSpawnTarget,
  formatElapsed,
} from './processTracker';
import {
  getExportExtension,
  openTargetNLE,
  fixXmlForDaVinciAndPremiere,
  fixKdenliveProject,
  fixShotcutProject,
  generateAfterEffectsJsx,
  computeKeptSegmentsFromCuts,
  AeCutSegment,
} from './nlePatcher';

export interface AnalyzeCutsPayload {
  inputFile: string;
  duration?: number;
  loudness?: number;
  margin?: number;
  paddingLeft?: number;
  paddingRight?: number;
  isPaddingLinked?: boolean;
  minSilenceDuration?: number;
  minClipDuration?: number;
  isAutoThreshold?: boolean;
  silenceAction?: 'cut' | 'speedup';
  speedFactor?: number;
  crossDissolveDuration?: number;
  audioTrackIndex?: number;
  timebase?: string;
}

export interface CutRangeItem {
  start: number;
  end: number;
  reason?: 'silence' | 'deleted_clip';
  action?: 'cut' | 'speedup';
  speed?: number;
}

export interface RunCommandOptions {
  inputFile?: string;
  exportFormat?: string;
  loudness?: number;
  margin?: number;
  paddingLeft?: number;
  paddingRight?: number;
  isPaddingLinked?: boolean;
  minSilenceDuration?: number;
  minClipDuration?: number;
  isAutoThreshold?: boolean;
  outputFolder?: string;
  outputFilePath?: string;
  videoCodec?: string;
  audioCodec?: string;
  openWhenDone?: boolean;
  customArgs?: string[];
  cutRanges?: CutRangeItem[];
  duration?: number;
  silenceAction?: 'cut' | 'speedup';
  speedFactor?: number;
  crossDissolveDuration?: number;
  audioTrackIndex?: number;
  audioNormalize?: 'off' | 'ebu' | 'peak';
  audioTrackMode?: 'mix' | 'separate';
  timebase?: string;
}

export async function analyzeCuts(
  payload: AnalyzeCutsPayload,
  onProgress?: (percent: number) => void,
  onLog?: (line: string) => void
): Promise<{ success: boolean; timeline: CutTimelineData }> {
  if (payload.inputFile) payload.inputFile = normalizePathForSystem(payload.inputFile);
  const binaryInfo = await findAutoEditorBinaryAsync();
  if (!binaryInfo.available || !binaryInfo.path) {
    throw new Error(binaryInfo.error || 'Export failed: auto-editor binary missing.');
  }

  const {
    inputFile,
    duration,
    loudness = -25,
    margin = 0.2,
    paddingLeft = margin,
    paddingRight = margin,
    isPaddingLinked = true,
    isAutoThreshold = false,
  } = payload;

  if (!fs.existsSync(inputFile)) {
    throw new Error(`File not found: ${inputFile}`);
  }

  const tempXmlPath = getTrackedTempPath('cuts', 'xml', 'trimbin_previews');
  // Remove any stale temp output before spawning so auto-editor never prompts to overwrite
  fs.rmSync(tempXmlPath, { force: true });

  // In auto-editor 31+, --smooth defaults to 0.2s,0.1s.
  // Older auto-editor versions (e.g. 29.x) do not support --smooth.
  const majorVer = binaryInfo.version ? parseInt(binaryInfo.version.split('.')[0], 10) : 0;
  const supportsSmooth = majorVer >= 31;
  const minSil = payload.minSilenceDuration ?? 0;
  const minClp = payload.minClipDuration ?? 0;
  const smoothVal = (minSil > 0 || minClp > 0) ? `${minSil}s,${minClp}s` : '0';

  const streamParam = (payload.audioTrackIndex !== undefined && payload.audioTrackIndex >= 0)
    ? `,stream=${payload.audioTrackIndex}`
    : '';

  const buildArgs = (mediaPath: string) => {
    const args: string[] = [
      mediaPath,
      '--export', 'premiere',
      '--no-open',
      '--progress', 'machine',
      '-o', tempXmlPath,
    ];

    if (supportsSmooth) {
      args.push('--smooth', smoothVal);
    }

    if (payload.timebase && payload.timebase !== 'auto') {
      args.push('--time-base', payload.timebase);
    }

    if (isPaddingLinked || paddingLeft === paddingRight) {
      args.push('--margin', `${paddingLeft}s`);
    } else {
      args.push('--margin', `${paddingLeft}s,${paddingRight}s`);
    }

    if (isAutoThreshold && loudness === undefined) {
      args.push('--edit', streamParam ? `audio:stream=${payload.audioTrackIndex}` : 'audio');
    } else {
      args.push('--edit', `audio:threshold=${loudness}dB${streamParam}`);
    }

    return args;
  };

  const executeAutoEditorRun = (
    targetFile: string,
    phaseLabel: string
  ): Promise<{ success: boolean; xmlData?: string; error?: string }> => {
    return new Promise((resolve) => {
      fs.rmSync(tempXmlPath, { force: true });
      const runArgs = buildArgs(targetFile);
      let execPath = binaryInfo.path!;
      if (execPath.includes(' -m auto_editor')) {
        execPath = execPath.split(' ')[0];
        runArgs.unshift('-m', 'auto_editor');
      }

      const env = getAugmentedEnv();
      const startedAt = Date.now();
      let lastLogAt = 0;
      let lastStage = '';
      let outputTail = '';
      const appendTail = (line: string) => {
        const next = outputTail.length > 0 ? `${outputTail}\n${line}` : line;
        outputTail = next.length > 64 * 1024 ? next.slice(next.length - 64 * 1024) : next;
      };

      onLog?.(
        `[auto-editor] ${phaseLabel}: v${binaryInfo.version || 'unknown'} threshold=${loudness}dB margin=${paddingLeft}s\n`
      );

      const target = resolveSpawnTarget(execPath, runArgs);
      const child = spawn(target.command, target.args, {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        shell: target.shell,
      });
      trackChildProcess(child);

      const handleLine = (line: string) => {
        const parsed = parseAutoEditorProgressLine(line);
        if (parsed) {
          const now = Date.now();
          if (parsed.percent !== undefined) {
            onProgress?.(parsed.percent);
          }
          const stageChanged = Boolean(parsed.stage && parsed.stage !== lastStage);
          if (parsed.stage) lastStage = parsed.stage;
          if (stageChanged || now - lastLogAt >= 450) {
            lastLogAt = now;
            const pctText = parsed.percent !== undefined ? ` ${parsed.percent.toFixed(1)}%` : '';
            const stageText = parsed.stage || 'Analyzing';
            onLog?.(`[auto-editor] ${stageText}${pctText} (${formatElapsed(startedAt)})\n`);
          }
          return;
        }
        appendTail(line);
        const now = Date.now();
        if (now - lastLogAt >= 450 || /error|empty|failed|invalid/i.test(line)) {
          lastLogAt = now;
          onLog?.(`[auto-editor] ${line} (${formatElapsed(startedAt)})\n`);
        }
      };

      const outSplitter = createLineSplitter(handleLine);
      const errSplitter = createLineSplitter(handleLine);

      child.stdout?.on('data', (d: Buffer) => outSplitter.push(d));
      child.stderr?.on('data', (d: Buffer) => errSplitter.push(d));

      child.on('error', (err) => {
        onLog?.(`[auto-editor] Spawn error: ${err.message}\n`);
        resolve({ success: false, error: err.message });
      });

      child.on('close', (code) => {
        outSplitter.flush();
        errSplitter.flush();
        if (code === 0 && fs.existsSync(tempXmlPath)) {
          try {
            const xml = fs.readFileSync(tempXmlPath, 'utf8');
            onLog?.(`[auto-editor] ${phaseLabel} finished (${formatElapsed(startedAt)})\n`);
            resolve({ success: true, xmlData: xml });
          } catch (e: unknown) {
            const errMsg = e instanceof Error ? e.message : String(e);
            resolve({ success: false, error: errMsg });
          }
        } else {
          onLog?.(`[auto-editor] ${phaseLabel} exited with code ${code} (${formatElapsed(startedAt)})\n`);
          resolve({ success: false, error: outputTail.trim() || `Exit code ${code}` });
        }
      });
    });
  };

  onProgress?.(5);

  let runResult = await executeAutoEditorRun(inputFile, 'Analyzing cuts');
  let tempSanitizedFile: string | null = null;

  // If direct analysis failed (e.g. non-standard container or audio codec), attempt fallback via sanitized audio
  if (!runResult.success) {
    try {
      onLog?.('[auto-editor] Direct analysis failed; extracting clean audio via FFmpeg fallback...\n');
      const sanitized = await sanitizeAudioForAutoEditor(inputFile, onLog);
      if (sanitized.isTemp) {
        tempSanitizedFile = sanitized.targetPath;
        runResult = await executeAutoEditorRun(sanitized.targetPath, 'Analyzing extracted audio');
      } else {
        onLog?.('[auto-editor] Audio fallback did not produce a temp file; keeping primary error.\n');
      }
    } catch (fallbackErr: unknown) {
      const msg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      onLog?.(`[auto-editor] Audio fallback error: ${msg}\n`);
    }
  }

  // Cleanup temporary files
  await deleteTempFile(tempXmlPath);
  if (tempSanitizedFile) {
    await deleteTempFile(tempSanitizedFile);
  }

  if (runResult.success && runResult.xmlData) {
    const timeline = parseCutXml(
      runResult.xmlData,
      duration,
      !supportsSmooth ? { minSilenceDuration: minSil, minClipDuration: minClp } : undefined
    );
    onProgress?.(100);
    return { success: true, timeline };
  }

  const fullErr = runResult.error || 'Unknown analysis error';
  let msg = `Cut analysis failed`;
  if (fullErr.includes('Timeline is empty')) {
    msg = `No speech detected at ${loudness} dB: entire video is considered silence (Timeline is empty). Try a lower threshold (e.g. -25 dB or -20 dB) or enable Auto-Calibration.`;
  } else if (fullErr.includes('Could not open input file') || fullErr.includes('Invalid')) {
    msg = `Unable to open file for analysis: unsupported format or corrupted file.`;
  } else if (fullErr) {
    const lastLine = fullErr.split('\n').filter(l => l.trim().length > 0).pop() || '';
    if (lastLine) msg = `Cut analysis failed (${lastLine})`;
  }
  throw new Error(msg);
}

export async function generatePreview(
  payload: { inputFile: string; loudness: number; margin: number },
  onProgress?: (percent: number) => void,
  onLog?: (line: string) => void
): Promise<{ success: boolean; previewPath: string; mediaUrl: string }> {
  const binaryInfo = await findAutoEditorBinaryAsync();
  if (!binaryInfo.available || !binaryInfo.path) {
    throw new Error(binaryInfo.error || 'Export failed: auto-editor binary missing.');
  }

  const { inputFile, loudness = -25, margin = 0.2 } = payload;
  if (!fs.existsSync(inputFile)) {
    throw new Error(`File not found: ${inputFile}`);
  }

  const previewFilePath = getTrackedTempPath('preview', 'mp4', 'trimbin_previews');
  fs.rmSync(previewFilePath, { force: true });

  const finalArgs: string[] = [
    inputFile,
    '-res', '256,144',
    '--export', 'default',
    '--margin', `${margin}s`,
    '--edit', `audio:threshold=${loudness}dB`,
    '--progress', 'machine',
    '--no-open',
    '-o', previewFilePath,
  ];

  let executable = binaryInfo.path;
  if (executable.includes(' -m auto_editor')) {
    executable = executable.split(' ')[0];
    finalArgs.unshift('-m', 'auto_editor');
  }

  const env = getAugmentedEnv();
  const startedAt = Date.now();
  let lastLogAt = 0;
  onProgress?.(0);
  onLog?.(`[auto-editor] Generating low-res preview...\n`);

  return new Promise((resolve, reject) => {
    let outputTail = '';
    const target = resolveSpawnTarget(executable, finalArgs);
    const child = spawn(target.command, target.args, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: target.shell,
    });
    trackChildProcess(child);

    const handleLine = (line: string) => {
      const parsed = parseAutoEditorProgressLine(line);
      if (parsed) {
        if (parsed.percent !== undefined) onProgress?.(parsed.percent);
        const now = Date.now();
        if (now - lastLogAt >= 450) {
          lastLogAt = now;
          const pctText = parsed.percent !== undefined ? ` ${parsed.percent.toFixed(1)}%` : '';
          onLog?.(`[auto-editor] ${parsed.stage || 'Preview'}${pctText} (${formatElapsed(startedAt)})\n`);
        }
        return;
      }
      const next = outputTail.length > 0 ? `${outputTail}\n${line}` : line;
      outputTail = next.length > 64 * 1024 ? next.slice(next.length - 64 * 1024) : next;
    };

    const outSplitter = createLineSplitter(handleLine);
    const errSplitter = createLineSplitter(handleLine);

    child.stdout?.on('data', (d: Buffer) => outSplitter.push(d));
    child.stderr?.on('data', (d: Buffer) => errSplitter.push(d));

    child.on('error', (err) => reject(err));

    child.on('close', (code) => {
      outSplitter.flush();
      errSplitter.flush();
      if (code === 0 && fs.existsSync(previewFilePath)) {
        onProgress?.(100);
        onLog?.(`[auto-editor] Preview complete (${formatElapsed(startedAt)})\n`);
        resolve({
          success: true,
          previewPath: previewFilePath,
          mediaUrl: `media://local/?path=${encodeURIComponent(previewFilePath)}`,
        });
      } else {
        const fullErr = outputTail.trim();
        let msg = `Preview generation failed with code ${code}`;
        if (fullErr.includes('Timeline is empty')) {
          msg = `No audio detected at ${loudness} dB (Timeline is empty).`;
        } else if (fullErr.includes('Could not open input file') || fullErr.includes('Invalid')) {
          msg = `Unable to open file for preview: corrupted or unsupported format.`;
        }
        reject(new Error(msg));
      }
    });
  });
}

/**
 * Creates an auto-editor v1 timeline file from an array of cut ranges.
 * This completely avoids the Windows CreateProcess 32,767 character limit (spawn ENAMETOOLONG)
 * and works identically and stably across Windows, macOS, and Linux.
 */
export async function createV1TimelineFromCuts(
  inputFile: string,
  cuts: CutRangeItem[],
  knownDuration?: number,
  options?: {
    silenceAction?: 'cut' | 'speedup';
    speedFactor?: number;
    timebase?: string;
  }
): Promise<string> {
  let duration = knownDuration;
  let detectedFps = 30;
  let detectedTimebase = '30/1';

  try {
    const meta = await getMediaMetadata(inputFile);
    if (!duration || duration <= 0) {
      duration = meta.duration;
    }
    if (meta.fps && meta.fps > 0) {
      detectedFps = meta.fps;
    }
    if (meta.timebase) {
      detectedTimebase = meta.timebase;
    }
  } catch {}

  // Override if user explicitly selected a timebase (e.g. 24, 25, 29.97, 30, 50, 60)
  if (options?.timebase && options.timebase !== 'auto') {
    switch (options.timebase) {
      case '24':
        detectedTimebase = '24/1';
        detectedFps = 24;
        break;
      case '25':
        detectedTimebase = '25/1';
        detectedFps = 25;
        break;
      case '29.97':
        detectedTimebase = '30000/1001';
        detectedFps = 30000 / 1001;
        break;
      case '30':
        detectedTimebase = '30/1';
        detectedFps = 30;
        break;
      case '50':
        detectedTimebase = '50/1';
        detectedFps = 50;
        break;
      case '60':
        detectedTimebase = '60/1';
        detectedFps = 60;
        break;
    }
  }

  // If duration is still unknown, estimate from the last cut + 1 second
  if (!duration || duration <= 0) {
    duration = cuts.reduce((max, c) => Math.max(max, c.end), 0) + 1.0;
  }

  // Sort and process cuts to determine speed per slice
  const sortedCuts = [...cuts]
    .filter((c) => !isNaN(c.start) && !isNaN(c.end) && c.end > c.start)
    .sort((a, b) => a.start - b.start);

  const processedCuts: { start: number; end: number; speed: number }[] = [];
  for (const cut of sortedCuts) {
    const isCutAction = cut.action === 'cut' || cut.reason === 'deleted_clip';
    const isSpeedup = !isCutAction && (cut.action === 'speedup' || options?.silenceAction === 'speedup');
    const speed = isSpeedup ? (cut.speed || options?.speedFactor || 4.0) : 99999.0;

    if (processedCuts.length === 0) {
      processedCuts.push({ start: cut.start, end: cut.end, speed });
    } else {
      const prev = processedCuts[processedCuts.length - 1];
      if (cut.start <= prev.end && prev.speed === speed) {
        prev.end = Math.max(prev.end, cut.end);
      } else {
        processedCuts.push({ start: cut.start, end: cut.end, speed });
      }
    }
  }

  const fps = detectedFps;
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const chunks: [number, number, number][] = [];
  let currentFrame = 0;

  for (const cut of processedCuts) {
    const cutStartFrame = Math.min(totalFrames, Math.max(0, Math.round(cut.start * fps)));
    const cutEndFrame = Math.min(totalFrames, Math.max(cutStartFrame, Math.round(cut.end * fps)));

    if (cutStartFrame > currentFrame) {
      // Kept section (normal speed 1.0)
      chunks.push([currentFrame, cutStartFrame, 1.0]);
    }
    if (cutEndFrame > cutStartFrame) {
      // Cut or Speedup section
      chunks.push([cutStartFrame, cutEndFrame, cut.speed]);
    }
    currentFrame = Math.max(currentFrame, cutEndFrame);
  }

  if (currentFrame < totalFrames) {
    // Kept section until the end of the video
    chunks.push([currentFrame, totalFrames, 1.0]);
  }

  const v1Data = {
    version: '1',
    source: path.resolve(inputFile),
    timebase: detectedTimebase,
    chunks,
  };

  const tempV1Path = getTrackedTempPath('timeline', 'v1', 'trimbin_timelines');
  fs.writeFileSync(tempV1Path, JSON.stringify(v1Data, null, 2), 'utf8');

  return tempV1Path;
}

export async function runAutoEditorCommand(
  payload: string[] | RunCommandOptions,
  defaultOutputDir: string,
  callbacks: {
    onOutput: (text: string) => void;
    onProgress: (percent: number) => void;
  }
): Promise<{ success: boolean; message: string; output: string }> {
  const binaryInfo = await findAutoEditorBinaryAsync();
  if (!binaryInfo.available || !binaryInfo.path) {
    throw new Error(binaryInfo.error || 'auto-editor binary not found. Please install auto-editor v29+.');
  }

  let finalArgs: string[] = [];
  let executable = binaryInfo.path;
  let tempTimelineFile: string | null = null;

  let isModuleExecution = false;
  if (executable.includes(' -m auto_editor')) {
    const parts = executable.split(' ');
    executable = parts[0];
    isModuleExecution = true;
  }

  // Strict binary whitelist security check
  const baseExec = path.basename(executable).toLowerCase();
  const configuredAutoEditor = loadEnginePaths().autoEditorPath;
  const isAllowedExec =
    baseExec === 'auto-editor' ||
    baseExec === 'auto-editor.exe' ||
    baseExec.startsWith('python') ||
    baseExec === 'py' ||
    baseExec === 'py.exe' ||
    (configuredAutoEditor && path.resolve(executable) === path.resolve(configuredAutoEditor));

  if (!isAllowedExec) {
    throw new Error(`Security violation: unauthorized executable "${executable}".`);
  }

  if (Array.isArray(payload)) {
    for (const arg of payload) {
      if (typeof arg !== 'string' || /[\x00-\x1f\x7f]/.test(arg)) {
        throw new Error('Security violation: invalid character in argument.');
      }
    }
  }

  if (isModuleExecution) {
    finalArgs.push('-m', 'auto_editor');
  }

  let openWhenDone = false;
  let activeExportFormat = 'premiere';
  let destinationPath: string | undefined = undefined;
  let activeCrossDissolveDuration = 0;
  let activeAudioTrackMode: 'mix' | 'separate' = 'mix';

  if (Array.isArray(payload)) {
    let rawArgs = [...payload];
    if (rawArgs.length > 0 && (rawArgs[0] === 'auto_editor' || rawArgs[0] === 'auto-editor')) {
      rawArgs.shift();
    }
    const cutOutCount = rawArgs.filter((a) => a === '--cut-out').length;
    if (cutOutCount > 10) {
      let inputFileFromArgs: string | null = null;
      const extractedCuts: { start: number; end: number }[] = [];
      const nonCutArgs: string[] = [];

      for (let i = 0; i < rawArgs.length; i++) {
        if (rawArgs[i] === '--cut-out' && i + 1 < rawArgs.length) {
          const val = rawArgs[i + 1].replace(/s/g, '').trim();
          const [sStr, eStr] = val.split(',');
          const s = parseFloat(sStr);
          const e = parseFloat(eStr);
          if (!isNaN(s) && !isNaN(e)) {
            extractedCuts.push({ start: s, end: e });
          }
          i++;
        } else if (rawArgs[i] === '--edit' && i + 1 < rawArgs.length && rawArgs[i + 1] === 'none') {
          i++;
        } else if (!inputFileFromArgs && !rawArgs[i].startsWith('-') && fs.existsSync(rawArgs[i])) {
          inputFileFromArgs = rawArgs[i];
        } else {
          nonCutArgs.push(rawArgs[i]);
        }
      }

      if (inputFileFromArgs && extractedCuts.length > 0) {
        tempTimelineFile = await createV1TimelineFromCuts(inputFileFromArgs, extractedCuts);
        finalArgs.push(tempTimelineFile, ...nonCutArgs);
      } else {
        finalArgs.push(...rawArgs);
      }
    } else {
      finalArgs.push(...rawArgs);
    }
  } else {
    const {
      inputFile,
      exportFormat = 'premiere',
      loudness = -25,
      margin = 0.2,
      paddingLeft = margin,
      paddingRight = margin,
      isPaddingLinked = true,
      minSilenceDuration = 0,
      minClipDuration = 0,
      isAutoThreshold = false,
      outputFolder,
      outputFilePath,
      videoCodec,
      audioCodec,
      openWhenDone: userOpenWhenDone = false,
      customArgs = [],
      cutRanges = [],
      duration: payloadDuration,
      silenceAction = 'cut',
      speedFactor = 4,
      crossDissolveDuration = 0,
      audioTrackIndex,
      audioNormalize = 'off',
      audioTrackMode = 'mix',
      timebase = 'auto',
    } = payload;

    let mappedExport = exportFormat;
    if (exportFormat === 'davinci' || exportFormat === 'davinci-xml' || exportFormat === 'resolve-xml') {
      mappedExport = 'premiere';
    } else if (exportFormat === 'davinci-fcpxml' || exportFormat === 'resolve-fcpxml' || exportFormat === 'resolve') {
      mappedExport = 'resolve';
    } else if (exportFormat === 'vegas' || exportFormat === 'sony-vegas') {
      mappedExport = 'premiere';
    }

    openWhenDone = Boolean(userOpenWhenDone);
    activeExportFormat = exportFormat;
    activeCrossDissolveDuration = crossDissolveDuration || 0;
    activeAudioTrackMode = audioTrackMode || 'mix';

    if (!inputFile) {
      throw new Error('No input file provided.');
    }

    if (exportFormat === 'after-effects' || exportFormat === 'aftereffects') {
      callbacks.onOutput(`[START] Generating Adobe After Effects Project (.aep)...\n`);
      callbacks.onProgress(10);

      const targetDir = outputFolder || defaultOutputDir;
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const baseName = path.basename(inputFile, path.extname(inputFile));
      const targetFilePath = outputFilePath || path.join(targetDir, `${baseName}_edited.aep`);
      const jsxFilePath = targetFilePath.replace(/\.aep$/i, '.jsx');

      const meta = await getMediaMetadata(inputFile).catch(() => ({ duration: payloadDuration || 0, fps: 30, width: 1920, height: 1080 }));
      const totalDur = payloadDuration || meta.duration || 0;

      let keptSegments: AeCutSegment[] = [];

      const hasCustomCuts = (cutRanges && cutRanges.length > 0) ||
        (customArgs && customArgs.some((a: string) => a === '--cut-out'));

      if (hasCustomCuts) {
        const extractedCuts: { start: number; end: number; action?: string; speed?: number; reason?: string }[] = [];
        if (cutRanges && cutRanges.length > 0) {
          extractedCuts.push(...cutRanges);
        }
        if (customArgs && Array.isArray(customArgs)) {
          for (let i = 0; i < customArgs.length; i++) {
            if (customArgs[i] === '--cut-out' && i + 1 < customArgs.length) {
              const val = customArgs[i + 1].replace(/s/g, '').trim();
              const [sStr, eStr] = val.split(',');
              const s = parseFloat(sStr);
              const e = parseFloat(eStr);
              if (!isNaN(s) && !isNaN(e)) {
                extractedCuts.push({ start: s, end: e, action: 'cut' });
              }
              i++;
            }
          }
        }
        keptSegments = computeKeptSegmentsFromCuts(extractedCuts, totalDur, silenceAction, speedFactor);
      } else {
        callbacks.onProgress(30);
        callbacks.onOutput(`[INFO] Analyzing silence cuts for After Effects...\n`);
        const analysis = await analyzeCuts({
          inputFile,
          duration: totalDur,
          loudness,
          margin,
          paddingLeft,
          paddingRight,
          isPaddingLinked,
          minSilenceDuration,
          minClipDuration,
          isAutoThreshold,
          audioTrackIndex,
          timebase,
        });
        if (analysis?.timeline?.segments) {
          keptSegments = analysis.timeline.segments.map((seg) => ({
            inSec: seg.inSec,
            outSec: seg.outSec,
            speed: 1.0,
          }));
        }
      }

      callbacks.onProgress(80);
      const jsxContent = generateAfterEffectsJsx(inputFile, keptSegments, {
        duration: totalDur,
        fps: meta.fps,
        width: meta.width,
        height: meta.height,
        aepPath: targetFilePath,
      });

      fs.writeFileSync(jsxFilePath, jsxContent, 'utf8');
      fs.writeFileSync(targetFilePath, jsxContent, 'utf8');
      callbacks.onProgress(100);
      callbacks.onOutput(`\n[SUCCESS] Adobe After Effects project generated at: ${targetFilePath}\n`);

      if (openWhenDone && fs.existsSync(targetFilePath)) {
        openTargetNLE(activeExportFormat, targetFilePath);
      }

      return {
        success: true,
        message: 'After Effects project generated successfully',
        output: `Generated: ${targetFilePath}`,
      };
    }

    const hasCustomCuts = (cutRanges && cutRanges.length > 0) ||
      (customArgs && customArgs.some((a: string) => a === '--cut-out'));

    if (hasCustomCuts) {
      const extractedCuts: { start: number; end: number }[] = [];
      const nonCutArgs: string[] = [];

      if (cutRanges && cutRanges.length > 0) {
        extractedCuts.push(...cutRanges);
      }

      for (let i = 0; i < customArgs.length; i++) {
        if (customArgs[i] === '--cut-out' && i + 1 < customArgs.length) {
          if (!cutRanges || cutRanges.length === 0) {
            const val = customArgs[i + 1].replace(/s/g, '').trim();
            const [sStr, eStr] = val.split(',');
            const s = parseFloat(sStr);
            const e = parseFloat(eStr);
            if (!isNaN(s) && !isNaN(e)) {
              extractedCuts.push({ start: s, end: e });
            }
          }
          i++; // Skip cut-out value
        } else {
          nonCutArgs.push(customArgs[i]);
        }
      }

      if (extractedCuts.length > 0) {
        tempTimelineFile = await createV1TimelineFromCuts(inputFile, extractedCuts, payloadDuration, {
          silenceAction,
          speedFactor,
          timebase,
        });
        finalArgs.push(tempTimelineFile);
      } else {
        finalArgs.push(inputFile);
      }

      finalArgs.push('--export', mappedExport);

      if (videoCodec && videoCodec !== 'auto') {
        finalArgs.push('--video-codec', videoCodec);
      }
      if (audioCodec && audioCodec !== 'auto') {
        finalArgs.push('--audio-codec', audioCodec);
      }

      if (nonCutArgs.length > 0) {
        finalArgs.push(...nonCutArgs);
      }
    } else {
      finalArgs.push(inputFile);
      finalArgs.push('--export', mappedExport);

      if (isPaddingLinked || paddingLeft === paddingRight) {
        finalArgs.push('--margin', `${paddingLeft}s`);
      } else {
        finalArgs.push('--margin', `${paddingLeft}s,${paddingRight}s`);
      }
      const streamParam = (audioTrackIndex !== undefined && audioTrackIndex >= 0)
        ? `,stream=${audioTrackIndex}`
        : '';

      if (isAutoThreshold) {
        finalArgs.push('--edit', streamParam ? `audio:stream=${audioTrackIndex}` : 'audio');
      } else {
        finalArgs.push('--edit', `audio:threshold=${loudness}dB${streamParam}`);
      }

      if (silenceAction === 'speedup') {
        finalArgs.push('--when-silent', `speed:${speedFactor}`);
      }

      if (timebase && timebase !== 'auto') {
        finalArgs.push('--time-base', timebase);
      }

      if (videoCodec && videoCodec !== 'auto') {
        finalArgs.push('--video-codec', videoCodec);
      }
      if (audioCodec && audioCodec !== 'auto') {
        finalArgs.push('--audio-codec', audioCodec);
      }

      if (customArgs && Array.isArray(customArgs) && customArgs.length > 0) {
        finalArgs.push(...customArgs);
      }
    }

    if (audioTrackMode === 'mix' && (mappedExport === 'default' || mappedExport === 'audio')) {
      if (!finalArgs.includes('--mix-audio-streams')) {
        finalArgs.push('--mix-audio-streams');
      }
    }

    if (audioNormalize && audioNormalize !== 'off') {
      finalArgs.push('--audio-normalize', audioNormalize);
    }

    if (!finalArgs.includes('--no-open')) {
      finalArgs.push('--no-open');
    }

    destinationPath = outputFilePath;
    if (!destinationPath) {
      const targetDir = outputFolder || defaultOutputDir;
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      const baseName = path.basename(inputFile, path.extname(inputFile));
      const ext = getExportExtension(exportFormat, inputFile);
      destinationPath = path.join(targetDir, `${baseName}_edited${ext}`);
    }

    const isPremiere = exportFormat === 'premiere';
    let autoEditorOutPath = destinationPath;
    if (isPremiere && destinationPath.endsWith('.prproj')) {
      autoEditorOutPath = destinationPath.replace(/\.prproj$/i, '.xml');
    }

    finalArgs.push('-o', autoEditorOutPath);
  }

  if (!finalArgs.includes('--progress')) {
    finalArgs.push('--progress', 'machine');
  }

  // Remove any stale output file so auto-editor never waits on an overwrite prompt
  const outFlagIdx = finalArgs.indexOf('-o');
  if (outFlagIdx !== -1 && outFlagIdx + 1 < finalArgs.length) {
    fs.rmSync(finalArgs[outFlagIdx + 1], { force: true });
  }

  const env = getAugmentedEnv();
  const displayCommand = `${binaryInfo.path} ${finalArgs.map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ')}`;
  callbacks.onOutput(`[START] ${displayCommand}\n`);
  callbacks.onProgress(0);

  const cleanupTempTimeline = () => {
    if (tempTimelineFile) {
      deleteTempFileSync(tempTimelineFile);
    }
  };

  return new Promise((resolve, reject) => {
    let stdoutTail = '';
    let stderrTail = '';
    const startedAt = Date.now();
    let lastLogAt = 0;

    const appendTail = (buf: string, line: string): string => {
      const next = buf.length > 0 ? `${buf}\n${line}` : line;
      return next.length > 64 * 1024 ? next.slice(next.length - 64 * 1024) : next;
    };

    const target = resolveSpawnTarget(executable, finalArgs);
    const child = spawn(target.command, target.args, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: target.shell,
    });
    trackChildProcess(child);

    const handleStreamLine = (source: 'stdout' | 'stderr', line: string) => {
      const parsed = parseAutoEditorProgressLine(line);
      if (parsed) {
        if (parsed.percent !== undefined) {
          callbacks.onProgress(parsed.percent);
        }
        const now = Date.now();
        if (now - lastLogAt >= 450) {
          lastLogAt = now;
          const pctText = parsed.percent !== undefined ? ` ${parsed.percent.toFixed(1)}%` : '';
          callbacks.onOutput(`[auto-editor] ${parsed.stage || 'Working'}${pctText} (${formatElapsed(startedAt)})\n`);
        }
        return;
      }

      if (source === 'stdout') stdoutTail = appendTail(stdoutTail, line);
      else stderrTail = appendTail(stderrTail, line);
      callbacks.onOutput(`${line}\n`);
    };

    const outSplitter = createLineSplitter((line) => handleStreamLine('stdout', line));
    const errSplitter = createLineSplitter((line) => handleStreamLine('stderr', line));

    child.stdout?.on('data', (data: Buffer) => outSplitter.push(data));
    child.stderr?.on('data', (data: Buffer) => errSplitter.push(data));

    child.on('error', (err) => {
      cleanupTempTimeline();
      callbacks.onOutput(`\n[ERROR] Failed to start process: ${err.message}\n`);
      reject(err);
    });

    child.on('close', (code) => {
      outSplitter.flush();
      errSplitter.flush();
      cleanupTempTimeline();
      if (code === 0) {
        callbacks.onProgress(100);
        callbacks.onOutput(`\n[SUCCESS] Process completed successfully with code 0 (${formatElapsed(startedAt)})\n`);

        const isPremiere = activeExportFormat === 'premiere';
        const xmlPath = isPremiere && destinationPath && destinationPath.endsWith('.prproj')
          ? destinationPath.replace(/\.prproj$/i, '.xml')
          : (destinationPath && destinationPath.endsWith('.xml') ? destinationPath : null);

        if (xmlPath && fs.existsSync(xmlPath)) {
          fixXmlForDaVinciAndPremiere(xmlPath, activeCrossDissolveDuration, activeAudioTrackMode);
          if (isPremiere && destinationPath && destinationPath.endsWith('.prproj')) {
            fs.copyFileSync(xmlPath, destinationPath);
          }
        } else if (destinationPath && fs.existsSync(destinationPath)) {
          if (destinationPath.endsWith('.xml') || destinationPath.endsWith('.fcpxml')) {
            fixXmlForDaVinciAndPremiere(destinationPath, activeCrossDissolveDuration, activeAudioTrackMode);
          } else if (destinationPath.endsWith('.kdenlive')) {
            fixKdenliveProject(destinationPath);
          } else if (destinationPath.endsWith('.mlt')) {
            fixShotcutProject(destinationPath);
          }
        }

        if (openWhenDone && destinationPath && fs.existsSync(destinationPath)) {
          openTargetNLE(activeExportFormat, destinationPath);
        }

        resolve({
          success: true,
          message: 'Process completed successfully with code 0',
          output: stdoutTail,
        });
      } else {
        const fullOutput = `${stderrTail}\n${stdoutTail}`.trim();
        let userMessage = `Process exited with code ${code}`;
        if (fullOutput.includes('Could not open input file') || fullOutput.includes('Invalid')) {
          userMessage = `Unable to open file: the selected file appears corrupt or incomplete. Please select the original source video file.`;
        }
        callbacks.onOutput(`\n[FAILED] ${userMessage}\n`);
        reject(new Error(userMessage));
      }
    });
  });
}
