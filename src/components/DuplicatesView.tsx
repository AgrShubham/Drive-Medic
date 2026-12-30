import { useMemo, useState, type MouseEvent } from "react";
import { Copy, ExternalLink, Eye, RefreshCw, Search } from "lucide-react";
import type { DriveInfo, DuplicateScanResult } from "../types";
import type { DuplicateProgress } from "../lib/api";
import { formatBytes, formatDuration, formatEpoch } from "../lib/format";

interface DuplicatesViewProps {
  drives: DriveInfo[];
  result: DuplicateScanResult | null;
  scanning: boolean;
  progress: DuplicateProgress | null;
  onScan: (path: string, minSizeBytes: number) => void;
  onCancel: () => void;
  onOpenExplorer: (path: string) => void;
  onDeleteCopies: (paths: string[]) => void;
  onContextMenu?: (e: MouseEvent, path: string, name: string) => void;
}

export function DuplicatesView({
  drives,
  result,
  scanning,
  progress,
  onScan,
  onCancel,
  onOpenExplorer,
  onDeleteCopies,
  onContextMenu,
}: DuplicatesViewProps) {
  const [targetPath, setTargetPath] = useState(drives[0]?.mount_point ?? "C:\\");
  const [minSizeMb, setMinSizeMb] = useState(1);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());

  const selectedStats = useMemo(() => {
    if (!result) return { count: 0, bytes: 0 };
    let count = 0;
    let bytes = 0;
    for (const g of result.groups) {
      for (const f of g.files) {
        if (selectedPaths.has(f.path)) {
          count += 1;
          bytes += g.file_size;
        }
      }
    }
    return { count, bytes };
  }, [result, selectedPaths]);

  const togglePath = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  // Safety guarantee: NEVER selects index 0 (oldest Original copy) in any group
  const selectAllExtraCopies = () => {
    if (!result) return;
    const next = new Set<string>();
    for (const g of result.groups) {
      for (let i = 1; i < g.files.length; i++) {
        next.add(g.files[i].path);
      }
    }
    setSelectedPaths(next);
  };

  const clearSelection = () => setSelectedPaths(new Set());

  const runScan = (path: string, minBytes: number) => {
    setSelectedPaths(new Set());
    onScan(path, minBytes);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Duplicate Finder</h1>
          <p>
            Exact content matching (size → partial fingerprint → full BLAKE3 hash). Original copies
            stay protected, and removed copies go to the Recycle Bin.
          </p>
        </div>
        <button
          className="btn btn-primary"
          disabled={scanning || !targetPath.trim()}
          onClick={() => runScan(targetPath.trim(), minSizeMb * 1024 * 1024)}
        >
          <RefreshCw size={14} className={scanning ? "spin" : ""} />
          {scanning ? "Hashing files..." : "Find duplicates"}
        </button>
      </div>

      <div className="card cleaner-controls">
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", flex: 1 }}>
          <label className="toggle-label">
            <span>Drive / folder</span>
            <select
              className="select-input"
              value={targetPath}
              onChange={(e) => setTargetPath(e.target.value)}
            >
              {drives.map((d) => (
                <option key={d.mount_point} value={d.mount_point}>
                  {d.name} ({d.mount_point})
                </option>
              ))}
            </select>
          </label>

          <input
            type="text"
            className="search-input mono"
            style={{ minWidth: 260 }}
            value={targetPath}
            onChange={(e) => setTargetPath(e.target.value)}
            placeholder="Or enter a folder path..."
          />

          <label className="toggle-label">
            <span>Min size</span>
            <select
              className="select-input"
              value={minSizeMb}
              onChange={(e) => setMinSizeMb(Number(e.target.value))}
            >
              <option value={1}>1 MB</option>
              <option value={5}>5 MB</option>
              <option value={10}>10 MB</option>
              <option value={50}>50 MB</option>
            </select>
          </label>
        </div>
      </div>

      {!result && !scanning && (
        <div className="card empty-state">
          <Copy size={34} color="var(--text-dim)" />
          <div style={{ fontWeight: 600, color: "var(--text)" }}>No duplicate scan yet</div>
          <div>
            Choose a drive or folder above to find byte-for-byte identical files safely. System and{" "}
            <code>.git</code> folders are automatically skipped.
          </div>
          <button
            className="btn btn-primary"
            onClick={() => runScan(targetPath.trim(), minSizeMb * 1024 * 1024)}
          >
            <Search size={14} />
            Start duplicate scan
          </button>
        </div>
      )}

      {scanning && (() => {
        const pct =
          progress && progress.total > 0
            ? Math.min(99, Math.max(4, (progress.processed / progress.total) * 100))
            : null;
        return (
          <div className="card empty-state">
            <RefreshCw size={26} className="spin" color="var(--accent)" />
            <div style={{ fontWeight: 600, color: "var(--text)" }}>
              {progress?.stage || "Comparing file sizes and BLAKE3 hashes…"}
            </div>
            <div className="scan-progress-box">
              <div className="scan-progress-track">
                {pct !== null ? (
                  <div className="scan-progress-bar" style={{ width: `${pct}%` }} />
                ) : (
                  <div className="scan-progress-indeterminate" />
                )}
              </div>
              {progress && (
                <div className="stat-row mono">
                  <span>
                    {progress.total > 0
                      ? `${progress.processed.toLocaleString()} / ${progress.total.toLocaleString()} size groups`
                      : `${progress.processed.toLocaleString()} files indexed`}
                  </span>
                  <span>
                    {pct !== null ? `${pct.toFixed(0)}% · ` : ""}
                    {formatDuration(progress.elapsed_ms)}
                  </span>
                </div>
              )}
            </div>
            {progress && (
              <div
                className="mono"
                style={{
                  maxWidth: 520,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  fontSize: 11,
                  color: "var(--text-dim)",
                }}
              >
                {progress.current_path}
              </div>
            )}
            <button type="button" className="btn btn-sm" onClick={onCancel}>
              Stop &amp; Show Found Duplicates
            </button>
          </div>
        );
      })()}

      {!scanning && result && (
        <>
          <div className="kpi-strip">
            <div className="kpi-card">
              <div className="kpi-label">Wasted space</div>
              <div className="kpi-value" style={{ color: "var(--warn-text)" }}>
                {formatBytes(result.total_wasted_bytes)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Duplicate groups</div>
              <div className="kpi-value">{result.total_groups.toLocaleString()}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Extra copies</div>
              <div className="kpi-value">{result.total_duplicate_files.toLocaleString()}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Scan time</div>
              <div className="kpi-value">{formatDuration(result.duration_ms)}</div>
            </div>
          </div>

          {result.groups.length > 0 && (
            <div className="toolbar-row">
              <div className="filter-chips">
                <button type="button" className="btn btn-sm" onClick={selectAllExtraCopies}>
                  Select all extra copies (keeps Originals)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={selectedPaths.size === 0}
                  onClick={clearSelection}
                >
                  Clear
                </button>
              </div>
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                {selectedStats.count} copy/copies selected ({formatBytes(selectedStats.bytes)})
              </span>
            </div>
          )}

          {result.groups.length === 0 ? (
            <div className="card empty-state">
              <div>No duplicate files found above {minSizeMb} MB in {result.root_path}.</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {result.groups.map((group) => (
                <div key={group.hash} className="card" style={{ padding: 0, overflow: "hidden" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "9px 14px",
                      background: "var(--bg-subtle)",
                      borderBottom: "1px solid var(--border)",
                      fontSize: 12,
                    }}
                  >
                    <span className="mono" style={{ color: "var(--text-muted)" }}>
                      {group.files.length} identical copies · {formatBytes(group.file_size)} each
                    </span>
                    <span className="mono" style={{ color: "var(--warn-text)", fontWeight: 600 }}>
                      {formatBytes(group.wasted_bytes)} extra
                    </span>
                  </div>
                  <div style={{ padding: "6px 14px" }}>
                    {group.files.map((file, i) => {
                      const isOriginal = i === 0;
                      const baseName = file.path.split(/[\\/]/).pop() || file.path;
                      const checked = selectedPaths.has(file.path);
                      return (
                        <div
                          key={file.path}
                          onContextMenu={(e) => {
                            if (!onContextMenu) return;
                            e.preventDefault();
                            onContextMenu(e, file.path, baseName);
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                            padding: "6px 0",
                            borderBottom:
                              i === group.files.length - 1 ? "none" : "1px solid var(--border)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                            <input
                              type="checkbox"
                              disabled={isOriginal}
                              checked={checked}
                              title={
                                isOriginal
                                  ? "Original copy is kept safe"
                                  : "Select this duplicate copy to move to Recycle Bin"
                              }
                              onChange={() => togglePath(file.path)}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                className="mono"
                                style={{
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  fontSize: 12,
                                }}
                                title={file.path}
                              >
                                {file.path}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--text-dim)", marginTop: 2 }}>
                                {isOriginal ? "Oldest copy · " : "Duplicate · "}
                                Modified {formatEpoch(file.modified_epoch_secs)}
                              </div>
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                            <span className={`badge ${isOriginal ? "badge-safe" : "badge-review"}`}>
                              {isOriginal ? "Original" : "Copy"}
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onOpenExplorer(file.path)}
                            >
                              <ExternalLink size={12} />
                              Explorer
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {result.groups.length > 0 && (
            <div className="sticky-action-bar">
              <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                Selected:{" "}
                <strong className="mono" style={{ color: "var(--text)" }}>
                  {formatBytes(selectedStats.bytes)}
                </strong>{" "}
                ({selectedStats.count} extra copies · Recycle Bin only)
              </div>
              <button
                className="btn btn-primary"
                disabled={selectedStats.count === 0}
                onClick={() => onDeleteCopies(Array.from(selectedPaths))}
              >
                <Eye size={14} />
                Move copies to Recycle Bin…
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
