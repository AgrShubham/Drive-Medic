use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

use rayon::prelude::*;
use walkdir::WalkDir;

use crate::models::{
    AuditLogEntry, CleanupItemResult, CleanupPreview, CleanupReport, JunkCategory, JunkItem,
    JunkScanSummary, PreviewItem, RiskTier,
};
use crate::safety::{
    append_audit_log, is_metadata_reparse_point, is_more_recent_than, is_path_protected_fast,
    is_reparse_point, modified_epoch_secs, now_iso, protected_reason, safe_delete_path,
    DeleteOutcome,
};

struct TargetSpec {
    id: &'static str,
    group: &'static str,
    name: &'static str,
    description: &'static str,
    risk: RiskTier,
    default_selected: bool,
    requires_admin_hint: bool,
    roots: Vec<PathBuf>,
    filename_prefix: Option<&'static str>,
}

fn build_allowlist_targets() -> Vec<TargetSpec> {
    let local = dirs::data_local_dir().unwrap_or_default();
    let roaming = dirs::config_dir().unwrap_or_default();
    let home = dirs::home_dir().unwrap_or_default();
    let win_dir = PathBuf::from(std::env::var("WINDIR").unwrap_or_else(|_| r"C:\Windows".into()));
    let user_temp = std::env::temp_dir();

    let mut targets = vec![
        TargetSpec {
            id: "user_temp",
            group: "Windows & System",
            name: "User Temporary Files",
            description: "Stale installer and app temporary files inside %TEMP%.",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![user_temp],
            filename_prefix: None,
        },
        TargetSpec {
            id: "thumb_cache",
            group: "Windows & System",
            name: "Thumbnail Cache",
            description: "Windows Explorer cached thumbnails (rebuilt automatically).",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![local.join(r"Microsoft\Windows\Explorer")],
            filename_prefix: Some("thumbcache_"),
        },
        TargetSpec {
            id: "gpu_shader_cache",
            group: "Windows & System",
            name: "GPU & DirectX Shader Cache",
            description: "Compiled DirectX, NVIDIA, and AMD shader caches.",
            risk: RiskTier::Safe,
            default_selected: false,
            requires_admin_hint: false,
            roots: vec![
                local.join("D3DSCache"),
                local.join(r"NVIDIA\DXCache"),
                local.join(r"NVIDIA\GLCache"),
                local.join(r"AMD\DxCache"),
            ],
            filename_prefix: None,
        },
        TargetSpec {
            id: "crash_dumps",
            group: "Windows & System",
            name: "App Crash Dumps",
            description: "Old Windows Error Reporting crash dumps (.dmp).",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![local.join("CrashDumps")],
            filename_prefix: None,
        },
        TargetSpec {
            id: "win_update_cache",
            group: "Windows & System",
            name: "Windows Update Download Cache",
            description: "Downloaded update packages in SoftwareDistribution (may need admin).",
            risk: RiskTier::Review,
            default_selected: false,
            requires_admin_hint: true,
            roots: vec![win_dir.join(r"SoftwareDistribution\Download")],
            filename_prefix: None,
        },
        // Browser Caches (NEVER cookies, passwords, history, bookmarks)
        TargetSpec {
            id: "chrome_cache",
            group: "Browser Caches",
            name: "Google Chrome Cache",
            description: "Disk, GPU, and code cache only. Passwords, cookies, and history are untouched.",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![
                local.join(r"Google\Chrome\User Data\Default\Cache"),
                local.join(r"Google\Chrome\User Data\Default\Code Cache"),
                local.join(r"Google\Chrome\User Data\Default\GPUCache"),
            ],
            filename_prefix: None,
        },
        TargetSpec {
            id: "edge_cache",
            group: "Browser Caches",
            name: "Microsoft Edge Cache",
            description: "Disk, GPU, and code cache only. Passwords, cookies, and history are untouched.",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![
                local.join(r"Microsoft\Edge\User Data\Default\Cache"),
                local.join(r"Microsoft\Edge\User Data\Default\Code Cache"),
                local.join(r"Microsoft\Edge\User Data\Default\GPUCache"),
            ],
            filename_prefix: None,
        },
        TargetSpec {
            id: "brave_cache",
            group: "Browser Caches",
            name: "Brave Browser Cache",
            description: "Disk, GPU, and code cache only. Passwords, cookies, and history are untouched.",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![
                local.join(r"BraveSoftware\Brave-Browser\User Data\Default\Cache"),
                local.join(r"BraveSoftware\Brave-Browser\User Data\Default\Code Cache"),
                local.join(r"BraveSoftware\Brave-Browser\User Data\Default\GPUCache"),
            ],
            filename_prefix: None,
        },
        // App Caches
        TargetSpec {
            id: "discord_cache",
            group: "App Caches",
            name: "Discord Cache",
            description: "Cached images, media, and GPU cache for Discord.",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![
                roaming.join(r"discord\Cache"),
                roaming.join(r"discord\Code Cache"),
                roaming.join(r"discord\GPUCache"),
            ],
            filename_prefix: None,
        },
        TargetSpec {
            id: "vscode_cache",
            group: "App Caches",
            name: "VS Code Cache",
            description: "Cached renderer and extension download files for VS Code.",
            risk: RiskTier::Safe,
            default_selected: true,
            requires_admin_hint: false,
            roots: vec![
                roaming.join(r"Code\Cache"),
                roaming.join(r"Code\CachedData"),
                roaming.join(r"Code\GPUCache"),
            ],
            filename_prefix: None,
        },
        // Developer Caches
        TargetSpec {
            id: "npm_cache",
            group: "Developer Caches",
            name: "npm Cache",
            description: "Cached npm tarballs and package metadata.",
            risk: RiskTier::Review,
            default_selected: false,
            requires_admin_hint: false,
            roots: vec![local.join("npm-cache"), roaming.join("npm-cache")],
            filename_prefix: None,
        },
        TargetSpec {
            id: "pip_cache",
            group: "Developer Caches",
            name: "pip / uv Python Cache",
            description: "Downloaded Python wheel and HTTP caches.",
            risk: RiskTier::Review,
            default_selected: false,
            requires_admin_hint: false,
            roots: vec![local.join(r"pip\cache"), local.join(r"uv\cache")],
            filename_prefix: None,
        },
        TargetSpec {
            id: "cargo_cache",
            group: "Developer Caches",
            name: "Rust Cargo Download Cache",
            description: "Downloaded crate archives inside ~/.cargo/registry/cache.",
            risk: RiskTier::Review,
            default_selected: false,
            requires_admin_hint: false,
            roots: vec![home.join(r".cargo\registry\cache")],
            filename_prefix: None,
        },
    ];

    // Add Firefox cache2 profile folders dynamically if present
    let firefox_profiles = local.join(r"Mozilla\Firefox\Profiles");
    if firefox_profiles.is_dir() {
        let mut ff_roots = Vec::new();
        if let Ok(entries) = fs::read_dir(firefox_profiles) {
            for e in entries.flatten() {
                let cache2 = e.path().join("cache2");
                if cache2.is_dir() && !is_reparse_point(&cache2) {
                    ff_roots.push(cache2);
                }
            }
        }
        if !ff_roots.is_empty() {
            targets.push(TargetSpec {
                id: "firefox_cache",
                group: "Browser Caches",
                name: "Mozilla Firefox Cache",
                description: "Web content cache2 only. Profiles, cookies, and bookmarks are untouched.",
                risk: RiskTier::Safe,
                default_selected: true,
                requires_admin_hint: false,
                roots: ff_roots,
                filename_prefix: None,
            });
        }
    }

    targets
}

/// Checks whether a path is strictly inside one of the explicitly allowlisted cache/temp roots.
/// Enforced at BOTH preview and execution time so even a buggy IPC call cannot delete outside vetted paths.
pub fn is_inside_allowlisted_root(path: &Path) -> bool {
    let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let target_norm = crate::safety::normalize_for_guard(&canonical);
    let specs = build_allowlist_targets();
    for spec in specs {
        for root in spec.roots {
            if !root.exists() {
                continue;
            }
            let root_canon = fs::canonicalize(&root).unwrap_or_else(|_| root.clone());
            let root_norm = crate::safety::normalize_for_guard(&root_canon);
            let prefix = format!("{root_norm}\\");
            if !target_norm.starts_with(&prefix) {
                continue;
            }
            if let Some(fname_prefix) = spec.filename_prefix {
                let fname = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("");
                if !fname
                    .get(..fname_prefix.len())
                    .map(|head| head.eq_ignore_ascii_case(fname_prefix))
                    .unwrap_or(false)
                {
                    continue;
                }
            }
            return true;
        }
    }
    false
}

pub fn scan_junk_categories(min_age_hours: u64) -> JunkScanSummary {
    let started = Instant::now();
    let specs = build_allowlist_targets();

    // Scan all allowlisted cache categories in parallel across CPU cores
    let mut categories: Vec<JunkCategory> = specs
        .into_par_iter()
        .map(|spec| {
            let mut items = Vec::new();
            let mut cat_bytes = 0u64;
            let mut skipped_recent_count = 0u64;

            for root in &spec.roots {
                if !root.exists() || is_reparse_point(root) {
                    continue;
                }
                for entry in WalkDir::new(root)
                    .follow_links(false)
                    .max_depth(4)
                    .into_iter()
                    .filter_entry(|e| e.depth() == 0 || !is_reparse_point(e.path()))
                    .filter_map(Result::ok)
                {
                    let path = entry.path();
                    if path == root {
                        continue;
                    }
                    if !entry.file_type().is_file() {
                        continue;
                    }
                    if let Some(prefix) = spec.filename_prefix {
                        let fname = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                        if !fname
                            .get(..prefix.len())
                            .map(|head| head.eq_ignore_ascii_case(prefix))
                            .unwrap_or(false)
                        {
                            continue;
                        }
                    }
                    // Fast lexical check during read-only scan; deletion still runs full canonicalize
                    if is_path_protected_fast(path, true) {
                        continue;
                    }
                    let Ok(meta) = entry.metadata() else {
                        continue;
                    };
                    if is_metadata_reparse_point(&meta) {
                        continue;
                    }
                    if matches!(spec.id, "user_temp" | "win_update_cache" | "crash_dumps") {
                        if let Ok(modified) = meta.modified() {
                            if is_more_recent_than(modified, min_age_hours) {
                                skipped_recent_count += 1;
                                continue;
                            }
                        }
                    }
                    let size = meta.len();
                    if size == 0 {
                        continue;
                    }
                    cat_bytes = cat_bytes.saturating_add(size);
                    items.push(JunkItem {
                        id: format!("{}:{}", spec.id, items.len()),
                        path: path.to_string_lossy().to_string(),
                        size_bytes: size,
                        modified_epoch_secs: modified_epoch_secs(path),
                        is_dir: false,
                        risk: spec.risk.clone(),
                        reason: spec.name.to_string(),
                    });
                }
            }

            items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
            let item_count = items.len() as u64;
            // Keep payload crisp while still reporting exact total size/count
            items.truncate(300);

            JunkCategory {
                id: spec.id.to_string(),
                group: spec.group.to_string(),
                name: spec.name.to_string(),
                description: spec.description.to_string(),
                risk: spec.risk,
                default_selected: spec.default_selected,
                requires_admin_hint: spec.requires_admin_hint,
                total_bytes: cat_bytes,
                item_count,
                skipped_recent_count,
                items,
            }
        })
        .collect();

    let total_reclaimable_bytes = categories.iter().map(|c| c.total_bytes).sum();
    let total_items = categories.iter().map(|c| c.item_count).sum();
    categories.sort_by(|a, b| b.total_bytes.cmp(&a.total_bytes));

    JunkScanSummary {
        categories,
        total_reclaimable_bytes,
        total_items,
        min_age_hours,
        scan_duration_ms: started.elapsed().as_millis(),
    }
}

pub fn build_cleanup_preview(paths: Vec<(String, String)>, permanent_delete: bool) -> CleanupPreview {
    let mut items = Vec::new();
    let mut total_bytes = 0u64;
    let mut eligible_count = 0usize;
    let mut blocked_count = 0usize;

    for (raw_path, category_name) in paths {
        let p = Path::new(&raw_path);
        if is_reparse_point(p) {
            blocked_count += 1;
            items.push(PreviewItem {
                path: raw_path,
                category_name,
                size_bytes: 0,
                risk: RiskTier::Protected,
                blocked: true,
                status_note: "Blocked: symlink/junction/reparse point".into(),
            });
            continue;
        }
        if let Some(reason) = protected_reason(p, true) {
            blocked_count += 1;
            items.push(PreviewItem {
                path: raw_path,
                category_name,
                size_bytes: 0,
                risk: RiskTier::Protected,
                blocked: true,
                status_note: format!("Blocked: {reason}"),
            });
            continue;
        }
        if !is_inside_allowlisted_root(p) {
            blocked_count += 1;
            items.push(PreviewItem {
                path: raw_path,
                category_name,
                size_bytes: 0,
                risk: RiskTier::Protected,
                blocked: true,
                status_note: "Blocked: path is outside vetted cache/temp allowlist".into(),
            });
            continue;
        }
        let size = fs::symlink_metadata(p).map(|m| m.len()).unwrap_or(0);
        eligible_count += 1;
        total_bytes = total_bytes.saturating_add(size);
        items.push(PreviewItem {
            path: raw_path,
            category_name,
            size_bytes: size,
            risk: RiskTier::Safe,
            blocked: false,
            status_note: if permanent_delete {
                "Ready (permanent delete)".into()
            } else {
                "Ready (Recycle Bin)".into()
            },
        });
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    CleanupPreview {
        items,
        total_bytes,
        eligible_count,
        blocked_count,
        permanent_delete,
    }
}

pub fn execute_cleanup(paths: Vec<String>, permanent_delete: bool) -> CleanupReport {
    let mut results = Vec::new();
    let mut total_bytes_freed = 0u64;
    let mut deleted_count = 0usize;
    let mut skipped_count = 0usize;
    let mut blocked_count = 0usize;
    let mut sample_paths = Vec::new();

    for raw_path in paths {
        let p = Path::new(&raw_path);
        if !is_inside_allowlisted_root(p) {
            blocked_count += 1;
            results.push(CleanupItemResult {
                path: raw_path,
                bytes_freed: 0,
                status: "blocked_protected".into(),
                message: Some("Outside vetted cache/temp allowlist".into()),
            });
            continue;
        }
        let size = fs::symlink_metadata(p).map(|m| m.len()).unwrap_or(0);
        match safe_delete_path(p, permanent_delete, true) {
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
                    message: Some("Symlink, junction, or cloud placeholder skipped".into()),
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
        permanent_delete,
        total_bytes_freed,
        deleted_count,
        skipped_count,
        blocked_count,
        sample_paths,
    });

    CleanupReport {
        timestamp,
        permanent_delete,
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

    #[test]
    fn rejects_arbitrary_non_cache_paths() {
        assert!(!is_inside_allowlisted_root(Path::new(r"D:\MyProjects\important.txt")));
        assert!(!is_inside_allowlisted_root(Path::new(r"C:\Users\Alex\Documents\tax.pdf")));
        assert!(!is_inside_allowlisted_root(Path::new(r"D:\Games\savegame.sav")));
    }

    #[test]
    fn allows_user_temp_children() {
        let p = std::env::temp_dir().join("drivemedic_allowlist_test_probe.tmp");
        assert!(is_inside_allowlisted_root(&p));
    }

    #[test]
    fn execute_cleanup_blocks_paths_outside_allowlist() {
        let fake = std::path::PathBuf::from(r"D:\NonExistentArbitraryFolder\secret.txt");
        let report = execute_cleanup(vec![fake.to_string_lossy().to_string()], false);
        assert_eq!(report.deleted_count, 0);
        assert_eq!(report.blocked_count, 1);
        assert_eq!(report.results[0].status, "blocked_protected");
    }
}
