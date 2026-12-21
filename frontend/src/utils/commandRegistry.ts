export type CommandCategory = 'transport' | 'editing' | 'navigation' | 'layout';

export type CommandId =
  | 'play-pause'
  | 'prev-cut'
  | 'next-cut'
  | 'toggle-mute'
  | 'toggle-autoskip'
  | 'toggle-fullscreen'
  | 'split-clip'
  | 'delete-clip'
  | 'toggle-silence'
  | 'undo'
  | 'redo'
  | 'nav-silence'
  | 'nav-clips'
  | 'nav-text'
  | 'nav-export'
  | 'toggle-sidebar'
  | 'toggle-logs';

export interface CommandDefinition {
  id: CommandId;
  label: string;
  shortcut: string;
  sequence?: [string, string];
  category: CommandCategory;
  run: () => void;
}

export interface CommandMeta {
  id: CommandId;
  label: string;
  shortcut: string;
  sequence?: [string, string];
  category: CommandCategory;
}

export const isMacPlatform = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  return navigator.platform.toUpperCase().indexOf('MAC') >= 0;
};

const mod = (): string => (isMacPlatform() ? '⌘' : 'Ctrl+');
const shiftMod = (): string => (isMacPlatform() ? '⇧⌘' : 'Ctrl+Shift+');

export const COMMAND_METADATA: Record<CommandId, CommandMeta> = {
  'play-pause': {
    id: 'play-pause',
    label: 'Play / Pause (Hold to Preview)',
    shortcut: 'Space',
    category: 'transport',
  },
  'prev-cut': {
    id: 'prev-cut',
    label: 'Jump to Previous Cut',
    shortcut: 'Shift+←',
    category: 'transport',
  },
  'next-cut': {
    id: 'next-cut',
    label: 'Jump to Next Cut',
    shortcut: 'Shift+→',
    category: 'transport',
  },
  'toggle-mute': {
    id: 'toggle-mute',
    label: 'Mute / Unmute Audio',
    shortcut: 'M',
    category: 'transport',
  },
  'toggle-autoskip': {
    id: 'toggle-autoskip',
    label: 'Toggle Silence Auto-Skip',
    shortcut: 'A',
    category: 'transport',
  },
  'toggle-fullscreen': {
    id: 'toggle-fullscreen',
    label: 'Toggle Fullscreen Monitor',
    shortcut: 'F',
    category: 'transport',
  },
  'split-clip': {
    id: 'split-clip',
    label: 'Split Active Clip at Playhead',
    shortcut: 'B',
    category: 'editing',
  },
  'delete-clip': {
    id: 'delete-clip',
    label: 'Ripple Delete / Restore Clip',
    shortcut: 'Del',
    category: 'editing',
  },
  'toggle-silence': {
    id: 'toggle-silence',
    label: 'Restore / Cut Silence (Hold to Audition)',
    shortcut: 'R',
    category: 'editing',
  },
  undo: {
    id: 'undo',
    label: 'Undo',
    get shortcut() {
      return `${mod()}Z`;
    },
    category: 'editing',
  },
  redo: {
    id: 'redo',
    label: 'Redo',
    get shortcut() {
      return `${shiftMod()}Z`;
    },
    category: 'editing',
  },
  'nav-silence': {
    id: 'nav-silence',
    label: 'Go to Silence Tab',
    shortcut: 'G then S',
    sequence: ['KeyG', 'KeyS'],
    category: 'navigation',
  },
  'nav-clips': {
    id: 'nav-clips',
    label: 'Go to Clips Tab',
    shortcut: 'G then C',
    sequence: ['KeyG', 'KeyC'],
    category: 'navigation',
  },
  'nav-text': {
    id: 'nav-text',
    label: 'Go to Text / Transcript Tab',
    shortcut: 'G then T',
    sequence: ['KeyG', 'KeyT'],
    category: 'navigation',
  },
  'nav-export': {
    id: 'nav-export',
    label: 'Go to Export Tab',
    shortcut: 'G then E',
    sequence: ['KeyG', 'KeyE'],
    category: 'navigation',
  },
  'toggle-sidebar': {
    id: 'toggle-sidebar',
    label: 'Toggle Inspector Sidebar',
    shortcut: ']',
    category: 'layout',
  },
  'toggle-logs': {
    id: 'toggle-logs',
    label: 'Toggle Console Drawer',
    shortcut: '`',
    category: 'layout',
  },
};

export function getCommandMeta(id: CommandId): CommandMeta {
  return COMMAND_METADATA[id];
}

export function getCommandShortcut(id: CommandId): string {
  return COMMAND_METADATA[id].shortcut;
}

export function buildCommandRegistry(
  handlers: Record<CommandId, () => void>
): Record<CommandId, CommandDefinition> {
  const entries = (Object.keys(COMMAND_METADATA) as CommandId[]).map((id) => {
    const meta = COMMAND_METADATA[id];
    const def: CommandDefinition = {
      id: meta.id,
      label: meta.label,
      shortcut: meta.shortcut,
      sequence: meta.sequence,
      category: meta.category,
      run: handlers[id],
    };
    return [id, def] as const;
  });

  return Object.fromEntries(entries) as Record<CommandId, CommandDefinition>;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }
  return target.isContentEditable;
}

export function resolveSequenceCommand(
  firstCode: string,
  secondCode: string
): CommandId | null {
  for (const id of Object.keys(COMMAND_METADATA) as CommandId[]) {
    const seq = COMMAND_METADATA[id].sequence;
    if (seq && seq[0] === firstCode && seq[1] === secondCode) {
      return id;
    }
  }
  return null;
}

export function resolveDirectCommand(
  e: KeyboardEvent,
  isCmdOrCtrl: boolean
): CommandId | null {
  if (isCmdOrCtrl) {
    if ((e.code === 'KeyZ' || e.key.toLowerCase() === 'z') && !e.shiftKey) {
      return 'undo';
    }
    if (
      ((e.code === 'KeyZ' || e.key.toLowerCase() === 'z') && e.shiftKey) ||
      e.code === 'KeyY' ||
      e.key.toLowerCase() === 'y'
    ) {
      return 'redo';
    }
    if (e.code === 'KeyJ' || e.key.toLowerCase() === 'j') {
      return 'toggle-logs';
    }
    return null;
  }

  if (e.altKey) return null;

  if (e.code === 'Space') return 'play-pause';
  if (e.code === 'KeyB') return 'split-clip';
  if (e.code === 'KeyR' || e.key.toLowerCase() === 'r') return 'toggle-silence';
  if (e.code === 'Backspace' || e.code === 'Delete') return 'delete-clip';
  if (e.code === 'ArrowRight' && e.shiftKey) return 'next-cut';
  if (e.code === 'ArrowLeft' && e.shiftKey) return 'prev-cut';
  if (e.code === 'KeyM') return 'toggle-mute';
  if (e.code === 'KeyA') return 'toggle-autoskip';
  if (e.code === 'KeyF') return 'toggle-fullscreen';
  if (e.code === 'BracketRight' || e.key === ']') return 'toggle-sidebar';
  if (e.code === 'Backquote' || e.key === '`') return 'toggle-logs';

  return null;
}
