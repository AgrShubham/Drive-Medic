# Architecture & Data Flow

## Tech Stack
| Layer | Technology | Why It Was Chosen |
| :--- | :--- | :--- |
| Desktop Shell | **Tauri v2** | Tiny installer (~10 MB), uses existing Windows WebView2 runtime, minimal idle RAM. |
| Backend Engine | **Rust** | Memory safety, zero garbage-collection pauses, fast parallel filesystem I/O. |
| Frontend UI | **React + TypeScript + Vite** | Fast iteration, strict typing, rich interactive visualization (treemap + tables). |

## High-Level Flow
```text
React Frontend (src/)
   │
   │  Typed invoke() IPC calls (src/lib/api.ts)
   ▼
Tauri v2 Command Layer (src-tauri/src/lib.rs)
   ├── scanner.rs  ──► Drive discovery & parallel folder-size scanning
   ├── cleaner.rs  ──► Allowlist cache/junk detection & deletion orchestration
   ├── safety.rs   ──► 6-layer path validation, symlink checks, Recycle Bin & audit log
   └── models.rs   ──► Serde-serialized structs mirrored in src/types/
```

## Planned Rust Dependencies
- `tauri` (v2) — Desktop runtime & IPC commands
- `serde` / `serde_json` — Type-safe JSON serialization between Rust and TypeScript
- `sysinfo` — Drive enumeration (total/used/free bytes, filesystem type)
- `walkdir` / `rayon` — Fast parallel directory traversal (symlink following disabled)
- `trash` — Safe deletion to the Windows Recycle Bin
- `chrono` — File-age filtering and timestamped audit logs
- `dirs` — Reliable resolution of Windows user/local/roaming app-data directories

## Planned Frontend Modules
- `DriveCards.tsx` — Drive usage overview cards with quick-scan buttons
- `TreemapView.tsx` — Zoomable interactive treemap with breadcrumb navigation
- `FileTreeTable.tsx` — Sortable folder/file breakdown with "Open in Explorer"
- `CleanerView.tsx` — Categorized junk & cache scanner with risk badges
- `PreviewModal.tsx` — Mandatory dry-run preview showing exact paths & sizes before deletion
- `AuditLogView.tsx` — History of cleaned items, freed bytes, and skipped files
