import { ChildProcess, spawn } from 'child_process';
import path from 'path';

const ANSI_ESCAPE_RE = /\x1B\[[0-?]*[ -/]*[@-~]/g;
const MACHINE_PROGRESS_RE = /^([^~\r\n]+)~([\d.]+)~([\d.]+)(?:~([\d.]+))?$/;
const PERCENT_PROGRESS_RE = /(\d{1,3}(?:\.\d+)?)\s*%/;
const FFMPEG_TIME_RE = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/;

const activeProcesses = new Set<ChildProcess>();

export function trackChildProcess(child: ChildProcess): () => void {
  activeProcesses.add(child);
  const cleanup = () => {
    activeProcesses.delete(child);
  };
  child.once('close', cleanup);
  child.once('error', cleanup);
  return cleanup;
}

export function killProcessTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    try {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        shell: false,
      });
      killer.unref();
    } catch {
      try {
        child.kill();
      } catch {}
    }
  } else {
    try {
      child.kill('SIGKILL');
    } catch {}
  }
}

export function killAllActiveProcesses(): void {
  for (const child of Array.from(activeProcesses)) {
    killProcessTree(child);
    activeProcesses.delete(child);
  }
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, '');
}

/**
 * Splits streaming Buffer/string chunks on CR/LF boundaries while retaining incomplete trailing lines.
 */
export function createLineSplitter(onLine: (line: string) => void): {
  push: (chunk: Buffer | string) => void;
  flush: () => void;
} {
  let remainder = '';

  return {
    push(chunk: Buffer | string) {
      remainder += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      const parts = remainder.split(/[\r\n]+/);
      remainder = parts.pop() ?? '';
      for (const raw of parts) {
        const clean = stripAnsi(raw).trim();
        if (clean.length > 0) onLine(clean);
      }
    },
    flush() {
      const clean = stripAnsi(remainder).trim();
      remainder = '';
      if (clean.length > 0) onLine(clean);
    },
  };
}

export interface ParsedProgress {
  percent?: number;
  stage?: string;
}

/**
 * Parses progress emitted by auto-editor v29.x/v31.x (both `--progress machine` and percentage bars).
 */
export function parseAutoEditorProgressLine(line: string): ParsedProgress | null {
  const machineMatch = line.match(MACHINE_PROGRESS_RE);
  if (machineMatch) {
    const stage = machineMatch[1].trim();
    const current = parseFloat(machineMatch[2]);
    const total = parseFloat(machineMatch[3]);
    if (Number.isFinite(current) && Number.isFinite(total) && total > 0) {
      const percent = Math.max(0, Math.min(100, (current / total) * 100));
      return { percent, stage };
    }
    return { stage };
  }

  const pctMatch = line.match(PERCENT_PROGRESS_RE);
  if (pctMatch) {
    const percent = parseFloat(pctMatch[1]);
    if (Number.isFinite(percent)) {
      return { percent: Math.max(0, Math.min(100, percent)) };
    }
  }

  return null;
}

export function parseFfmpegTimeSeconds(line: string): number | null {
  const match = line.match(FFMPEG_TIME_RE);
  if (!match) return null;
  const hours = parseFloat(match[1]);
  const minutes = parseFloat(match[2]);
  const seconds = parseFloat(match[3]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Resolves executable and args safely without shell quoting traps on Windows.
 * `.exe` and Python executables run directly with `shell: false`.
 * `.cmd`/`.bat` shims are wrapped explicitly through `cmd.exe /d /s /c`.
 */
export function resolveSpawnTarget(
  executable: string,
  args: string[]
): { command: string; args: string[]; shell: false } {
  const isWin = process.platform === 'win32';
  const ext = path.extname(executable).toLowerCase();

  if (isWin && (ext === '.cmd' || ext === '.bat')) {
    const quoteCmdArg = (arg: string): string => {
      if (!/[ \t"&|<>^()]/.test(arg)) return arg;
      return `"${arg.replace(/"/g, '""')}"`;
    };
    const commandLine = [quoteCmdArg(executable), ...args.map(quoteCmdArg)].join(' ');
    return {
      command: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', commandLine],
      shell: false,
    };
  }

  return { command: executable, args, shell: false };
}

export function formatElapsed(startedAtMs: number): string {
  const secs = Math.max(0, (Date.now() - startedAtMs) / 1000);
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}m${String(s).padStart(2, '0')}s`;
}
