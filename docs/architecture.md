# Architecture & Data Flow

## Tech Stack
| Layer | Technology | Why It Was Chosen |
| :--- | :--- | :--- |
| Desktop Shell | **Tauri v2** | Tiny installer, uses Windows WebView2 runtime, minimal idle RAM. |
| Backend Engine | **Rust** | Memory safety, zero GC pauses, fast parallel filesystem I/O. |
| Frontend UI | **React 19 + TypeScript + Vite 6** | Fast iteration, strict typing, interactive visualizations. |

## High-Level IPC Flow
```text
React Frontend (src/)
   │
   │  Typed invoke() & event listeners (src/lib/api.ts)
   │    Events: scan-progress, duplicate-progress
   ▼
Tauri v2 Command Layer (src-tauri/src/lib.rs) + managed ScanState (cancel flag)
   ├── scanner.rs     ──► Drive listing & fully parallel folder scanner
   ├── cleaner.rs     ──► Allowlist cache/junk detector & allowlist-enforced deletion
   ├── duplicates.rs  ──► 3-stage BLAKE3 duplicate finder & Recycle-Bin copy removal
   ├── safety.rs      ──► 6-layer path guard, reparse checks, Recycle Bin & JSONL logger
   └── models.rs      ──► Serde-serialized structs mirrored in src/types/index.ts
```

## Key Rust Crates
- `tauri` (v2) — Desktop runtime, IPC commands, and progress event emission
- `serde` / `serde_json` — Type-safe JSON serialization between Rust and TypeScript
- `sysinfo` — Drive enumeration (total/used/free bytes, filesystem type)
- `walkdir` / `rayon` — Parallel directory traversal (symlink following disabled)
- `blake3` — High-speed cryptographic hashing for exact duplicate detection
- `trash` — Safe deletion to the Windows Recycle Bin
- `chrono` — File-age filtering and timestamped audit logs
- `dirs` — Reliable resolution of Windows user/local/roaming app-data directories

## Performance Design
- **Single metadata syscall per entry:** `is_metadata_reparse_point(&meta)` reuses `fs::symlink_metadata()`.
- **Parallel deep counting:** `count_dir_parallel()` fans subdirectories across `rayon` threads instead of single-threaded `WalkDir`.
- **Zero-allocation classification:** `eq_ignore_ascii_case()` + fixed 7-slot `CatBuckets` struct.
- **Parallel cache scanning:** `rayon::into_par_iter()` across allowlisted cache categories.
