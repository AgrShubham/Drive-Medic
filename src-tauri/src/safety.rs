use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::Utc;

use crate::models::AuditLogEntry;

#[cfg(windows)]
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0000_0400;

/// Normalize a path string for reliable case-insensitive Windows prefix/segment matching.
pub fn normalize_for_guard(path: &Path) -> String {
    let mut s = path.to_string_lossy().replace('/', "\\").to_lowercase();
    if let Some(stripped) = s.strip_prefix("\\\\?\\") {
        s = stripped.to_string();
    }
    while s.len() > 3 && s.ends_with('\\') {
        s.pop();
    }
    s
}

/// Returns true if the already-fetched metadata represents a symlink, NTFS junction,
/// or OneDrive reparse point (avoids a duplicate OS syscall).
pub fn is_metadata_reparse_point(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return true;
        }
    }
    false
}

/// Returns true if the path is a symlink, Windows NTFS junction, or OneDrive reparse point.
pub fn is_reparse_point(path: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return false;
    };
    is_metadata_reparse_point(&meta)
}

/// Fast lexical protected-path check for read-only scanning (skips expensive OS canonicalize).
/// Actual deletion (`safe_delete_path`) ALWAYS uses full canonicalized `protected_reason`.
pub fn is_path_protected_fast(path: &Path, is_auto_clean: bool) -> bool {
    protected_reason_inner(path, is_auto_clean, false).is_some()
}

/// Hard-coded protected path guard.
/// When `is_auto_clean` is true, personal user folders and Program Files are also protected.
pub fn protected_reason(path: &Path, is_auto_clean: bool) -> Option<String> {
    protected_reason_inner(path, is_auto_clean, true)
}

fn protected_reason_inner(path: &Path, is_auto_clean: bool, canonicalize: bool) -> Option<String> {
    let resolved = if canonicalize {
        fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
    } else {
        path.to_path_buf()
    };
    let norm = normalize_for_guard(&resolved);

    // Block drive roots like "c:\" or "d:\"
    if norm.len() <= 3 && norm.ends_with('\\') {
        return Some("Drive root is protected".into());
    }

    // Always-blocked critical Windows system paths
    let always_blocked_prefixes = [
        "\\windows\\system32",
        "\\windows\\syswow64",
        "\\windows\\winsxs",
        "\\windows\\boot",
        "\\windows\\recovery",
        "\\windows\\installer",
        "\\windows\\systemapps",
        "\\system volume information",
        "\\$recycle.bin",
    ];
    for pattern in always_blocked_prefixes {
        if norm.contains(pattern) {
            return Some(format!("Critical system path ({pattern})"));
        }
    }

    // Always-blocked source control, credentials, and sensitive browser profile files
    let sensitive_segments = [
        "\\.git\\",
        "\\.ssh\\",
        "\\.aws\\",
        "\\.gnupg\\",
        "\\login data",
        "\\cookies",
        "\\bookmarks",
        "\\history",
        "\\web data",
        "\\key4.db",
        "\\logins.json",
        "\\places.sqlite",
    ];
    let padded = format!("{norm}\\");
    for seg in sensitive_segments {
        if padded.contains(seg) || norm.ends_with(seg.trim_end_matches('\\')) {
            return Some(format!("Sensitive user/browser data ({})", seg.trim_matches('\\')));
        }
    }

    // Also block exact .git / .ssh directories
    for exact in ["\\.git", "\\.ssh", "\\.aws", "\\.gnupg"] {
        if norm.ends_with(exact) {
            return Some(format!("Protected directory ({})", exact.trim_start_matches('\\')));
        }
    }

    if is_auto_clean {
        let auto_clean_blocked = [
            "\\program files\\",
            "\\program files (x86)\\",
            "\\documents\\",
            "\\desktop\\",
            "\\pictures\\",
            "\\videos\\",
            "\\music\\",
        ];
        for seg in auto_clean_blocked {
            if padded.contains(seg) {
                return Some(format!(
                    "Personal or application directory protected from auto-clean ({})",
                    seg.trim_matches('\\')
                ));
            }
        }
    }

    None
}

/// Returns true if a file/dir was modified strictly less than `min_age_hours` ago.
pub fn is_more_recent_than(modified: SystemTime, min_age_hours: u64) -> bool {
    if min_age_hours == 0 {
        return false;
    }
    let now = SystemTime::now();
    match now.duration_since(modified) {
        Ok(elapsed) => elapsed.as_secs() < min_age_hours * 3600,
        Err(_) => true, // Future timestamps treated as recent for safety
    }
}

pub fn modified_epoch_secs(path: &Path) -> u64 {
    fs::symlink_metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Safe deletion result distinguishing blocked, locked, and deleted states.
pub enum DeleteOutcome {
    Deleted,
    BlockedProtected(String),
    BlockedReparse,
    SkippedLocked(String),
    Error(String),
}

pub fn safe_delete_path(path: &Path, permanent: bool, is_auto_clean: bool) -> DeleteOutcome {
    if !path.exists() && fs::symlink_metadata(path).is_err() {
        return DeleteOutcome::SkippedLocked("Path no longer exists".into());
    }
    if is_reparse_point(path) {
        return DeleteOutcome::BlockedReparse;
    }
    if let Some(reason) = protected_reason(path, is_auto_clean) {
        return DeleteOutcome::BlockedProtected(reason);
    }

    let result = if permanent {
        if path.is_dir() {
            fs::remove_dir_all(path)
        } else {
            fs::remove_file(path)
        }
        .map_err(|e| (e.raw_os_error(), e.to_string()))
    } else {
        trash::delete(path).map_err(|e| (None, e.to_string()))
    };

    match result {
        Ok(()) => DeleteOutcome::Deleted,
        Err((Some(code), msg)) if code == 32 || code == 5 => {
            // Windows ERROR_SHARING_VIOLATION (32) or ERROR_ACCESS_DENIED (5)
            DeleteOutcome::SkippedLocked(msg)
        }
        Err((_, msg)) => {
            let lower = msg.to_lowercase();
            if lower.contains("being used by another process")
                || lower.contains("access is denied")
                || lower.contains("locked")
            {
                DeleteOutcome::SkippedLocked(msg)
            } else {
                DeleteOutcome::Error(msg)
            }
        }
    }
}

pub fn audit_log_path() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("DriveMedic").join("audit-log.jsonl")
}

pub fn append_audit_log(entry: &AuditLogEntry) {
    let path = audit_log_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        if let Ok(line) = serde_json::to_string(entry) {
            let _ = writeln!(file, "{line}");
        }
    }
}

pub fn read_audit_log(limit: usize) -> Vec<AuditLogEntry> {
    let path = audit_log_path();
    let Ok(file) = fs::File::open(path) else {
        return Vec::new();
    };
    let reader = BufReader::new(file);
    let mut entries: Vec<AuditLogEntry> = reader
        .lines()
        .map_while(Result::ok)
        .filter_map(|line| serde_json::from_str::<AuditLogEntry>(&line).ok())
        .collect();
    entries.reverse();
    entries.truncate(limit);
    entries
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use tempfile::tempdir;

    #[test]
    fn blocks_critical_windows_paths() {
        assert!(protected_reason(Path::new(r"C:\Windows\System32\kernel32.dll"), true).is_some());
        assert!(protected_reason(Path::new(r"C:\Windows\WinSxS\abc"), false).is_some());
        assert!(protected_reason(Path::new(r"C:\"), true).is_some());
    }

    #[test]
    fn blocks_browser_credentials_and_git() {
        assert!(protected_reason(
            Path::new(r"C:\Users\Alex\AppData\Local\Google\Chrome\User Data\Default\Login Data"),
            true
        )
        .is_some());
        assert!(protected_reason(
            Path::new(r"C:\Users\Alex\AppData\Local\Google\Chrome\User Data\Default\Network\Cookies"),
            true
        )
        .is_some());
        assert!(protected_reason(Path::new(r"D:\repo\.git\HEAD"), true).is_some());
    }

    #[test]
    fn blocks_personal_folders_during_auto_clean() {
        assert!(protected_reason(Path::new(r"C:\Users\Alex\Documents\report.docx"), true).is_some());
        assert!(protected_reason(Path::new(r"C:\Users\Alex\Desktop\photo.png"), true).is_some());
    }

    #[test]
    fn allows_temp_cache_paths() {
        assert!(protected_reason(
            Path::new(r"C:\Users\Alex\AppData\Local\Temp\stale_installer_123.tmp"),
            true
        )
        .is_none());
        assert!(protected_reason(
            Path::new(r"C:\Users\Alex\AppData\Local\Google\Chrome\User Data\Default\Cache\Cache_Data\f_0001"),
            true
        )
        .is_none());
    }

    #[test]
    fn safe_delete_removes_temp_file_when_permanent_flag_is_true() {
        let dir = tempdir().unwrap();
        let temp_path: PathBuf = dir.path().join("junk.tmp");
        fs::write(&temp_path, b"hello").unwrap();
        let outcome = safe_delete_path(&temp_path, true, true);
        assert!(matches!(outcome, DeleteOutcome::Deleted));
        assert!(!temp_path.exists());
    }

    #[test]
    fn recent_file_filter_works() {
        let now = SystemTime::now();
        assert!(is_more_recent_than(now, 24));
        let old = now - std::time::Duration::from_secs(48 * 3600);
        assert!(!is_more_recent_than(old, 24));
    }
}
