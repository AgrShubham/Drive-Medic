use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use rayon::prelude::*;
use serde::Serialize;
use sysinfo::Disks;
use tauri::{AppHandle, Emitter};

use crate::models::{CategoryStat, DriveInfo, FileNode, ScanResult};
use crate::safety::is_metadata_reparse_point;

const MAX_CHILDREN_PER_NODE: usize = 25;

#[derive(Debug, Clone, Serialize)]
pub struct ScanProgress {
    pub files_scanned: u64,
    pub bytes_scanned: u64,
    pub current_path: String,
    pub elapsed_ms: u128,
}

/// Fixed-slot category accumulator — avoids HashMap hashing & String allocations on millions of files.
#[derive(Clone, Copy, Default)]
struct CatBuckets {
    bytes: [u64; 7],
    files: [u64; 7],
}

const CAT_NAMES: [&str; 7] = [
    "Media",
    "Archives",
    "Apps & System",
    "Documents",
    "Code & Dev",
    "Temp & Logs",
    "Other",
];

impl CatBuckets {
    #[inline]
    fn add(&mut self, idx: usize, len: u64) {
        self.bytes[idx] = self.bytes[idx].saturating_add(len);
        self.files[idx] += 1;
    }

    #[inline]
    fn merge(&mut self, other: &CatBuckets) {
        for i in 0..7 {
            self.bytes[i] = self.bytes[i].saturating_add(other.bytes[i]);
            self.files[i] += other.files[i];
        }
    }
}

pub fn list_drives() -> Vec<DriveInfo> {
    let disks = Disks::new_with_refreshed_list();
    let mut drives: Vec<DriveInfo> = disks
        .iter()
        .map(|disk| {
            let total = disk.total_space();
            let available = disk.available_space();
            let used = total.saturating_sub(available);
            let used_percent = if total > 0 {
                (used as f64 / total as f64) * 100.0
            } else {
                0.0
            };
            let mount = disk.mount_point().to_string_lossy().to_string();
            let name_raw = disk.name().to_string_lossy().to_string();
            let name = if name_raw.trim().is_empty() {
                format!("Local Disk ({})", mount.trim_end_matches('\\'))
            } else {
                name_raw
            };
            DriveInfo {
                name,
                mount_point: mount,
                file_system: disk.file_system().to_string_lossy().to_string(),
                total_bytes: total,
                available_bytes: available,
                used_bytes: used,
                used_percent,
                is_removable: disk.is_removable(),
            }
        })
        .collect();
    drives.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
    drives
}

/// Zero-allocation case-insensitive extension classifier.
#[inline]
fn classify_ext_idx(path: &Path) -> usize {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return 6; // Other
    };
    const MEDIA: &[&str] = &[
        "mp4", "mkv", "avi", "mov", "wmv", "webm", "mp3", "wav", "flac", "aac", "png", "jpg",
        "jpeg", "gif", "webp", "bmp", "heic", "svg",
    ];
    const ARCHIVES: &[&str] = &["zip", "rar", "7z", "tar", "gz", "xz", "iso", "cab"];
    const APPS: &[&str] = &["exe", "msi", "dll", "sys", "appx", "msix", "bat", "ps1"];
    const DOCS: &[&str] = &[
        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv",
    ];
    const CODE: &[&str] = &[
        "rs", "ts", "tsx", "js", "jsx", "py", "java", "cs", "cpp", "c", "h", "go", "json", "toml",
        "yaml", "yml", "lock", "wasm", "map",
    ];
    const TEMP: &[&str] = &["tmp", "temp", "bak", "old", "log", "dmp", "cache"];

    if MEDIA.iter().any(|k| ext.eq_ignore_ascii_case(k)) {
        0
    } else if ARCHIVES.iter().any(|k| ext.eq_ignore_ascii_case(k)) {
        1
    } else if APPS.iter().any(|k| ext.eq_ignore_ascii_case(k)) {
        2
    } else if DOCS.iter().any(|k| ext.eq_ignore_ascii_case(k)) {
        3
    } else if CODE.iter().any(|k| ext.eq_ignore_ascii_case(k)) {
        4
    } else if TEMP.iter().any(|k| ext.eq_ignore_ascii_case(k)) {
        5
    } else {
        6
    }
}

pub fn classify_extension(path: &Path) -> &'static str {
    CAT_NAMES[classify_ext_idx(path)]
}

#[inline]
fn should_skip_noisy_system_dir(name: &str) -> bool {
    name.eq_ignore_ascii_case("system volume information")
        || name.eq_ignore_ascii_case("$recycle.bin")
        || name.eq_ignore_ascii_case("config.msi")
        || name.eq_ignore_ascii_case("recovery")
}

struct ScanCtx {
    cancel: Arc<AtomicBool>,
    files: AtomicU64,
    bytes: AtomicU64,
    last_emit_ms: Mutex<u128>,
    started: Instant,
    app: AppHandle,
}

impl ScanCtx {
    #[inline]
    fn tick(&self, delta_files: u64, delta_bytes: u64, path: &Path) {
        let f = self.files.fetch_add(delta_files, Ordering::Relaxed) + delta_files;
        let b = self.bytes.fetch_add(delta_bytes, Ordering::Relaxed) + delta_bytes;
        let elapsed = self.started.elapsed().as_millis();
        if let Ok(mut last) = self.last_emit_ms.try_lock() {
            if elapsed.saturating_sub(*last) >= 180 {
                *last = elapsed;
                let _ = self.app.emit(
                    "scan-progress",
                    ScanProgress {
                        files_scanned: f,
                        bytes_scanned: b,
                        current_path: path.to_string_lossy().to_string(),
                        elapsed_ms: elapsed,
                    },
                );
            }
        }
    }

    #[inline]
    fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }
}

/// Scans a directory or drive root fully in parallel with zero redundant metadata syscalls,
/// zero-allocation extension classification, live progress events, and cancel support.
pub fn scan_directory(
    app: AppHandle,
    cancel: Arc<AtomicBool>,
    root_path: &str,
    max_depth: usize,
) -> Result<ScanResult, String> {
    let root = Path::new(root_path);
    if !root.exists() {
        return Err(format!("Path does not exist: {root_path}"));
    }
    let ctx = Arc::new(ScanCtx {
        cancel,
        files: AtomicU64::new(0),
        bytes: AtomicU64::new(0),
        last_emit_ms: Mutex::new(0),
        started: Instant::now(),
        app,
    });

    let entries: Vec<_> = fs::read_dir(root)
        .map_err(|e| format!("Unable to read directory: {e}"))?
        .filter_map(Result::ok)
        .collect();

    let results: Vec<(FileNode, u64, u64, CatBuckets)> = entries
        .par_iter()
        .filter_map(|entry| {
            if ctx.cancelled() {
                return None;
            }
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if should_skip_noisy_system_dir(&name) {
                return None;
            }
            // Single metadata syscall per entry (checks both reparse point and size/type)
            let meta = fs::symlink_metadata(&path).ok()?;
            if is_metadata_reparse_point(&meta) {
                return None;
            }

            if meta.is_file() {
                let len = meta.len();
                let cat_idx = classify_ext_idx(&path);
                ctx.tick(1, len, &path);
                let mut buckets = CatBuckets::default();
                buckets.add(cat_idx, len);
                let node = FileNode {
                    name,
                    path: path.to_string_lossy().to_string(),
                    size_bytes: len,
                    file_count: 1,
                    is_dir: false,
                    category: CAT_NAMES[cat_idx].to_string(),
                    children: Vec::new(),
                };
                return Some((node, 0, 0, buckets));
            }

            if meta.is_dir() {
                let (node, dirs, skipped, buckets) =
                    scan_subtree(&ctx, &path, name, 1, max_depth);
                return Some((node, dirs + 1, skipped, buckets));
            }
            None
        })
        .collect();

    let mut children = Vec::with_capacity(results.len());
    let mut total_bytes = 0u64;
    let mut total_files = 0u64;
    let mut total_dirs = 0u64;
    let mut total_skipped = 0u64;
    let mut cat_totals = CatBuckets::default();

    for (node, dirs, skipped, buckets) in results {
        total_bytes = total_bytes.saturating_add(node.size_bytes);
        total_files = total_files.saturating_add(node.file_count);
        total_dirs = total_dirs.saturating_add(dirs);
        total_skipped = total_skipped.saturating_add(skipped);
        cat_totals.merge(&buckets);
        children.push(node);
    }

    children.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    let root_name = root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| root_path.to_string());

    let mut categories: Vec<CategoryStat> = (0..7)
        .filter(|&i| cat_totals.files[i] > 0)
        .map(|i| CategoryStat {
            category: CAT_NAMES[i].to_string(),
            size_bytes: cat_totals.bytes[i],
            file_count: cat_totals.files[i],
        })
        .collect();
    categories.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));

    Ok(ScanResult {
        root_path: root_path.to_string(),
        total_bytes,
        total_files,
        total_dirs,
        skipped_reparse_or_denied: total_skipped,
        duration_ms: ctx.started.elapsed().as_millis(),
        root_node: FileNode {
            name: root_name,
            path: root_path.to_string(),
            size_bytes: total_bytes,
            file_count: total_files,
            is_dir: true,
            category: "Folder".into(),
            children,
        },
        categories,
    })
}

/// Fast parallel recursive counter used beyond `max_depth` — replaces single-threaded WalkDir
/// and skips building FileNode trees for deep subdirectories.
fn count_dir_parallel(ctx: &Arc<ScanCtx>, dir: &Path) -> (u64, u64, u64, u64, CatBuckets) {
    let mut size_bytes = 0u64;
    let mut file_count = 0u64;
    let mut dir_count = 0u64;
    let mut skipped = 0u64;
    let mut buckets = CatBuckets::default();

    if ctx.cancelled() {
        return (0, 0, 0, 0, buckets);
    }

    let Ok(read_dir) = fs::read_dir(dir) else {
        return (0, 0, 0, 1, buckets);
    };

    let mut subdirs = Vec::new();
    let mut batch_files = 0u64;
    let mut batch_bytes = 0u64;

    for entry in read_dir.flatten() {
        let p = entry.path();
        let name = entry.file_name();
        if let Some(s) = name.to_str() {
            if should_skip_noisy_system_dir(s) {
                skipped += 1;
                continue;
            }
        }
        let Ok(meta) = fs::symlink_metadata(&p) else {
            skipped += 1;
            continue;
        };
        if is_metadata_reparse_point(&meta) {
            skipped += 1;
            continue;
        }
        if meta.is_file() {
            let len = meta.len();
            buckets.add(classify_ext_idx(&p), len);
            size_bytes = size_bytes.saturating_add(len);
            file_count += 1;
            batch_files += 1;
            batch_bytes = batch_bytes.saturating_add(len);
        } else if meta.is_dir() {
            dir_count += 1;
            subdirs.push(p);
        }
    }

    if batch_files > 0 {
        ctx.tick(batch_files, batch_bytes, dir);
    }

    if !subdirs.is_empty() && !ctx.cancelled() {
        // Fan out subdirectories across rayon threads when there are multiple folders
        let sub_totals: Vec<(u64, u64, u64, u64, CatBuckets)> = if subdirs.len() >= 2 {
            subdirs
                .par_iter()
                .map(|sd| count_dir_parallel(ctx, sd))
                .collect()
        } else {
            vec![count_dir_parallel(ctx, &subdirs[0])]
        };
        for (sb, sf, sd, ss, sbuckets) in sub_totals {
            size_bytes = size_bytes.saturating_add(sb);
            file_count = file_count.saturating_add(sf);
            dir_count = dir_count.saturating_add(sd);
            skipped = skipped.saturating_add(ss);
            buckets.merge(&sbuckets);
        }
    }

    (size_bytes, file_count, dir_count, skipped, buckets)
}

fn scan_subtree(
    ctx: &Arc<ScanCtx>,
    dir: &Path,
    name: String,
    depth: usize,
    max_depth: usize,
) -> (FileNode, u64, u64, CatBuckets) {
    let mut size_bytes = 0u64;
    let mut file_count = 0u64;
    let mut dir_count = 0u64;
    let mut skipped = 0u64;
    let mut buckets = CatBuckets::default();
    let mut children = Vec::new();

    if ctx.cancelled() {
        return (
            FileNode {
                name,
                path: dir.to_string_lossy().to_string(),
                size_bytes: 0,
                file_count: 0,
                is_dir: true,
                category: "Folder".into(),
                children: Vec::new(),
            },
            0,
            0,
            buckets,
        );
    }

    if depth < max_depth {
        if let Ok(read_dir) = fs::read_dir(dir) {
            let entries: Vec<_> = read_dir.flatten().collect();
            let sub_results: Vec<_> = entries
                .par_iter()
                .filter_map(|entry| {
                    if ctx.cancelled() {
                        return None;
                    }
                    let p = entry.path();
                    let child_name = entry.file_name().to_string_lossy().to_string();
                    if should_skip_noisy_system_dir(&child_name) {
                        return None;
                    }
                    let meta = fs::symlink_metadata(&p).ok()?;
                    if is_metadata_reparse_point(&meta) {
                        return None;
                    }
                    if meta.is_file() {
                        let len = meta.len();
                        let cat_idx = classify_ext_idx(&p);
                        ctx.tick(1, len, &p);
                        let mut m = CatBuckets::default();
                        m.add(cat_idx, len);
                        Some((
                            FileNode {
                                name: child_name,
                                path: p.to_string_lossy().to_string(),
                                size_bytes: len,
                                file_count: 1,
                                is_dir: false,
                                category: CAT_NAMES[cat_idx].to_string(),
                                children: Vec::new(),
                            },
                            0u64,
                            0u64,
                            m,
                        ))
                    } else if meta.is_dir() {
                        let (sub, sd, ss, sb) =
                            scan_subtree(ctx, &p, child_name, depth + 1, max_depth);
                        Some((sub, sd + 1, ss, sb))
                    } else {
                        None
                    }
                })
                .collect();

            for (node, sd, ss, sb) in sub_results {
                size_bytes = size_bytes.saturating_add(node.size_bytes);
                file_count = file_count.saturating_add(node.file_count);
                dir_count = dir_count.saturating_add(sd);
                skipped = skipped.saturating_add(ss);
                buckets.merge(&sb);
                children.push(node);
            }
        } else {
            skipped += 1;
        }
        children.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        children.truncate(MAX_CHILDREN_PER_NODE);
    } else {
        let (sb, sf, sd, ss, sbuckets) = count_dir_parallel(ctx, dir);
        size_bytes = sb;
        file_count = sf;
        dir_count = sd;
        skipped = ss;
        buckets = sbuckets;
    }

    (
        FileNode {
            name,
            path: dir.to_string_lossy().to_string(),
            size_bytes,
            file_count,
            is_dir: true,
            category: "Folder".into(),
            children,
        },
        dir_count,
        skipped,
        buckets,
    )
}
