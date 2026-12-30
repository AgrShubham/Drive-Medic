# Drive Medic — Planned Upgrades & Future Ideas

A living backlog of potential features, architectural upgrades, and ideas to evaluate after the core MVP is battle-tested.

---

## 1. Optional 100% Local AI Storage Assistant *(Idea)*
- **Goal:** Provide a read-only chat guide inside Drive Medic that explains drive usage, identifies large/unusual folders, and gives plain-English safety advice about caches — without any cloud calls or file paths leaving the PC.
- **Recommended Integration (Keeps Installer Lightweight):**
  - Connect to a local **Ollama** runtime (`http://localhost:11434`, e.g., `llama3.2:3b` or `qwen2.5:3b`).
  - Optional support for any OpenAI-compatible local server (**LM Studio**, `llama.cpp` at `http://localhost:1234/v1`).
  - **Built-in offline fallback:** Deterministic helper answering basic questions straight from the current scan summary when no local model is running.
- **Example Questions:**
  - *"What's taking up the most space on D:?"*
  - *"Is it safe to clear DirectX shader cache or `npm-cache`?"*
  - *"Summarize what I can free without touching any project folders."*
- **Strict Safety Boundary:** Read-only only. The AI may explain, summarize, and suggest items to inspect, but can **never** execute deletions directly. All cleanup still passes through the mandatory **Dry-Run Preview**.
- **Placement:** Opt-in **Assistant** tab + configurable endpoint URL in **Settings**.

---

## 2. Scanning & Performance Upgrades
- **NTFS MFT Direct Scanner (Optional Admin Mode):** Near-instant full-drive scans for NTFS volumes by reading the Master File Table directly, keeping parallel `rayon` directory walking as the non-admin fallback.
- **Duplicate File Finder:** Fast content hashing with **BLAKE3** (size-bucketed first so only matching sizes are hashed) with side-by-side preview before removal.
- **Persistent Scan Cache:** Save recent drive scan snapshots so reopening Drive Medic shows instant last-known usage with a "Last scanned" timestamp.

---

## 3. Cleaner & Safety Upgrades
- **Custom Exclusion List (in Settings):** Let users pin folders or file patterns they never want scanned or suggested for cleanup.
- **Opt-In Dev Artifact Scanner:** Detect stale `node_modules/`, Rust `target/`, Python `venv/` / `__pycache__/`, and build caches inside user-chosen project directories (with last-modified age).
- **Scheduled Low-Disk Reminders:** Optional weekly notification when a drive drops below a free-space threshold (alert only — never silent deletion).
- **Admin Elevation Prompt for System Caches:** Scoped UAC elevation only when the user explicitly selects protected caches like `SoftwareDistribution\Download`.

---

## 4. Native Windows 11 Polish
- **OS-Level Mica Backdrop:** Optional `window-vibrancy` Mica effect on the navigation rail for Windows 11 users.
- **Snap-Compatible Custom Titlebar:** Tighter native window chrome integration while preserving Snap Layouts.
- **Production Installer Packaging:** Configure signed Windows `.exe` / `.msi` build via `npm run tauri build`.
