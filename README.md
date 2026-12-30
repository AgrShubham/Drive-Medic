<div align="center">
  <img src="src/assets/logo.svg" alt="Drive Medic Logo" width="84" height="84" />
  <h1>Drive Medic</h1>
  <p>A fast, lightweight, safety-first Windows drive visualizer, cache cleaner, and exact duplicate file finder.</p>
  <p>Built with <strong>Tauri v2</strong>, <strong>Rust</strong>, and <strong>React + TypeScript</strong>.</p>
</div>

---

## Features

- **Drives Overview:** Inspect all mounted Windows drives with capacity bars, free/used space, filesystem type, and a plain-English **Guided Clean** button for everyday users.
- **Storage Visualizer:**
  - Fully parallel Rust directory scanner (`rayon`) with zero redundant metadata syscalls, live progress tracking, animated progress bar, and cancel support.
  - Pixel-accurate **Squarified Treemap** and interactive **Sunburst** ring chart with a 12-color muted desktop palette.
  - **Drag-to-resize** handle (saves height automatically; double-click to reset) and **Expand / Collapse** full-window mode (`Esc` to exit).
  - Unified File Explorer-style **Command Bar** with breadcrumbs, search (`Ctrl+F`), category filter, and right-click context menu (**Open in Explorer**, **Open in Visualizer**, **Copy Path**).
- **Safe Cache & Junk Cleaner:**
  - Allowlist-only detection across Windows & System caches (`%TEMP%`, thumbnail cache, GPU shader caches, crash dumps, Windows Update downloads), Browser disk/GPU caches (Chrome, Edge, Brave, Firefox — **never** cookies, passwords, history, or bookmarks), App caches (Discord, VS Code), and optional Developer caches (`npm`, `pip`/`uv`, Cargo).
  - **Select all**, **Safe only**, and **Clear** controls, configurable temp-file age filter (`24h` default), and sticky bottom action bar.
  - **Mandatory Dry-Run Preview Modal** listing every path, size, and safety status before anything is removed.
- **Exact Duplicate Finder (3-Stage BLAKE3):**
  1. Size grouping (zero file reads — unique sizes eliminated immediately).
  2. Partial 64 KB head + 64 KB tail **BLAKE3** fingerprint for same-size collisions.
  3. Parallel full streaming **BLAKE3** hash for exact byte-for-byte confirmation.
  - Live stage progress & Cancel button.
  - Oldest copy in every group is permanently labeled **`Original`** with a disabled checkbox; **`Select all extra copies`** keeps at least one copy safe, and removed copies go to the **Windows Recycle Bin**.
- **Audit Log & Settings:**
  - Every cleanup run is logged locally to `%LOCALAPPDATA%\DriveMedic\audit-log.jsonl`.
  - **Settings** with **Use system setting**, **Dark**, **Light**, **Graphite**, and **Paper** themes, custom theme-matched scrollbars, interface density (*Comfortable* / *Compact*), default chart mode, scan depth, and safety defaults.
  - Keyboard shortcuts: `F5` (refresh), `Ctrl+F` (search), `Esc` (collapse / close menu).

---

## 6-Layer Safety Architecture

All safety guarantees are enforced inside the **Rust backend** — the UI cannot bypass them:

1. **Allowlist-Only Cache Cleaning** — Enforced at **scan, preview, and delete time** via `is_inside_allowlisted_root`.
2. **Hard-Coded Protected Paths** — Canonicalized checks block `System32`, `SysWOW64`, `WinSxS`, `Boot`, `Recovery`, drive roots, `.git`/`.ssh`/`.aws`/`.gnupg`, browser credentials/cookies/bookmarks/history, and personal folders during auto-cleaning.
3. **Symlink, Junction & Reparse-Point Guard** — Never follows symlinks, NTFS junctions, or OneDrive cloud placeholders (including nested junctions inside `%TEMP%`).
4. **Recycle Bin by Default** — Uses the Rust `trash` crate so removed items stay recoverable; duplicate cleanup hard-codes `permanent = false`.
5. **Recent-File Age Filter & Mandatory Preview** — Skips recent files (`24h` default) across `%TEMP%`, Windows Update cache, and crash dumps; requires explicit confirmation before deletion.
6. **Locked-File Handling & Audit Log** — Gracefully skips in-use files and logs every cleanup locally.

---

## Project Structure

```text
.
├── README.md
├── docs/
│   ├── architecture.md      # Stack, IPC flow, Rust modules, and UI structure
│   ├── safety-model.md      # Detailed 6-layer safety guarantees
│   ├── upgrades.md          # Backlog & future ideas (local AI assistant, MFT scanner, etc.)
│   └── build-log.md         # Chronological log of milestones, decisions, and tests
├── index.html
├── package.json
├── src/
│   ├── App.tsx
│   ├── index.css
│   ├── assets/logo.svg      # Finalized Sunburst Ring + Cross icon
│   ├── components/
│   │   ├── AuditLogView.tsx
│   │   ├── CleanerView.tsx
│   │   ├── ContextMenu.tsx
│   │   ├── DriveCards.tsx
│   │   ├── DuplicatesView.tsx
│   │   ├── FileTreeTable.tsx
│   │   ├── PreviewModal.tsx
│   │   ├── SettingsView.tsx
│   │   ├── SunburstView.tsx
│   │   └── TreemapView.tsx
│   ├── lib/
│   │   ├── api.ts           # Typed Tauri invoke() & event listeners
│   │   └── format.ts        # Formatting helpers & 12-color viz palette
│   └── types/index.ts
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json
    ├── capabilities/default.json
    ├── icons/               # Transparent icon.png & multi-size icon.ico
    └── src/
        ├── main.rs
        ├── lib.rs           # Tauri command handlers & shared ScanState
        ├── models.rs        # Serde-serialized shared structs
        ├── safety.rs        # Path guards, reparse checks, Recycle Bin & audit log
        ├── scanner.rs       # Parallel drive/directory scanner + live progress
        ├── cleaner.rs       # Allowlist cache/junk detector & enforced deletion
        └── duplicates.rs    # 3-stage BLAKE3 duplicate finder & safe copy removal
```

---

## Development & Testing

### Prerequisites
- **Node.js** (v18+ recommended; verified on `v25.9.0`)
- **Rust** (`rustup` / `cargo`; verified on `1.101.0`)
- **Visual Studio Build Tools** (MSVC C++ workload) & **WebView2** (built into Windows 11)

### Commands
```powershell
# Install frontend dependencies
npm install

# Run the live desktop app in dev mode
npm run tauri dev

# Type-check and build the production frontend
npm run build

# Run all 10 Rust safety, allowlist, and duplicate-detection unit tests
cd src-tauri
cargo test

# Build the production Windows installer (.exe / .msi)
npm run tauri build
```

---

## Documentation
- [Architecture & Data Flow](docs/architecture.md)
- [Safety Model](docs/safety-model.md)
- [Planned Upgrades & Ideas](docs/upgrades.md)
- [Build Log](docs/build-log.md)
