import { HardDrive, RefreshCw, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { DriveInfo } from "../types";
import { formatBytes } from "../lib/format";

interface DriveCardsProps {
  drives: DriveInfo[];
  loading: boolean;
  onRefresh: () => void;
  onScanDrive: (mountPoint: string) => void;
  onQuickClean: () => void;
}

export function DriveCards({
  drives,
  loading,
  onRefresh,
  onScanDrive,
  onQuickClean,
}: DriveCardsProps) {
  const totalBytes = drives.reduce((s, d) => s + d.total_bytes, 0);
  const usedBytes = drives.reduce((s, d) => s + d.used_bytes, 0);
  const freeBytes = drives.reduce((s, d) => s + d.available_bytes, 0);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Drives</h1>
          <p>Select a drive to inspect folder usage or check available space.</p>
        </div>
        <button className="btn" onClick={onRefresh} disabled={loading} title="Refresh (F5)">
          <RefreshCw size={14} className={loading ? "spin" : ""} />
          Refresh
        </button>
      </div>

      <div className="card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, maxWidth: 620 }}>
          <ShieldCheck size={22} color="var(--safe)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Need to free up space?</div>
            <div style={{ color: "var(--text-muted)", fontSize: 12.5, marginTop: 2 }}>
              Start a safe check for leftover temporary files and app caches. Your photos,
              documents, saved passwords, and Windows files are never touched, and you always
              preview every file before it moves to the Recycle Bin.
            </div>
          </div>
        </div>
        <button className="btn btn-primary" onClick={onQuickClean}>
          <Sparkles size={14} />
          Find safe files to clean
        </button>
      </div>

      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">Drives</div>
          <div className="kpi-value">{drives.length}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total capacity</div>
          <div className="kpi-value">{formatBytes(totalBytes)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Used</div>
          <div className="kpi-value">{formatBytes(usedBytes)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Free</div>
          <div className="kpi-value" style={{ color: "var(--safe)" }}>
            {formatBytes(freeBytes)}
          </div>
        </div>
      </div>

      {drives.length === 0 ? (
        <div className="card empty-state">
          <HardDrive size={30} />
          <div>{loading ? "Detecting drives..." : "No mounted drives found."}</div>
        </div>
      ) : (
        <div className="grid-drives">
          {drives.map((drive) => {
            const pct = Math.min(100, Math.max(0, drive.used_percent));
            const barColor =
              pct >= 88
                ? "var(--danger-solid)"
                : pct >= 72
                ? "var(--warn-text)"
                : "var(--accent-solid)";
            return (
              <div key={drive.mount_point} className="card drive-card">
                <div className="drive-head">
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <HardDrive size={20} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div className="drive-name">
                        {drive.name} ({drive.mount_point.trim()})
                      </div>
                      <div className="drive-sub">
                        {drive.file_system || "Unknown"}
                        {drive.is_removable ? " · Removable" : ""}
                      </div>
                    </div>
                  </div>
                  <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)", flexShrink: 0 }}>
                    {pct.toFixed(0)}%
                  </span>
                </div>

                <div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${pct}%`, background: barColor }}
                    />
                  </div>
                  <div className="stat-row" style={{ marginTop: 6 }}>
                    <span>{formatBytes(drive.available_bytes)} free of {formatBytes(drive.total_bytes)}</span>
                    <span>{formatBytes(drive.used_bytes)} used</span>
                  </div>
                </div>

                <button
                  className="btn btn-primary"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={() => onScanDrive(drive.mount_point)}
                >
                  <Search size={14} />
                  Inspect drive
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
