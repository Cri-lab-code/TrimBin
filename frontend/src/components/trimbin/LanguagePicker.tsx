import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Check } from 'lucide-react';
import { AnchoredPopover } from './ui/AnchoredPopover';

export interface LanguageOption {
  code: string;
  label: string;
}

export const WHISPER_LANGUAGES: LanguageOption[] = [
  { code: 'auto', label: 'Auto-Detect Language' },
  { code: 'en', label: 'English (en)' },
  { code: 'it', label: 'Italian (it)' },
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'de', label: 'German (de)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'nl', label: 'Dutch (nl)' },
  { code: 'pl', label: 'Polish (pl)' },
  { code: 'ru', label: 'Russian (ru)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'zh', label: 'Chinese (zh)' },
];

interface LanguagePickerProps {
  value: string;
  disabled?: boolean;
  onChange: (code: string) => void;
}

export const LanguagePicker: React.FC<LanguagePickerProps> = ({
  value,
  disabled = false,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const selectedOption = useMemo(
    () => WHISPER_LANGUAGES.find((l) => l.code === value) ?? WHISPER_LANGUAGES[0],
    [value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return WHISPER_LANGUAGES;
    return WHISPER_LANGUAGES.filter(
      (l) => l.label.toLowerCase().includes(q) || l.code.toLowerCase().includes(q)
    );
  }, [query]);

  const handleOpenToggle = () => {
    if (disabled) return;
    setOpen((prev) => {
      if (!prev) {
        setQuery('');
        const idx = WHISPER_LANGUAGES.findIndex((l) => l.code === value);
        setActiveIndex(idx >= 0 ? idx : 0);
      }
      return !prev;
    });
  };

  const commitSelection = (code: string) => {
    onChange(code);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const target = filtered[activeIndex];
      if (target) commitSelection(target.code);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={handleOpenToggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full min-h-[28px] panel-inset border border-[var(--border-subtle)] hover:border-[var(--border-default)] rounded-[2px] px-2 py-1 text-xs font-mono font-bold text-slate-200 flex items-center justify-between gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-hardware"
      >
        <span className="truncate">{selectedOption.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-amber-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={2.4}
        />
      </button>

      <AnchoredPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        side="bottom"
        align="start"
        autoFocusSelector="input[data-lang-search]"
        role="listbox"
        ariaLabel="Spoken language picker"
        className="w-[260px] p-1.5 space-y-1.5"
      >
        <div className="relative">
          <Search
            className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
            strokeWidth={2.4}
          />
          <input
            data-lang-search="true"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Filter languages..."
            className="w-full pl-6 pr-2 py-1 text-[11px] font-mono panel-inset border border-[var(--border-default)] rounded-[2px] text-[var(--text-primary)] placeholder-slate-500 outline-none focus:border-[var(--accent-amber-border)]"
          />
        </div>

        <div className="max-h-48 overflow-y-auto space-y-0.5 pr-0.5">
          {filtered.length > 0 ? (
            filtered.map((lang, idx) => {
              const isSelected = lang.code === value;
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={lang.code}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commitSelection(lang.code)}
                  className={`w-full px-2 py-1 rounded-[2px] flex items-center justify-between text-[11px] font-mono cursor-pointer transition-hardware ${
                    isHighlighted
                      ? 'bg-[var(--accent-amber-subtle)] text-[var(--text-accent-bright)]'
                      : isSelected
                      ? 'bg-[var(--bg-panel-sub)] text-amber-300'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-panel-hover)]'
                  }`}
                >
                  <span className="truncate">{lang.label}</span>
                  {isSelected && <Check className="w-3 h-3 text-amber-400 shrink-0" strokeWidth={2.6} />}
                </button>
              );
            })
          ) : (
            <div className="px-2 py-3 text-center text-[10px] font-mono text-slate-500">
              No matching language
            </div>
          )}
        </div>
      </AnchoredPopover>
    </>
  );
};
