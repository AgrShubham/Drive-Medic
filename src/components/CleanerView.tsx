import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Eye, RefreshCw, ShieldCheck } from "lucide-react";
import type { JunkCategory, JunkScanSummary } from "../types";
import { formatBytes, formatDuration } from "../lib/format";

interface CleanerViewProps {
  summary: JunkScanSummary | null;
  scanning: boolean;
  minAgeHours: number;
  onChangeMinAge: (hours: number) => void;
  onScan: () => void;
  selectedCategories: Set<string>;
  onToggleCategory: (id: string) => void;
  onSelectAll: () => void;
  onSelectSafeOnly: () => void;
  onClearSelection: () => void;
  permanentDelete: boolean;
  onTogglePermanent: (value: boolean) => void;
  onPreview: (items: Array<[string, string]>) => void;
}

export function CleanerView({
  summary,
  scanning,
  minAgeHours,
  onChangeMinAge,
  onScan,
  selectedCategories,
  onToggleCategory,
  onSelectAll,
  onSelectSafeOnly,
  onClearSelection,
  permanentDelete,
  onTogglePermanent,
  onPreview,
}: CleanerViewProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const groups = useMemo(() => {
    if (!summary) return [];
    const map = new Map<string, JunkCategory[]>();
    for (const cat of summary.categories) {
      const arr = map.get(cat.group) ?? [];
      arr.push(cat);
      map.set(cat.group, arr);
    }
    return Array.from(map.entries());
  }, [summary]);

  const selectedPayload = useMemo(() => {
    if (!summary) return { items: [] as Array<[string, string]>, bytes: 0 };
    const items: Array<[string, string]> = [];
    let bytes = 0;
    for (const cat of summary.categories) {
      if (!selectedCategories.has(cat.id)) continue;
      for (const item of cat.items) {
        items.push([item.path, cat.name]);
        bytes += item.size_bytes;
      }
    }
    return { items, bytes };
  }, [summary, selectedCategories]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <>
        <div className="page-header">
          <div>
            <h1>Cache &amp; junk cleanup</h1>
            <p>Items go to Recycle Bin by default. System and browser profile files are excluded.</p>
          </div>
          <button className="btn btn-primary" onClick={onScan} disabled={scanning}>
            <RefreshCw size={14} className={scanning ? "spin" : ""} />
            {scanning ? "Scanning..." : "Scan for junk"}
          </button>
        </div>

      <div className="card cleaner-controls">
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <label className="toggle-label">
            <span>Skip temp files newer than</span>
            <select
              className="select-input"
              value={minAgeHours}
              onChange={(e) => onChangeMinAge(Number(e.target.value))}
            >
              <option value={24}>24 hours (Recommended)</option>
              <option value={48}>48 hours</option>
              <option value={168}>7 days</option>
              <option value={0}>Include recent files</option>
            </select>
          </label>

          <label className="toggle-label">
            <input
              type="checkbox"
              checked={permanentDelete}
              onChange={(e) => onTogglePermanent(e.target.checked)}
            />
            <span style={{ color: permanentDelete ? "var(--danger)" : "var(--text-muted)" }}>
              Permanent delete (skip Recycle Bin)
            </span>
          </label>
        </div>
        <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
          1. Scan · 2. Preview · 3. Clean
        </span>
      </div>

      {!summary && !scanning && (
        <div className="card empty-state">
          <ShieldCheck size={38} color="#10b981" />
          <div style={{ fontWeight: 600, color: "var(--text)" }}>Ready to scan safely</div>
          <div>
            Browser cookies, saved passwords, bookmarks, personal folders, and Windows system files
            are strictly protected.
          </div>
          <button className="btn btn-primary" onClick={onScan}>
            Start Cache &amp; Junk Scan
          </button>
        </div>
      )}

      {summary && (
        <>
          <div className="banner banner-info">
            <span>
              {selectedPayload.bytes > 0 ? (
                <>
                  We found <strong>{formatBytes(selectedPayload.bytes)}</strong> of safe files ready
                  to review. Click <strong>Preview cleanup…</strong> to check the exact list before
                  anything is moved to your Recycle Bin.
                </>
              ) : (
                <>
                  Your system looks tidy—no recommended files are currently selected. You can
                  optionally review items below.
                </>
              )}
            </span>
          </div>

          <div className="kpi-strip">
            <div className="kpi-card">
              <div className="kpi-label">Reclaimable Found</div>
              <div className="kpi-value" style={{ color: "var(--accent)" }}>
                {formatBytes(summary.total_reclaimable_bytes)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Selected to Preview</div>
              <div className="kpi-value" style={{ color: "var(--safe)" }}>
                {formatBytes(selectedPayload.bytes)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Files</div>
              <div className="kpi-value">{summary.total_items.toLocaleString()}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Scan Time</div>
              <div className="kpi-value">{formatDuration(summary.scan_duration_ms)}</div>
            </div>
          </div>

          <div className="toolbar-row">
            <div className="filter-chips" aria-label="Selection shortcuts">
              <button type="button" className="btn btn-sm" onClick={onSelectAll}>
                Select all
              </button>
              <button type="button" className="btn btn-sm" onClick={onSelectSafeOnly}>
                Safe only
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={selectedCategories.size === 0}
                onClick={onClearSelection}
              >
                Clear
              </button>
            </div>
            <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
              {selectedCategories.size} categor{selectedCategories.size === 1 ? "y" : "ies"} selected
            </span>
          </div>

          {groups.map(([groupName, cats]) => (
            <div key={groupName}>
              <div className="group-title">{groupName}</div>
              {cats.map((cat) => {
                const isSelected = selectedCategories.has(cat.id);
                const isOpen = expanded.has(cat.id);
                const riskClass =
                  cat.risk === "safe"
                    ? "badge-safe"
                    : cat.risk === "review"
                    ? "badge-review"
                    : "badge-protected";
                return (
                  <div key={cat.id} className="cat-row">
                    <div className="cat-head">
                      <div className="cat-left">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={cat.items.length === 0}
                          onChange={() => onToggleCategory(cat.id)}
                          style={{ marginTop: 4 }}
                        />
                        <div>
                          <div className="cat-title">
                            <span>{cat.name}</span>
                            <span className={`badge ${riskClass}`}>{cat.risk}</span>
                            {cat.requires_admin_hint && (
                              <span className="badge badge-neutral">May need Admin</span>
                            )}
                          </div>
                          <div className="cat-desc">
                            {cat.description}
                            {cat.skipped_recent_count > 0 && (
                              <> · {cat.skipped_recent_count} recent file(s) skipped safely</>
                            )}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
                        <div style={{ textAlign: "right" }}>
                          <div className="mono" style={{ fontWeight: 700 }}>
                            {formatBytes(cat.total_bytes)}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-dim)" }}>
                            {cat.item_count} item(s)
                          </div>
                        </div>
                        <button
                          className="btn btn-sm"
                          disabled={cat.items.length === 0}
                          onClick={() => toggleExpand(cat.id)}
                        >
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          Files
                        </button>
                      </div>
                    </div>

                    {isOpen && cat.items.length > 0 && (
                      <div className="cat-items">
                        {cat.items.slice(0, 80).map((item) => (
                          <div key={item.id} className="cat-item-line">
                            <span className="cat-item-path mono" title={item.path}>
                              {item.path}
                            </span>
                            <span className="mono" style={{ flexShrink: 0 }}>
                              {formatBytes(item.size_bytes)}
                            </span>
                          </div>
                        ))}
                        {cat.items.length > 80 && (
                          <div style={{ fontSize: 11, color: "var(--text-dim)", paddingTop: 6 }}>
                            + {cat.items.length - 80} more item(s) shown in the Preview modal
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}

          <div className="sticky-action-bar">
            <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
              Selected: <strong className="mono" style={{ color: "var(--text)" }}>{formatBytes(selectedPayload.bytes)}</strong>{" "}
              ({selectedPayload.items.length.toLocaleString()} files)
            </div>
            <button
              className="btn btn-primary"
              disabled={selectedPayload.items.length === 0 || scanning}
              onClick={() => onPreview(selectedPayload.items)}
            >
              <Eye size={14} />
              Preview cleanup…
            </button>
          </div>
        </>
      )}
    </>
  );
}
