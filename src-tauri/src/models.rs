use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum RiskTier {
    Safe,
    Review,
    Protected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveInfo {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub used_percent: f64,
    pub is_removable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileNode {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub is_dir: bool,
    pub category: String,
    pub children: Vec<FileNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategoryStat {
    pub category: String,
    pub size_bytes: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    pub root_path: String,
    pub total_bytes: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub skipped_reparse_or_denied: u64,
    pub duration_ms: u128,
    pub root_node: FileNode,
    pub categories: Vec<CategoryStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JunkItem {
    pub id: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_epoch_secs: u64,
    pub is_dir: bool,
    pub risk: RiskTier,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JunkCategory {
    pub id: String,
    pub group: String,
    pub name: String,
    pub description: String,
    pub risk: RiskTier,
    pub default_selected: bool,
    pub requires_admin_hint: bool,
    pub total_bytes: u64,
    pub item_count: u64,
    pub skipped_recent_count: u64,
    pub items: Vec<JunkItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JunkScanSummary {
    pub categories: Vec<JunkCategory>,
    pub total_reclaimable_bytes: u64,
    pub total_items: u64,
    pub min_age_hours: u64,
    pub scan_duration_ms: u128,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviewItem {
    pub path: String,
    pub category_name: String,
    pub size_bytes: u64,
    pub risk: RiskTier,
    pub blocked: bool,
    pub status_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupPreview {
    pub items: Vec<PreviewItem>,
    pub total_bytes: u64,
    pub eligible_count: usize,
    pub blocked_count: usize,
    pub permanent_delete: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupItemResult {
    pub path: String,
    pub bytes_freed: u64,
    pub status: String, // "deleted", "skipped_locked", "blocked_protected", "blocked_reparse", "error"
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CleanupReport {
    pub timestamp: String,
    pub permanent_delete: bool,
    pub total_bytes_freed: u64,
    pub deleted_count: usize,
    pub skipped_count: usize,
    pub blocked_count: usize,
    pub results: Vec<CleanupItemResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLogEntry {
    pub timestamp: String,
    pub permanent_delete: bool,
    pub total_bytes_freed: u64,
    pub deleted_count: usize,
    pub skipped_count: usize,
    pub blocked_count: usize,
    pub sample_paths: Vec<String>,
}
