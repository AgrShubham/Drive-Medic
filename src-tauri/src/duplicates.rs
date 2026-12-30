use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::models::{AuditLogEntry, CleanupItemResult, CleanupReport};
use crate::safety::{
    append_audit_log, is_metadata_reparse_point, modified_epoch_secs, now_iso, safe_delete_path,
    DeleteOutcome,
};

const PARTIAL_READ_BYTES: u64 = 64 * 1024;
const MAX_GROUPS_RETURNED: usize = 200;

#[derive(Debug, Clone, Serialize)]
pub struct DuplicateProgress {
    pub stage: String,
    pub processed: usize,
    pub total: usize,
    pub current_path: String,
    pub elapsed_ms: u128,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateFileEntry {
    pub path: String,
    pub modified_epoch_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub hash: String,
    pub file_size: u64,
    pub wasted_bytes: u64,
    pub files: Vec<DuplicateFileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateScanResult {
    pub root_path: String,
    pub groups: Vec<DuplicateGroup>,
    pub total_groups: usize,
    pub total_duplicate_files: usize,
    pub total_wasted_bytes: u64,
    pub files_inspected: u64,
    pub duration_ms: u128,
    pub cancelled: bool,
}

fn should_skip_system_dir(name: &str) -> bool {
    name.eq_ignore_ascii_case("system volume information")
        || name.eq_ignore_ascii_case("$recycle.bin")
        || name.eq_ignore_ascii_case("windows")
        || name.eq_ignore_ascii_case("program files")
        || name.eq_ignore_ascii_case("program files (x86)")
        || name.eq_ignore_ascii_case(".git")
}

fn emit_throttled(
    app: &AppHandle,
    last_emit: &Mutex<u128>,
    started: Instant,
    stage: &str,
    processed: usize,
    total: usize,
    path: &Path,
) {
    let elapsed = started.elapsed().as_millis();
    if let Ok(mut last) = last_emit.try_lock() {
        if elapsed.saturating_sub(*last) >= 180 {
            *last = elapsed;
            let _ = app.emit(
                "duplicate-progress",
                DuplicateProgress {
                    stage: stage.to_string(),
                    processed,
                    total,
                    current_path: path.to_string_lossy().to_string(),
                    elapsed_ms: elapsed,
                },
            );
        }
    }
}

/// Fast partial BLAKE3 hash (first 64 KB + last 64 KB) to eliminate non-matching same-size files.
fn partial_hash(path: &Path, size: u64) -> Option<blake3::Hash> {
    let mut file = File::open(path).ok()?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = vec![0u8; PARTIAL_READ_BYTES as usize];

    let n = file.read(&mut buf).ok()?;
    hasher.update(&buf[..n]);

    if size > PARTIAL_READ_BYTES * 2 {
        file.seek(SeekFrom::End(-(PARTIAL_READ_BYTES as i64))).ok()?;
        let m = file.read(&mut buf).ok()?;
        hasher.update(&buf[..m]);
    }
    Some(hasher.finalize())
}

/// Full streaming BLAKE3 hash for exact duplicate confirmation.
fn full_hash(path: &Path, cancel: &AtomicBool) -> Option<blake3::Hash> {
    let mut file = File::open(path).ok()?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = vec![0u8; 128 * 1024];
    loop {
        if cancel.load(Ordering::Relaxed) {
            return None;
        }
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hasher.finalize())
}

fn collect_files_by_size(
    dir: &Path,
    min_size_bytes: u64,
    out: &mut HashMap<u64, Vec<PathBuf>>,
    cancel: &AtomicBool,
    seen: &mut usize,
    app: &AppHandle,
    last_emit: &Mutex<u128>,
    started: Instant,
) {
    if cancel.load(Ordering::Relaxed) {
        return;
    }
    let Ok(read_dir) = fs::read_dir(dir) else {
        return;
    };
    for entry in read_dir.flatten() {
        if cancel.load(Ordering::Relaxed) {
            return;
        }
        let p = entry.path();
        let name = entry.file_name();
        if let Some(s) = name.to_str() {
            if should_skip_system_dir(s) {
                continue;
            }
        }
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        if is_metadata_reparse_point(&meta) {
            continue;
        }
        if meta.is_file() {
            let len = meta.len();
            if len >= min_size_bytes {
                out.entry(len).or_default().push(p);
                *seen += 1;
                if *seen % 200 == 0 {
                    emit_throttled(app, last_emit, started, "Stage 1/2 · Indexing file sizes", *seen, 0, dir);
                }
            }
        } else if meta.is_dir() {
            collect_files_by_size(&p, min_size_bytes, out, cancel, seen, app, last_emit, started);
        }
    }
}

/// 3-stage exact duplicate finder with live progress events and cancellation support.
pub fn find_duplicates(
    app: Option<AppHandle>,
    cancel: Arc<AtomicBool>,
    root_path: &str,
    min_size_bytes: u64,
) -> Result<DuplicateScanResult, String> {
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(format!("Path does not exist: {root_path}"));
    }
    let started = Instant::now();
    let last_emit = Mutex::new(0u128);
    let mut seen = 0usize;

    // Stage 1: Group by exact byte size
    let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();
    if let Some(ref handle) = app {
        collect_files_by_size(
            root,
            min_size_bytes.max(1),
            &mut by_size,
            &cancel,
            &mut seen,
            handle,
            &last_emit,
            started,
        );
    } else {
        // Headless fallback for unit tests
        fn collect_plain(
            dir: &Path,
            min_size_bytes: u64,
            out: &mut HashMap<u64, Vec<PathBuf>>,
            seen: &mut usize,
        ) {
            let Ok(read_dir) = fs::read_dir(dir) else { return };
            for entry in read_dir.flatten() {
                let p = entry.path();
                let Ok(meta) = fs::symlink_metadata(&p) else { continue };
                if is_metadata_reparse_point(&meta) { continue; }
                if meta.is_file() && meta.len() >= min_size_bytes {
                    out.entry(meta.len()).or_default().push(p);
                    *seen += 1;
                } else if meta.is_dir() {
                    collect_plain(&p, min_size_bytes, out, seen);
                }
            }
        }
        collect_plain(root, min_size_bytes.max(1), &mut by_size, &mut seen);
    }

    let size_collisions: Vec<(u64, Vec<PathBuf>)> = by_size
        .into_iter()
        .filter(|(_, paths)| paths.len() >= 2)
        .collect();

    let total_groups_to_hash = size_collisions.len();
    let processed_counter = AtomicUsize::new(0);

    // Stage 2 & 3: Parallel partial hash -> full BLAKE3 hash
    let mut groups: Vec<DuplicateGroup> = size_collisions
        .into_par_iter()
        .flat_map(|(size, paths)| {
            if cancel.load(Ordering::Relaxed) {
                return Vec::new();
            }
            let done = processed_counter.fetch_add(1, Ordering::Relaxed) + 1;
            if let Some(ref handle) = app {
                if let Some(first) = paths.first() {
                    emit_throttled(
                        handle,
                        &last_emit,
                        started,
                        "Stage 2/2 · Hashing same-size candidates",
                        done,
                        total_groups_to_hash,
                        first,
                    );
                }
            }

            let mut by_partial: HashMap<[u8; 32], Vec<PathBuf>> = HashMap::new();
            for p in paths {
                if cancel.load(Ordering::Relaxed) {
                    return Vec::new();
                }
                if let Some(h) = partial_hash(&p, size) {
                    by_partial.entry(*h.as_bytes()).or_default().push(p);
                }
            }

            let mut found = Vec::new();
            for (_, partial_matches) in by_partial {
                if partial_matches.len() < 2 {
                    continue;
                }
                let mut by_full: HashMap<String, Vec<PathBuf>> = HashMap::new();
                for p in partial_matches {
                    if cancel.load(Ordering::Relaxed) {
                        break;
                    }
                    if let Some(h) = full_hash(&p, &cancel) {
                        by_full.entry(h.to_hex().to_string()).or_default().push(p);
                    }
                }
                for (hash, exact_files) in by_full {
                    if exact_files.len() >= 2 {
                        let mut entries: Vec<DuplicateFileEntry> = exact_files
                            .into_iter()
                            .map(|p| {
                                let m = modified_epoch_secs(&p);
                                DuplicateFileEntry {
                                    path: p.to_string_lossy().to_string(),
                                    modified_epoch_secs: m,
                                }
                            })
                            .collect();
                        entries.sort_by_key(|e| e.modified_epoch_secs);
                        let wasted = size.saturating_mul((entries.len() - 1) as u64);
                        found.push(DuplicateGroup {
                            hash,
                            file_size: size,
                            wasted_bytes: wasted,
                            files: entries,
                        });
                    }
                }
            }
            found
        })
        .collect();

    groups.sort_by(|a, b| b.wasted_bytes.cmp(&a.wasted_bytes));
    let total_groups = groups.len();
    let total_duplicate_files: usize = groups.iter().map(|g| g.files.len() - 1).sum();
    let total_wasted_bytes: u64 = groups.iter().map(|g| g.wasted_bytes).sum();
    groups.truncate(MAX_GROUPS_RETURNED);

    Ok(DuplicateScanResult {
        root_path: root_path.to_string(),
        groups,
        total_groups,
        total_duplicate_files,
        total_wasted_bytes,
        files_inspected: seen as u64,
        duration_ms: started.elapsed().as_millis(),
        cancelled: cancel.load(Ordering::Relaxed),
    })
}

/// Safely moves user-selected duplicate copies to the Windows Recycle Bin.
/// Always enforces Recycle Bin (never permanent wipe), symlink checks, and protected-path guards.
pub fn delete_duplicate_copies(paths: Vec<String>) -> CleanupReport {
    let mut results = Vec::new();
    let mut total_bytes_freed = 0u64;
    let mut deleted_count = 0usize;
    let mut skipped_count = 0usize;
    let mut blocked_count = 0usize;
    let mut sample_paths = Vec::new();

    for raw_path in paths {
        let p = Path::new(&raw_path);
        let size = fs::symlink_metadata(p).map(|m| m.len()).unwrap_or(0);
        // Always soft-delete to Recycle Bin (permanent = false) with critical-path guard
        match safe_delete_path(p, false, false) {
            DeleteOutcome::Deleted => {
                deleted_count += 1;
                total_bytes_freed = total_bytes_freed.saturating_add(size);
                if sample_paths.len() < 15 {
                    sample_paths.push(raw_path.clone());
                }
                results.push(CleanupItemResult {
                    path: raw_path,
                    bytes_freed: size,
                    status: "deleted".into(),
                    message: None,
                });
            }
            DeleteOutcome::BlockedProtected(reason) => {
                blocked_count += 1;
                results.push(CleanupItemResult {
                    path: raw_path,
                    bytes_freed: 0,
                    status: "blocked_protected".into(),
                    message: Some(reason),
                });
            }
            DeleteOutcome::BlockedReparse => {
                blocked_count += 1;
                results.push(CleanupItemResult {
                    path: raw_path,
                    bytes_freed: 0,
                    status: "blocked_reparse".into(),
                    message: Some("Symlink or junction skipped".into()),
                });
            }
            DeleteOutcome::SkippedLocked(msg) => {
                skipped_count += 1;
                results.push(CleanupItemResult {
                    path: raw_path,
                    bytes_freed: 0,
                    status: "skipped_locked".into(),
                    message: Some(msg),
                });
            }
            DeleteOutcome::Error(msg) => {
                skipped_count += 1;
                results.push(CleanupItemResult {
                    path: raw_path,
                    bytes_freed: 0,
                    status: "error".into(),
                    message: Some(msg),
                });
            }
        }
    }

    let timestamp = now_iso();
    append_audit_log(&AuditLogEntry {
        timestamp: timestamp.clone(),
        permanent_delete: false,
        total_bytes_freed,
        deleted_count,
        skipped_count,
        blocked_count,
        sample_paths,
    });

    CleanupReport {
        timestamp,
        permanent_delete: false,
        total_bytes_freed,
        deleted_count,
        skipped_count,
        blocked_count,
        results,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn finds_exact_duplicates_and_ignores_unique_files() {
        let dir = tempdir().unwrap();
        let a = dir.path().join("a.bin");
        let b = dir.path().join("b.bin");
        let c = dir.path().join("c_same_size_diff.bin");
        let d = dir.path().join("d_unique.bin");

        fs::write(&a, b"duplicate-content-12345").unwrap();
        fs::write(&b, b"duplicate-content-12345").unwrap();
        fs::write(&c, b"different-content-12345").unwrap();
        fs::write(&d, b"tiny").unwrap();

        let res = find_duplicates(None, Arc::new(AtomicBool::new(false)), dir.path().to_str().unwrap(), 1).unwrap();
        assert_eq!(res.total_groups, 1);
        assert_eq!(res.total_duplicate_files, 1);
        assert_eq!(res.groups[0].files.len(), 2);
        assert_eq!(res.groups[0].wasted_bytes, b"duplicate-content-12345".len() as u64);
    }
}
