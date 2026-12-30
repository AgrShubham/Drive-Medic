import { History, RefreshCw } from "lucide-react";
import type { AuditLogEntry } from "../types";
import { formatBytes, formatIso } from "../lib/format";

interface AuditLogViewProps {
  entries: AuditLogEntry[];
  onRefresh: () => void;
}

export function AuditLogView({ entries, onRefresh }: AuditLogViewProps) {
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Cleanup Audit Log</h1>
          <p>Every cleanup run is recorded locally inside %LOCALAPPDATA%\DriveMedic\audit-log.jsonl.</p>
        </div>
        <button className="btn" onClick={onRefresh}>
          <RefreshCw size={15} />
          Refresh Log
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="card empty-state">
          <History size={36} />
          <div>No cleanup runs recorded yet.</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {entries.map((entry, idx) => (
            <div key={`${entry.timestamp}-${idx}`} className="card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{formatIso(entry.timestamp)}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    Deleted: {entry.deleted_count} · Skipped/Locked: {entry.skipped_count} ·
                    Blocked by Safety: {entry.blocked_count}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    className={`badge ${entry.permanent_delete ? "badge-protected" : "badge-safe"}`}
                  >
                    {entry.permanent_delete ? "Permanent" : "Recycle Bin"}
                  </span>
                  <span className="mono" style={{ fontWeight: 700, fontSize: 15, color: "var(--safe)" }}>
                    +{formatBytes(entry.total_bytes_freed)}
                  </span>
                </div>
              </div>
              {entry.sample_paths.length > 0 && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                  <div style={{ fontSize: 11, color: "var(--text-dim)", marginBottom: 4 }}>
                    Sample cleaned paths:
                  </div>
                  {entry.sample_paths.slice(0, 5).map((p) => (
                    <div key={p} className="mono" style={{ color: "var(--text-muted)", fontSize: 11 }}>
                      {p}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
