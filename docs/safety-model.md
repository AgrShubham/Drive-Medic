# 6-Layer Safety Model

Preventing accidental removal of important Windows or personal files is the top priority of **Drive Medic**. All safety checks are enforced inside the **Rust backend** (`src-tauri/src/safety.rs`, `src-tauri/src/cleaner.rs`, `src-tauri/src/duplicates.rs`) — the UI cannot bypass them.

## 1. Allowlist-Only Cleaning (Scan + Preview + Delete)
`is_inside_allowlisted_root(path)` enforces that **only** explicitly vetted cache/temp roots can ever be scanned, previewed, or deleted by the Cache & Junk Cleaner:
- **Windows & GPU Caches:** `%TEMP%`, thumbnail caches (`thumbcache_*.db`), DirectX/NVIDIA/AMD shader caches, Crash Dumps, and Windows Update download cache (`SoftwareDistribution\Download`).
- **Browser Caches** *(Chrome, Edge, Brave, Firefox)*: Disk, GPU, and code cache subdirectories only. Cookies, saved passwords, history, extensions, and bookmarks are **never** targeted.
- **App Caches:** Discord and VS Code caches.
- **Developer Caches (opt-in, unchecked by default):** `npm`, `pip`/`uv`, and Cargo download caches.

Even a buggy or unexpected IPC call pointing outside those roots is rejected with `blocked_protected`.

## 2. Hard-Coded Protected Path Guard
Before any delete operation runs, Rust canonicalizes the target path (`fs::canonicalize`) and rejects anything inside:
- `Windows\System32`, `SysWOW64`, `WinSxS`, `Boot`, `Recovery`, `Installer`, `SystemApps`, `System Volume Information`, `$Recycle.Bin`
- Drive roots (e.g., `C:\`, `D:\`)
- Source control & credential folders (`.git`, `.ssh`, `.aws`, `.gnupg`)
- Sensitive browser profile files (`Cookies`, `Login Data`, `Bookmarks`, `History`, `Web Data`, `key4.db`, `logins.json`, `places.sqlite`)
- Personal user folders (`Documents`, `Desktop`, `Pictures`, `Videos`, `Music`) and `Program Files` during auto-cleaning

## 3. Symlink, Junction & Reparse-Point Guard
- Traversal and deletion never follow Windows symlinks, NTFS directory junctions, or OneDrive cloud placeholders (`FILE_ATTRIBUTE_REPARSE_POINT`).
- `WalkDir` uses `filter_entry(|e| e.depth() == 0 || !is_reparse_point(e.path()))` so nested junctions inside `%TEMP%` are never traversed.

## 4. Recycle Bin by Default (Soft Delete)
- Cleaned items are sent to the Windows Recycle Bin via the `trash` crate so they remain recoverable.
- Duplicate Finder cleanup (`delete_duplicate_copies`) **hard-codes `permanent = false`** and locks the oldest **`Original`** copy in every group so at least one copy is always preserved.

## 5. File-Age Filter & Mandatory Dry-Run Preview
- Defaults to skipping files modified within the last **24 hours** across `%TEMP%`, Windows Update download cache, and Crash Dumps.
- Every cache cleanup passes through the **Preview Modal** listing exact paths, sizes, and safety status before deletion runs.

## 6. Locked-File Handling & Audit Log
- In-use/locked files are skipped cleanly without aborting cleanup.
- Every cleanup writes a timestamped JSONL entry to `%LOCALAPPDATA%\DriveMedic\audit-log.jsonl`.

## Automated Verification (`cargo test`)
10 unit tests verify:
- `safety::tests::blocks_critical_windows_paths`
- `safety::tests::blocks_browser_credentials_and_git`
- `safety::tests::blocks_personal_folders_during_auto_clean`
- `safety::tests::allows_temp_cache_paths`
- `safety::tests::safe_delete_removes_temp_file_when_permanent_flag_is_true`
- `safety::tests::recent_file_filter_works`
- `cleaner::tests::rejects_arbitrary_non_cache_paths`
- `cleaner::tests::allows_user_temp_children`
- `cleaner::tests::execute_cleanup_blocks_paths_outside_allowlist`
- `duplicates::tests::finds_exact_duplicates_and_ignores_unique_files`
