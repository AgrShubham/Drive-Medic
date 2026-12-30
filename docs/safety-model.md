# 6-Layer Safety Model

Preventing accidental removal of important Windows or personal files is the top priority of this application. All safety checks are enforced inside the **Rust backend** (`src-tauri/src/safety.rs`) — the UI cannot bypass them.

## 1. Allowlist-Only Auto-Cleaning
The automatic junk/cache cleaner only scans explicitly vetted paths:
- **Windows & GPU Caches:** `%TEMP%`, thumbnail caches (`thumbcache_*.db`), DirectX/NVIDIA/AMD shader caches, Recycle Bin summary, and (with optional elevation) Windows Update download cache (`SoftwareDistribution\Download`).
- **Browser Caches** *(Chrome, Edge, Brave, Firefox, Opera)*: Disk, GPU, and code cache subdirectories only. Cookies, saved passwords, history, extensions, and bookmarks are **never** targeted.
- **App Caches:** Discord, Slack, Teams, Spotify, Steam shader/download caches.
- **Developer Caches:** `npm`/`pnpm`/`yarn`, `pip`/`uv`, Cargo, NuGet, Gradle caches.

Unknown folders are never auto-selected for cleaning.

## 2. Hard-Coded Protected Path Guard
Before any delete operation runs, Rust canonicalizes the target path and rejects anything inside:
- `C:\Windows\System32`, `SysWOW64`, `WinSxS`, `Boot`, `Recovery`
- `C:\Program Files`, `C:\Program Files (x86)`, `C:\ProgramData` (outside explicit allowlisted caches)
- Personal user folders (`Documents`, `Desktop`, `Pictures`, `Videos`, `Music`) for auto-cleaning
- `.git` directories and SSH/credential folders (`.ssh`, `.aws`, `.gnupg`)
- Sensitive browser profile files (`Cookies`, `Login Data`, `Bookmarks`, `History`, `Web Data`)

## 3. Symlink, Junction & Reparse-Point Guard
Traversal and deletion never follow Windows symlinks, NTFS directory junctions, or OneDrive cloud placeholders. This prevents a crafted or redirected link inside a temp folder from deleting real files elsewhere.

## 4. Recycle Bin by Default (Soft Delete)
Cleaned items are sent to the Windows Recycle Bin using the `trash` crate so they remain recoverable. Permanent deletion requires an explicit opt-in toggle from the user.

## 5. File-Age Filter & Mandatory Dry-Run Preview
- Defaults to skipping temporary files modified within the last **24 hours**, protecting active installers and running apps.
- Every cleanup passes through a **Preview Modal** listing exact paths, file counts, byte sizes, and risk tiers (`Safe`, `Review`, `Protected`) before anything is deleted.

## 6. Locked-File Handling & Audit Log
- Files currently locked by running apps or browsers are skipped cleanly without aborting the cleanup.
- Every cleanup writes a timestamped audit log entry recording freed bytes, deleted paths, and skipped/locked items.
