# Build Log

A chronological record of project setup, decisions, milestones, and verification results.

---

## 2026-12-30 — Project Initialization & Planning
- **Goal:** Build a modern Windows drive visualizer & safe junk/cache cleaner using Tauri v2, Rust, and React/TypeScript.
- **Target Path:** `D:\Partition1 Backup\PROJECTS\Self\Windows Drives Cleaner` (verified empty).
- **Environment Audit:**
  - Node.js: `v25.9.0` (installed)
  - npm: `11.6.2` (installed)
  - WebView2: `159.0.4402.78` (installed)
  - Visual Studio Build Tools: `vswhere.exe` detected
  - Rust (`rustc` / `cargo`): **Not installed yet** — required before compiling the Tauri backend.
- **Key Architectural Decisions:**
  - Chose **Tauri v2 + Rust + React/TS** over WinUI 3 and Electron for minimal footprint and fast parallel disk I/O.
  - Enforced a **6-layer safety architecture** in Rust with allowlist-only cleaning, canonicalized protected-path blocking, symlink/junction guards, Recycle Bin soft-delete by default, 24h file-age filtering, and mandatory dry-run previews.
  - Added living documentation in `README.md` and `docs/`.
- **Next Step:** Approve installing Rust (`rustup`) and scaffolding the Tauri v2 project.

## 2026-12-30 — Toolchain Setup, Scaffold & Core Implementation
- **Rust Installed:** `rustup 1.29.3`, `rustc 1.101.0`, `cargo 1.101.0` via `winget`. Verified MSVC C++ build tools at `C:\Program Files\Microsoft Visual Studio\18\Community`.
- **Scaffolded Project:** Created Tauri v2 + Vite + React + TypeScript project (`package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, generated app icons).
- **npm Install:** Installed 73 packages with 0 vulnerabilities.
- **Rust Backend Implemented (`src-tauri/src/`):**
  - `models.rs` — Shared serde-serialized types for drives, file tree nodes, junk categories, dry-run previews, cleanup reports, and audit logs.
  - `safety.rs` — 6-layer safety architecture (allowlist guard, canonicalized protected-path blocklist, symlink/junction/reparse-point guard, Recycle Bin default via `trash`, file-age filter, locked-file handling, JSONL audit logger) + unit tests.
  - `scanner.rs` — Drive enumeration (`sysinfo`) and parallel directory scanner (`rayon` + `walkdir`) with extension categorization.
  - `cleaner.rs` — Allowlist cache/junk detector covering Windows Temp, Thumbnail cache, GPU shader caches, Crash Dumps, Windows Update cache, Chrome/Edge/Brave/Firefox caches, Discord, VS Code, npm, pip/uv, and Cargo caches.
  - `lib.rs` — Registered all Tauri IPC commands (`list_drives`, `scan_directory`, `scan_junk_categories`, `build_cleanup_preview`, `execute_cleanup`, `get_audit_log`, `open_in_explorer`).
- **React UI Implemented (`src/`):**
  - `DriveCards.tsx`, `TreemapView.tsx`, `FileTreeTable.tsx`, `CleanerView.tsx`, `PreviewModal.tsx`, `AuditLogView.tsx`, `App.tsx`, and `index.css`.
- **Frontend Build Verified:** `tsc && vite build` passed in 3.51s (0 errors).
- **In Progress:** Running `cargo test` for the first Rust compilation & unit tests.

## 2026-12-30 — Verification & Cleanup Complete
- **`cargo test`:** All 6 safety unit tests passed in `0.00s`:
  - `blocks_critical_windows_paths` — PASS
  - `blocks_browser_credentials_and_git` — PASS
  - `blocks_personal_folders_during_auto_clean` — PASS
  - `allows_temp_cache_paths` — PASS
  - `safe_delete_removes_temp_file_when_permanent_flag_is_true` — PASS
  - `recent_file_filter_works` — PASS
- Removed unused `windows-sys` dependency from `src-tauri/Cargo.toml` for a clean manifest.
- **`tsc && vite build`:** Passed (0 TypeScript errors, production bundle `dist/assets/index-LeL22Umw.js`).
- **Remaining Follow-Ups / Limitations:**
  - Live desktop window (`npm run tauri dev`) and Windows `.exe`/MSI bundle (`npm run tauri build`) were not executed in this turn.
  - Optional future enhancements: NTFS MFT direct scanning (admin mode), BLAKE3 duplicate file finder, and dev-folder artifact scanner (`node_modules` / `target/`).

## 2026-12-30 — Visualizer Scan Optimization & Live Progress
- **Root Cause:** Scanning an entire drive root (e.g., `C:\`) walked every file with no live progress feedback or cancel option, and only parallelized top-level entries.
- **Fix Applied (No Admin Elevation Required):**
  - Parallelized subdirectory recursion with `rayon` inside `src-tauri/src/scanner.rs`.
  - Skipped noisy protected system dirs during read-only visualization (`System Volume Information`, `$Recycle.Bin`, `Config.MSI`, `Recovery`).
  - Added live `scan-progress` Tauri events (files scanned, bytes scanned, current folder, elapsed time).
  - Added `cancel_scan` command (`AtomicBool` managed state) and a **Stop Scan & Show Partial Results** button in `src/App.tsx`.

## 2026-12-30 — Native Windows 11 ("Non-AI") UI Redesign
- Replaced neon gradients/glows with a calm, matte Windows 11 utility palette (`#1c1c1c`/`#272727` dark and `#f3f3f3`/`#ffffff` light) with crisp 1px borders and Windows blue (`#0078d4`) accent.
- Added **Dark / Light theme toggle** in the sidebar.
- Added **Storage Health Ring** SVG gauges on Drive cards (`DriveCards.tsx`).
- Added interactive **Sunburst Chart** (`SunburstView.tsx`) with `Treemap | Sunburst` toggle in the Visualizer.
- Added **Quick Filter Chips** (`All`, `> 100 MB`, `Media`, `Archives`, `Code & Dev`, `Temp & Logs`) and live search input.
- Added **3-Step Cleanup Flow** (`1. Scan → 2. Review & Preview → 3. Clean`) in `CleanerView.tsx`.
- Added striped animated progress bar (`scan-progress-bar`) for Visualizer tracking.

## 2026-12-30 — Settings Menu & Theme Presets
- Added `src/components/SettingsView.tsx` with `localStorage` persistence (`drivepulse-settings`).
- Added 4 selectable themes in `src/index.css`: **Fluent Dark**, **Fluent Light**, **Frosted Glass** (blurred translucent cards), and **Transparent Slate** (airy semi-transparent panels).
- Added controls for Interface Density (*Comfortable* / *Compact*), Default Visualizer Chart (*Treemap* / *Sunburst*), Initial Scan Depth (`2` / `3` / `4`), Default Temp Age Filter, and Default Delete Mode (*Recycle Bin* vs *Permanent*).
- Added read-only display of hard-coded protected paths and roadmap of upcoming extra features.
- Verified with `tsc && vite build`.

## 2026-12-30 — Native Windows 11 (Fluent 2) Surgical Refinements
- **Drive Cards (`DriveCards.tsx`):** Removed redundant double ring+bar indicator; simplified to a single crisp horizontal bar with `X free of Y` summary matching File Explorer / Storage Sense.
- **Unified Command Bar (`App.tsx`):** Consolidated `Back`, breadcrumbs, `Search (Ctrl+F)`, `Filter ▾`, `Treemap | Sunburst`, and `Expand` into one compact bar freeing ~100px of vertical height.
- **Cleaner Sticky Action Bar (`CleanerView.tsx`):** Added sticky bottom bar (`Selected: X (N files)` + `Preview cleanup…`) and tightened safety microcopy to native Windows style.
- **System Theme & Keyboard Shortcuts:** Added **Use system setting** (`prefers-color-scheme`) as the default theme option, plus `F5` refresh, `Ctrl+F` search focus, `Esc` collapse, and clear `:focus-visible` outlines.
- **Visualizer Polish:** Enlarged Treemap (`440–620px`) and Sunburst (`440px`), added 12-color muted palette (`vizColor`), Expand/Collapse mode, and right-click Context Menu (`Open in Explorer`, `Open in Visualizer`, `Copy Path`).

## 2026-12-30 — Rebranded to Drive Medic + Treemap & Theme Polish
- Renamed product identity from **DrivePulse** to **Drive Medic** (`com.drivemedic.cleaner`) across `index.html`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src-tauri/src/lib.rs`, `src-tauri/src/safety.rs`, UI components, and `docs/upgrades.md`.
- Upgraded `localStorage` keys to `drivemedic-settings` and `drivemedic-viz-height` with backward-compatible fallback reads.
- Audit log directory updated to `%LOCALAPPDATA%\DriveMedic\audit-log.jsonl`.

## 2026-12-30 — Finalized Drive Medic Logo & Multi-Size Windows Icons
- Locked in **Concept 5 — Sunburst Ring + Cross** as the official **Drive Medic** icon.
- Added [logo.svg](file:///D:/Partition1%20Backup/PROJECTS/Self/Windows%20Drives%20Cleaner/src/assets/logo.svg) and wired it into the sidebar brand header (`src/App.tsx`).
- Generated transparent `256×256` [icon.png](file:///D:/Partition1%20Backup/PROJECTS/Self/Windows%20Drives%20Cleaner/src-tauri/icons/icon.png) and multi-size Windows [icon.ico](file:///D:/Partition1%20Backup/PROJECTS/Self/Windows%20Drives%20Cleaner/src-tauri/icons/icon.ico) (`16×16`, `32×32`, `48×48`, `64×64`, `256×256` PNG-compressed frames).
- Added `src/vite-env.d.ts` for typed SVG imports; verified `tsc && vite build` passes (1.91s, 0 errors).

## 2026-12-30 — Backend Performance Optimizations (Scanner & Cleaner)
- **Eliminated duplicate OS metadata syscalls (`safety.rs`, `scanner.rs`):** Added `is_metadata_reparse_point(&meta)` so each file only calls `fs::symlink_metadata()` once instead of twice (saves ~1.87M syscalls on large drives like `D:\`).
- **True parallel deep counting (`scanner.rs`):** Replaced single-threaded `WalkDir` beyond `max_depth` with `count_dir_parallel()` fanning subdirectories out across `rayon` threads.
- **Zero-allocation extension classification (`scanner.rs`):** Replaced per-file `to_lowercase()` heap `String` + `HashMap` updates with `eq_ignore_ascii_case()` and a fixed 7-slot `CatBuckets` struct.
- **Parallel junk/cache scanning (`cleaner.rs`):** Switched `scan_junk_categories` to `rayon::into_par_iter()` across all cache categories, and used fast lexical protected-path checks (`is_path_protected_fast`) during read-only scanning while keeping full `fs::canonicalize()` enforcement during deletion.

## 2026-12-30 — Deep Cleaner Safety & Allowlist Audit
- Audited `safety.rs` and `cleaner.rs` line by line for false-positive and bypass edge cases.
- **Hardened (`cleaner.rs`):**
  - Added `is_inside_allowlisted_root(path)` and enforced it inside **both** `build_cleanup_preview` AND `execute_cleanup`, so even a buggy or unexpected IPC call can never delete outside vetted cache/temp roots.
  - Added `filter_entry(|e| e.depth() == 0 || !is_reparse_point(e.path()))` to `WalkDir` so nested NTFS junctions inside `%TEMP%` are never traversed.
  - Extended the `min_age_hours` recent-file safety filter from `user_temp` only to also cover `win_update_cache` and `crash_dumps`.
- Added 3 unit tests in `cleaner.rs` (`rejects_arbitrary_non_cache_paths`, `allows_user_temp_children`, `execute_cleanup_blocks_paths_outside_allowlist`).

## 2026-12-30 — Exact Duplicate File Finder (3-Stage BLAKE3 Algorithm)
- Added `blake3 = "1"` to `src-tauri/Cargo.toml`.
- Added `src-tauri/src/duplicates.rs` implementing:
  1. **Size grouping** (zero file reads — unique sizes eliminated instantly).
  2. **Partial 64 KB head + 64 KB tail BLAKE3 fingerprint** (eliminates same-size non-matches without reading full files).
  3. **Full streaming BLAKE3 hash** in parallel with `rayon` for exact byte-for-byte confirmation.
- Sorts duplicate groups oldest-first (`Original` vs `Copy`), skips system/`.git`/reparse points, and exposes a strictly read-only **Duplicate Finder** UI (`src/components/DuplicatesView.tsx`) with right-click Explorer integration.
- Added `finds_exact_duplicates_and_ignores_unique_files` unit test.

## 2026-12-31 — Production Release Build (`v0.1.0`)
- Stopped dev server (`task-411`) and ran `npm run tauri build` cleanly (3m 47s, 0 errors, 0 warnings).
- **Outputs:**
  - `src-tauri/target/release/windows-drives-cleaner.exe`
  - `src-tauri/target/release/bundle/msi/Drive Medic_0.1.0_x64_en-US.msi` (**3.05 MiB**)
  - `src-tauri/target/release/bundle/nsis/Drive Medic_0.1.0_x64-setup.exe` (**2.07 MiB**)
