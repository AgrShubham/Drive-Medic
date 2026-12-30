pub mod cleaner;
pub mod duplicates;
pub mod models;
pub mod safety;
pub mod scanner;

use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, State};

use duplicates::DuplicateScanResult;
use models::{AuditLogEntry, CleanupPreview, CleanupReport, DriveInfo, JunkScanSummary, ScanResult};

struct ScanState {
    cancel_flag: Arc<AtomicBool>,
}

#[tauri::command]
fn list_drives() -> Vec<DriveInfo> {
    scanner::list_drives()
}

#[tauri::command]
fn cancel_scan(state: State<'_, ScanState>) {
    state.cancel_flag.store(true, Ordering::Relaxed);
}

#[tauri::command]
async fn scan_directory(
    app: AppHandle,
    state: State<'_, ScanState>,
    path: String,
    max_depth: Option<usize>,
) -> Result<ScanResult, String> {
    let depth = max_depth.unwrap_or(2).clamp(1, 4);
    state.cancel_flag.store(false, Ordering::Relaxed);
    let cancel = Arc::clone(&state.cancel_flag);
    tauri::async_runtime::spawn_blocking(move || scanner::scan_directory(app, cancel, &path, depth))
        .await
        .map_err(|e| format!("Scan task failed: {e}"))?
}

#[tauri::command]
async fn scan_junk_categories(min_age_hours: Option<u64>) -> Result<JunkScanSummary, String> {
    let age = min_age_hours.unwrap_or(24);
    tauri::async_runtime::spawn_blocking(move || cleaner::scan_junk_categories(age))
        .await
        .map_err(|e| format!("Junk scan failed: {e}"))
}

#[tauri::command]
fn build_cleanup_preview(
    items: Vec<(String, String)>,
    permanent_delete: bool,
) -> CleanupPreview {
    cleaner::build_cleanup_preview(items, permanent_delete)
}

#[tauri::command]
async fn execute_cleanup(paths: Vec<String>, permanent_delete: bool) -> Result<CleanupReport, String> {
    tauri::async_runtime::spawn_blocking(move || cleaner::execute_cleanup(paths, permanent_delete))
        .await
        .map_err(|e| format!("Cleanup task failed: {e}"))
}

#[tauri::command]
async fn scan_duplicates(
    app: AppHandle,
    state: State<'_, ScanState>,
    path: String,
    min_size_bytes: Option<u64>,
) -> Result<DuplicateScanResult, String> {
    let min_bytes = min_size_bytes.unwrap_or(1024 * 1024); // default >= 1 MB
    state.cancel_flag.store(false, Ordering::Relaxed);
    let cancel = Arc::clone(&state.cancel_flag);
    tauri::async_runtime::spawn_blocking(move || {
        duplicates::find_duplicates(Some(app), cancel, &path, min_bytes)
    })
    .await
    .map_err(|e| format!("Duplicate scan failed: {e}"))?
}

#[tauri::command]
async fn delete_duplicate_copies(paths: Vec<String>) -> Result<CleanupReport, String> {
    tauri::async_runtime::spawn_blocking(move || duplicates::delete_duplicate_copies(paths))
        .await
        .map_err(|e| format!("Duplicate cleanup failed: {e}"))
}

#[tauri::command]
fn get_audit_log() -> Vec<AuditLogEntry> {
    safety::read_audit_log(50)
}

#[tauri::command]
fn open_in_explorer(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        let p = std::path::Path::new(&path);
        if p.is_file() {
            Command::new("explorer")
                .args(["/select,", &path])
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        } else {
            Command::new("explorer")
                .arg(&path)
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ScanState {
            cancel_flag: Arc::new(AtomicBool::new(false)),
        })
        .invoke_handler(tauri::generate_handler![
            list_drives,
            cancel_scan,
            scan_directory,
            scan_junk_categories,
            build_cleanup_preview,
            execute_cleanup,
            scan_duplicates,
            delete_duplicate_copies,
            get_audit_log,
            open_in_explorer
        ])
        .run(tauri::generate_context!())
        .expect("error while running Drive Medic");
}
