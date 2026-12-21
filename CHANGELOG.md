# Changelog

All notable changes to TrimBin will be documented in this file.

## [1.1.0] - 2026-12-21
### Added
- Unified command registry with navigation chords (`G`+`S`/`C`/`T`/`E`), sidebar toggle (`]`), and console drawer toggle (`` ` `` / `Cmd/Ctrl+J`).
- Tap-vs-hold input for `R` (toggle vs audition silence cut) and `Space` (play/pause vs hold-to-preview).
- OS-native warm-up tooltips with live shortcut bindings across icon controls and telemetry badges.
- Dual-purpose resize/collapse handles for the sidebar (persisted in `localStorage`) and console drawer.
- Searchable Whisper `LanguagePicker` popover with auto-focus and keyboard navigation.
- In-context transcript actions (`Jump to TC`, `Cut`, `Restore`) with undoable toasts.
- Interactive `CUTS` / `% SAVED` runtime breakdown popover.
- Atomic, undoable AI silence scan summary grouped by intent (`Long dead air >10s`, `Short pauses <1s`, `Protected manual splits`).
- `Clips` filter chips (`ALL`, `AUTO SILENCE`, `MANUAL`, `SPEECH`) and sticky batch action footer.
- Multi-tab bottom console drawer (`LOGS`, `WHISPER`, `EXPORT JOB`).
- Collapsible `Advanced` drawers with modified-count badges in Silence and Export panels.
- Silence Action Mode: option between Cut (Delete) and Timelapse Speed-Up (2x, 4x, 8x, 16x) with real-time accelerated playback.
- Automatic Cross-Dissolve Transitions (dissolve filter up to 0.5s) to eliminate harsh audio clicks and visual jump cuts.
- Broadcast Audio Loudness Normalization (EBU R128 at -23 LUFS and Peak at -1 dBFS) for exports.
- Multi-track audio stream inspection and stream selector for silence detection.
- Complete English internationalization across all panels, alerts, and workflows.

### Changed
- Replaced noisy global transitions and decorative loops with explicit transitions, `prefers-reduced-motion` support, and calm completion LED feedback.

### Fixed
- Fixed `R` hotkey toggle and audition behavior.
- Fixed Whisper `LanguagePicker` rendering and popover clipping inside the sidebar.
- Fixed cut analysis / silence estimation stalling around 21% on Windows.

## [1.0.1] - 2026-09-05
### Changed
- Modularized frontend components, layout state, and transcription management.
- Improved binary detection, environment path discovery, and automated temp file management.
- Enhanced cross-platform support for Windows and macOS environments.

## [1.0.0] - 2026-09-01
### Added
- Initial launch release of TrimBin tactile silence removal & speech rough-cutter.
- Dual-viewport 35mm physical reel stage and FiiO R2R Tube DAC illuminated analog VU meter.
- Acoustic silence detection and dynamic noise floor calibration powered by auto-editor.
- Offline Whisper speech transcription and synchronized subtitle generation.
- Multi-format NLE export (Premiere XML, DaVinci Resolve, Final Cut Pro, Kdenlive).
- Apple Silicon macOS DMG, PKG installer, and ZIP distribution packages.
