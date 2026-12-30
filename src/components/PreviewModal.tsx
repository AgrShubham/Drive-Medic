import { AlertTriangle, ShieldCheck, Trash2, X } from "lucide-react";
import type { MouseEvent } from "react";
import type { CleanupPreview } from "../types";
import { formatBytes } from "../lib/format";

interface PreviewModalProps {
  preview: CleanupPreview;
  executing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onContextMenu?: (e: MouseEvent, path: string, name: string) => void;
}

export function PreviewModal({
  preview,
  executing,
  onCancel,
  onConfirm,
  onContextMenu,
}: PreviewModalProps) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cleanup dry-run preview">
      <div className="modal">
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Dry-Run Cleanup Preview</h2>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              Verify every file below before Drive Medic removes anything.
            </div>
          </div>
          <button className="btn btn-sm" onClick={onCancel} disabled={executing}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <div className={`banner ${preview.permanent_delete ? "banner-error" : "banner-info"}`}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {preview.permanent_delete ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}
              <span>
                {preview.permanent_delete
                  ? "Permanent deletion is enabled. Removed files will bypass the Recycle Bin."
                  : "Safe mode enabled: eligible files will be moved to the Windows Recycle Bin."}
              </span>
            </div>
          </div>

          <div className="kpi-strip">
            <div className="kpi-card">
              <div className="kpi-label">Eligible to Clean</div>
              <div className="kpi-value">{preview.eligible_count}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Size</div>
              <div className="kpi-value" style={{ color: "var(--accent)" }}>
                {formatBytes(preview.total_bytes)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Blocked by Safety</div>
              <div
                className="kpi-value"
                style={{ color: preview.blocked_count > 0 ? "var(--danger)" : "var(--safe)" }}
              >
                {preview.blocked_count}
              </div>
            </div>
          </div>

          <div className="card table-wrap" style={{ padding: 0, maxHeight: 330, overflowY: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Path</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Size</th>
                </tr>
              </thead>
              <tbody>
                {preview.items.map((item) => {
                  const baseName = item.path.split(/[\\/]/).pop() || item.path;
                  return (
                  <tr
                    key={`${item.category_name}-${item.path}`}
                    onContextMenu={(e) => {
                      if (!onContextMenu) return;
                      e.preventDefault();
                      onContextMenu(e, item.path, baseName);
                    }}
                  >
                    <td
                      className="mono"
                      style={{ maxWidth: 370, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                      title={item.path}
                    >
                      {item.path}
                    </td>
                    <td>{item.category_name}</td>
                    <td>
                      <span className={`badge ${item.blocked ? "badge-protected" : "badge-safe"}`}>
                        {item.blocked ? "Blocked" : item.risk}
                      </span>
                    </td>
                    <td className="mono" style={{ textAlign: "right" }}>
                      {formatBytes(item.size_bytes)}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="modal-footer">
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Locked or in-use files will be skipped gracefully and logged.
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn" onClick={onCancel} disabled={executing}>
              Cancel
            </button>
            <button
              className={`btn ${preview.permanent_delete ? "btn-danger" : "btn-primary"}`}
              onClick={onConfirm}
              disabled={executing || preview.eligible_count === 0}
            >
              <Trash2 size={15} />
              {executing
                ? "Cleaning..."
                : preview.permanent_delete
                ? `Permanently Delete (${formatBytes(preview.total_bytes)})`
                : `Move to Recycle Bin (${formatBytes(preview.total_bytes)})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
