export type RiskTier = "safe" | "review" | "protected";

export interface DriveInfo {
  name: string;
  mount_point: string;
  file_system: string;
  total_bytes: number;
  available_bytes: number;
  used_bytes: number;
  used_percent: number;
  is_removable: boolean;
}

export interface FileNode {
  name: string;
  path: string;
  size_bytes: number;
  file_count: number;
  is_dir: boolean;
  category: string;
  children: FileNode[];
}

export interface CategoryStat {
  category: string;
  size_bytes: number;
  file_count: number;
}

export interface ScanResult {
  root_path: string;
  total_bytes: number;
  total_files: number;
  total_dirs: number;
  skipped_reparse_or_denied: number;
  duration_ms: number;
  root_node: FileNode;
  categories: CategoryStat[];
}

export interface JunkItem {
  id: string;
  path: string;
  size_bytes: number;
  modified_epoch_secs: number;
  is_dir: boolean;
  risk: RiskTier;
  reason: string;
}

export interface JunkCategory {
  id: string;
  group: string;
  name: string;
  description: string;
  risk: RiskTier;
  default_selected: boolean;
  requires_admin_hint: boolean;
  total_bytes: number;
  item_count: number;
  skipped_recent_count: number;
  items: JunkItem[];
}

export interface JunkScanSummary {
  categories: JunkCategory[];
  total_reclaimable_bytes: number;
  total_items: number;
  min_age_hours: number;
  scan_duration_ms: number;
}

export interface PreviewItem {
  path: string;
  category_name: string;
  size_bytes: number;
  risk: RiskTier;
  blocked: boolean;
  status_note: string;
}

export interface CleanupPreview {
  items: PreviewItem[];
  total_bytes: number;
  eligible_count: number;
  blocked_count: number;
  permanent_delete: boolean;
}

export interface CleanupItemResult {
  path: string;
  bytes_freed: number;
  status: string;
  message?: string | null;
}

export interface CleanupReport {
  timestamp: string;
  permanent_delete: boolean;
  total_bytes_freed: number;
  deleted_count: number;
  skipped_count: number;
  blocked_count: number;
  results: CleanupItemResult[];
}

export interface AuditLogEntry {
  timestamp: string;
  permanent_delete: boolean;
  total_bytes_freed: number;
  deleted_count: number;
  skipped_count: number;
  blocked_count: number;
  sample_paths: string[];
}

export interface DuplicateFileEntry {
  path: string;
  modified_epoch_secs: number;
}

export interface DuplicateGroup {
  hash: string;
  file_size: number;
  wasted_bytes: number;
  files: DuplicateFileEntry[];
}

export interface DuplicateScanResult {
  root_path: string;
  groups: DuplicateGroup[];
  total_groups: number;
  total_duplicate_files: number;
  total_wasted_bytes: number;
  files_inspected: number;
  duration_ms: number;
  cancelled: boolean;
}
