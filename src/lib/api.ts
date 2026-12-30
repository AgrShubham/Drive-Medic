import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AuditLogEntry,
  CleanupPreview,
  CleanupReport,
  DriveInfo,
  DuplicateScanResult,
  JunkScanSummary,
  ScanResult,
} from "../types";

export interface ScanProgress {
  files_scanned: number;
  bytes_scanned: number;
  current_path: string;
  elapsed_ms: number;
}

export interface DuplicateProgress {
  stage: string;
  processed: number;
  total: number;
  current_path: string;
  elapsed_ms: number;
}

export const api = {
  listDrives: () => invoke<DriveInfo[]>("list_drives"),

  scanDirectory: (path: string, maxDepth = 2) =>
    invoke<ScanResult>("scan_directory", { path, maxDepth }),

  cancelScan: () => invoke<void>("cancel_scan"),

  onScanProgress: (cb: (progress: ScanProgress) => void): Promise<UnlistenFn> =>
    listen<ScanProgress>("scan-progress", (event) => cb(event.payload)),

  scanJunkCategories: (minAgeHours = 24) =>
    invoke<JunkScanSummary>("scan_junk_categories", { minAgeHours }),

  buildCleanupPreview: (items: Array<[string, string]>, permanentDelete: boolean) =>
    invoke<CleanupPreview>("build_cleanup_preview", { items, permanentDelete }),

  executeCleanup: (paths: string[], permanentDelete: boolean) =>
    invoke<CleanupReport>("execute_cleanup", { paths, permanentDelete }),

  scanDuplicates: (path: string, minSizeBytes = 1024 * 1024) =>
    invoke<DuplicateScanResult>("scan_duplicates", { path, minSizeBytes }),

  onDuplicateProgress: (cb: (progress: DuplicateProgress) => void): Promise<UnlistenFn> =>
    listen<DuplicateProgress>("duplicate-progress", (event) => cb(event.payload)),

  deleteDuplicateCopies: (paths: string[]) =>
    invoke<CleanupReport>("delete_duplicate_copies", { paths }),

  getAuditLog: () => invoke<AuditLogEntry[]>("get_audit_log"),

  openInExplorer: (path: string) => invoke<void>("open_in_explorer", { path }),
};
