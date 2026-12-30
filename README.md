# Windows Drives Cleaner & Visualizer

A modern, lightweight Windows desktop application built with **Tauri v2**, **Rust**, and **React + TypeScript**. It helps you visualize disk usage across all mounted drives and safely clean unnecessary junk and cache files with mandatory dry-run previews.

## Key Features
- **Drive Overview:** Displays all mounted Windows drives with total, used, free space, and file system type.
- **Interactive Visualizer:** Parallel directory scanner paired with a zoomable treemap and sortable folder/file table.
- **Smart Cache & Junk Cleaner:** Detects Windows temp/update caches, browser disk/GPU caches (never cookies/passwords/history), app caches, and developer bloat.
- **Mandatory Dry-Run Preview:** Shows exact paths, sizes, ages, and risk tiers before deleting anything.
- **6-Layer Safety Architecture:** Allowlist-only auto-cleaning, hard-coded protected paths, symlink/junction guards, Recycle Bin soft-delete by default, 24h file-age filter, and audit logging.

## Project Documentation
Keep up with every detail of how this app is built:
- [Architecture & Data Flow](docs/architecture.md) — Stack, folder layout, Tauri IPC, and crate choices.
- [Safety Model](docs/safety-model.md) — Every safeguard protecting important system and user files.
- [Build Log](docs/build-log.md) — Chronological record of milestones, decisions, commands, and test results.
- [Upgrades & Ideas](docs/upgrades.md) — Planned future enhancements (including the optional local AI assistant idea).

## Planned Directory Layout
```text
Windows Drives Cleaner/
├── README.md
├── docs/                  # Living project & build documentation
├── package.json           # Frontend & Tauri CLI scripts
├── src/                   # React + TypeScript UI
└── src-tauri/             # Rust backend & Tauri v2 configuration
```

## Development Status
- **Current Stage:** MVP implemented and verified (all 6 Rust safety tests pass, TypeScript/Vite production build passes).
- **Run Locally (Dev Mode):**
  ```powershell
  npm run tauri dev
  ```
- **Run Tests:**
  ```powershell
  cd src-tauri
  cargo test
  ```
- **Build Production Windows Installer:**
  ```powershell
  npm run tauri build
  ```
