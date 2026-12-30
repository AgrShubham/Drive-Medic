import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import {
  ArrowLeft,
  Copy,
  HardDrive,
  History,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { api, type DuplicateProgress, type ScanProgress } from "./lib/api";
import { formatBytes, formatDuration } from "./lib/format";
import type {
  AuditLogEntry,
  CleanupPreview,
  CleanupReport,
  DriveInfo,
  DuplicateScanResult,
  FileNode,
  JunkScanSummary,
  ScanResult,
} from "./types";
import logoSvg from "./assets/logo.svg";
import { DriveCards } from "./components/DriveCards";
import { TreemapView } from "./components/TreemapView";
import { SunburstView } from "./components/SunburstView";
import { FileTreeTable } from "./components/FileTreeTable";
import { CleanerView } from "./components/CleanerView";
import { PreviewModal } from "./components/PreviewModal";
import { AuditLogView } from "./components/AuditLogView";
import { DuplicatesView } from "./components/DuplicatesView";
import { SettingsView, type AppSettings } from "./components/SettingsView";
import { ContextMenu, type ContextMenuState } from "./components/ContextMenu";

type Tab = "drives" | "visualizer" | "duplicates" | "cleaner" | "audit" | "settings";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  density: "comfortable",
  defaultMinAgeHours: 24,
  defaultPermanentDelete: false,
  defaultVizMode: "treemap",
  defaultScanDepth: 2,
};

function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem("drivemedic-settings") ?? localStorage.getItem("drivepulse-settings");
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const validThemes = new Set(["system", "dark", "light", "graphite", "paper"]);
    const theme = parsed.theme && validThemes.has(parsed.theme) ? parsed.theme : DEFAULT_SETTINGS.theme;
    return { ...DEFAULT_SETTINGS, ...parsed, theme };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSavedSettings());
  const [tab, setTab] = useState<Tab>("drives");
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [loadingDrives, setLoadingDrives] = useState(false);

  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [scanningDrive, setScanningDrive] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [scanTargetBytes, setScanTargetBytes] = useState<number | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<FileNode[]>([]);
  const [vizQuery, setVizQuery] = useState("");
  const [vizFilter, setVizFilter] = useState<string>("all");
  const [vizMode, setVizMode] = useState<"treemap" | "sunburst">(
    () => loadSavedSettings().defaultVizMode
  );
  const [vizExpanded, setVizExpanded] = useState(false);
  const [vizHeight, setVizHeight] = useState<number>(() => {
    try {
      const saved = Number(
        localStorage.getItem("drivemedic-viz-height") ?? localStorage.getItem("drivepulse-viz-height")
      );
      return Number.isFinite(saved) && saved >= 260 && saved <= 820 ? saved : 460;
    } catch {
      return 460;
    }
  });
  const [resizingViz, setResizingViz] = useState(false);

  const startVizResize = (e: MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = vizHeight;
    setResizingViz(true);
    const onMove = (moveEvent: globalThis.MouseEvent) => {
      const next = Math.min(820, Math.max(260, Math.round(startH + (moveEvent.clientY - startY))));
      setVizHeight(next);
    };
    const onUp = () => {
      setResizingViz(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      try {
        setVizHeight((current) => {
          localStorage.setItem("drivemedic-viz-height", String(current));
          return current;
        });
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const [junkSummary, setJunkSummary] = useState<JunkScanSummary | null>(null);
  const [scanningJunk, setScanningJunk] = useState(false);
  const [minAgeHours, setMinAgeHours] = useState(() => loadSavedSettings().defaultMinAgeHours);
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
  const [permanentDelete, setPermanentDelete] = useState(
    () => loadSavedSettings().defaultPermanentDelete
  );

  const [preview, setPreview] = useState<CleanupPreview | null>(null);
  const [executingCleanup, setExecutingCleanup] = useState(false);
  const [lastReport, setLastReport] = useState<CleanupReport | null>(null);

  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [duplicateResult, setDuplicateResult] = useState<DuplicateScanResult | null>(null);
  const [scanningDuplicates, setScanningDuplicates] = useState(false);
  const [duplicateProgress, setDuplicateProgress] = useState<DuplicateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const openNodeContextMenu = (e: MouseEvent, node: FileNode) => {
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      path: node.path,
      name: node.name,
      isDir: node.is_dir,
      onOpenFolder: node.is_dir ? () => void handleSelectFolder(node) : undefined,
    });
  };

  const loadDrives = useCallback(async () => {
    setLoadingDrives(true);
    setError(null);
    try {
      const list = await api.listDrives();
      setDrives(list);
    } catch (e) {
      setError(`Failed to list drives: ${String(e)}`);
    } finally {
      setLoadingDrives(false);
    }
  }, []);

  const loadAuditLog = useCallback(async () => {
    try {
      const entries = await api.getAuditLog();
      setAuditEntries(entries);
    } catch (e) {
      setError(`Failed to load audit log: ${String(e)}`);
    }
  }, []);

  useEffect(() => {
    const applyTheme = () => {
      const resolved =
        settings.theme === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : settings.theme;
      document.documentElement.setAttribute("data-theme", resolved);
    };
    applyTheme();
    document.documentElement.setAttribute("data-density", settings.density);
    try {
      localStorage.setItem("drivemedic-settings", JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    if (settings.theme === "system") {
      mq.addEventListener("change", applyTheme);
      return () => mq.removeEventListener("change", applyTheme);
    }
  }, [settings]);

  const handleUpdateSettings = (next: AppSettings) => {
    setSettings(next);
    setVizMode(next.defaultVizMode);
    setMinAgeHours(next.defaultMinAgeHours);
    setPermanentDelete(next.defaultPermanentDelete);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && vizExpanded) setVizExpanded(false);
      if (e.key === "F5") {
        e.preventDefault();
        if (tab === "drives") void loadDrives();
        else if (tab === "audit") void loadAuditLog();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (tab !== "visualizer") setTab("visualizer");
        setTimeout(() => searchRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [vizExpanded, tab, loadDrives, loadAuditLog]);

  useEffect(() => {
    void loadDrives();
    void loadAuditLog();
    let unlisten: (() => void) | undefined;
    let unlistenDup: (() => void) | undefined;
    void api.onScanProgress((p) => setScanProgress(p)).then((fn) => {
      unlisten = fn;
    });
    void api.onDuplicateProgress((p) => setDuplicateProgress(p)).then((fn) => {
      unlistenDup = fn;
    });
    return () => {
      if (unlisten) unlisten();
      if (unlistenDup) unlistenDup();
    };
  }, [loadDrives, loadAuditLog]);

  const handleScanDrive = async (mountPoint: string) => {
    setTab("visualizer");
    setScanningDrive(true);
    setScanProgress(null);
    const matchedDrive = drives.find(
      (d) => d.mount_point.toLowerCase() === mountPoint.toLowerCase()
    );
    setScanTargetBytes(matchedDrive ? matchedDrive.used_bytes : null);
    setError(null);
    try {
      const result = await api.scanDirectory(mountPoint, settings.defaultScanDepth);
      setScanResult(result);
      setBreadcrumbs([result.root_node]);
    } catch (e) {
      setError(`Drive scan failed: ${String(e)}`);
    } finally {
      setScanningDrive(false);
    }
  };

  const handleCancelScan = async () => {
    await api.cancelScan();
  };

  const handleSelectFolder = async (folder: FileNode) => {
    if (folder.children.length > 0) {
      setBreadcrumbs((prev) => [...prev, folder]);
      return;
    }
    setScanningDrive(true);
    setScanProgress(null);
    setScanTargetBytes(folder.size_bytes > 0 ? folder.size_bytes : null);
    setError(null);
    try {
      const result = await api.scanDirectory(folder.path, settings.defaultScanDepth);
      setBreadcrumbs((prev) => [...prev, result.root_node]);
    } catch (e) {
      setError(`Folder scan failed: ${String(e)}`);
    } finally {
      setScanningDrive(false);
    }
  };

  const handleScanJunk = async () => {
    setScanningJunk(true);
    setError(null);
    setLastReport(null);
    try {
      const summary = await api.scanJunkCategories(minAgeHours);
      setJunkSummary(summary);
      const defaults = new Set(
        summary.categories
          .filter((c) => c.default_selected && c.items.length > 0)
          .map((c) => c.id)
      );
      setSelectedCategories(defaults);
    } catch (e) {
      setError(`Cache scan failed: ${String(e)}`);
    } finally {
      setScanningJunk(false);
    }
  };

  const handleScanDuplicates = async (path: string, minSizeBytes: number) => {
    setScanningDuplicates(true);
    setDuplicateProgress(null);
    setError(null);
    try {
      const res = await api.scanDuplicates(path, minSizeBytes);
      setDuplicateResult(res);
    } catch (e) {
      setError(`Duplicate scan failed: ${String(e)}`);
    } finally {
      setScanningDuplicates(false);
    }
  };

  const handleDeleteDuplicateCopies = async (paths: string[]) => {
    if (paths.length === 0) return;
    const confirmed = window.confirm(
      `Move ${paths.length} selected duplicate copy/copies to the Windows Recycle Bin?\n\nOriginal copies are kept safe.`
    );
    if (!confirmed) return;
    setError(null);
    try {
      const report = await api.deleteDuplicateCopies(paths);
      setLastReport(report);
      await loadDrives();
      await loadAuditLog();
      if (duplicateResult) {
        await handleScanDuplicates(duplicateResult.root_path, 1024 * 1024);
      }
    } catch (e) {
      setError(`Duplicate cleanup failed: ${String(e)}`);
    }
  };

  const handleToggleCategory = (id: string) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (!junkSummary) return;
    setSelectedCategories(
      new Set(junkSummary.categories.filter((c) => c.items.length > 0).map((c) => c.id))
    );
  };

  const handleSelectSafeOnly = () => {
    if (!junkSummary) return;
    setSelectedCategories(
      new Set(
        junkSummary.categories
          .filter((c) => c.risk === "safe" && c.items.length > 0)
          .map((c) => c.id)
      )
    );
  };

  const handleClearSelection = () => {
    setSelectedCategories(new Set());
  };

  const handlePreview = async (items: Array<[string, string]>) => {
    setError(null);
    try {
      const p = await api.buildCleanupPreview(items, permanentDelete);
      setPreview(p);
    } catch (e) {
      setError(`Preview failed: ${String(e)}`);
    }
  };

  const handleConfirmCleanup = async () => {
    if (!preview) return;
    const eligiblePaths = preview.items.filter((i) => !i.blocked).map((i) => i.path);
    setExecutingCleanup(true);
    setError(null);
    try {
      const report = await api.executeCleanup(eligiblePaths, preview.permanent_delete);
      setLastReport(report);
      setPreview(null);
      await loadDrives();
      await loadAuditLog();
      await handleScanJunk();
    } catch (e) {
      setError(`Cleanup failed: ${String(e)}`);
    } finally {
      setExecutingCleanup(false);
    }
  };

  const activeNode = breadcrumbs[breadcrumbs.length - 1] ?? scanResult?.root_node ?? null;
  const filteredNode: FileNode | null = activeNode
    ? {
        ...activeNode,
        children: activeNode.children.filter((c) => {
          const matchesQuery =
            vizQuery.trim() === "" ||
            c.name.toLowerCase().includes(vizQuery.trim().toLowerCase());
          const matchesFilter =
            vizFilter === "all" ||
            (vizFilter === "large" && c.size_bytes >= 100 * 1024 * 1024) ||
            (vizFilter !== "large" && c.category === vizFilter);
          return matchesQuery && matchesFilter;
        }),
      }
    : null;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img
            src={logoSvg}
            alt="Drive Medic logo"
            style={{ width: 30, height: 30, flexShrink: 0, display: "block" }}
          />
          <div>
            <div className="brand-title">Drive Medic</div>
            <div className="brand-sub">Drives Visualizer &amp; Cleaner</div>
          </div>
        </div>

        <nav className="nav-list" aria-label="Main navigation">
          <button
            className={`nav-btn ${tab === "drives" ? "active" : ""}`}
            onClick={() => setTab("drives")}
          >
            <HardDrive size={17} /> Drives
          </button>
          <button
            className={`nav-btn ${tab === "visualizer" ? "active" : ""}`}
            onClick={() => setTab("visualizer")}
          >
            <LayoutGrid size={17} /> Visualizer
          </button>
          <button
            className={`nav-btn ${tab === "cleaner" ? "active" : ""}`}
            onClick={() => setTab("cleaner")}
          >
            <Trash2 size={16} /> Cache &amp; Junk Cleaner
          </button>
          <button
            className={`nav-btn ${tab === "duplicates" ? "active" : ""}`}
            onClick={() => setTab("duplicates")}
          >
            <Copy size={16} /> Duplicate Finder
          </button>
          <button
            className={`nav-btn ${tab === "audit" ? "active" : ""}`}
            onClick={() => {
              setTab("audit");
              void loadAuditLog();
            }}
          >
            <History size={16} /> Audit Log
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            className={`nav-btn ${tab === "settings" ? "active" : ""}`}
            style={{ width: "100%" }}
            onClick={() => setTab("settings")}
          >
            <Settings size={16} /> Settings
          </button>
          <div className="safety-pill">
            <div className="safety-pill-title">
              <ShieldCheck size={14} /> Safety Guard Active
            </div>
            <div className="safety-pill-desc">
              Allowlist-only cleaning, protected paths blocked, Recycle Bin default.
            </div>
          </div>
        </div>
      </aside>

      <main className="main-content">
        {error && (
          <div className="banner banner-error">
            <span>{error}</span>
            <button className="btn btn-sm" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        )}

        {lastReport && (
          <div className="banner banner-success">
            <span>
              Cleaned <strong>{formatBytes(lastReport.total_bytes_freed)}</strong> (
              {lastReport.deleted_count} removed, {lastReport.skipped_count} locked/skipped,{" "}
              {lastReport.blocked_count} blocked by safety).
            </span>
            <button className="btn btn-sm" onClick={() => setLastReport(null)}>
              Dismiss
            </button>
          </div>
        )}

        {tab === "drives" && (
          <DriveCards
            drives={drives}
            loading={loadingDrives}
            onRefresh={() => void loadDrives()}
            onScanDrive={(m) => void handleScanDrive(m)}
            onQuickClean={() => {
              setTab("cleaner");
              void handleScanJunk();
            }}
          />
        )}

        {tab === "visualizer" && (
          <>
            <div className="page-header">
              <div>
                <h1>Storage Visualizer</h1>
                <p>Click any folder tile or slice to drill down. Right-click to open in Explorer.</p>
              </div>
              {activeNode && (
                <button
                  className="btn"
                  disabled={scanningDrive}
                  onClick={() => void handleScanDrive(activeNode.path)}
                >
                  <RefreshCw size={15} className={scanningDrive ? "spin" : ""} />
                  Rescan Current
                </button>
              )}
            </div>

            {scanningDrive && (() => {
              const pct =
                scanProgress && scanTargetBytes && scanTargetBytes > 0
                  ? Math.min(99, Math.max(4, (scanProgress.bytes_scanned / scanTargetBytes) * 100))
                  : null;
              return (
                <div className="card empty-state">
                  <RefreshCw size={28} className="spin" color="#38bdf8" />
                  <div style={{ fontWeight: 600, color: "var(--text)" }}>
                    Scanning files in parallel (read-only)...
                  </div>
                  <div className="scan-progress-box">
                    <div
                      className="scan-progress-track"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct !== null ? Math.round(pct) : undefined}
                    >
                      {pct !== null ? (
                        <div className="scan-progress-bar" style={{ width: `${pct}%` }} />
                      ) : (
                        <div className="scan-progress-indeterminate" />
                      )}
                    </div>
                    {scanProgress && (
                      <div className="stat-row mono">
                        <span>
                          {scanProgress.files_scanned.toLocaleString()} files ·{" "}
                          {formatBytes(scanProgress.bytes_scanned)}
                        </span>
                        <span>
                          {pct !== null ? `~${pct.toFixed(0)}% · ` : ""}
                          {formatDuration(scanProgress.elapsed_ms)}
                        </span>
                      </div>
                    )}
                  </div>
                  {scanProgress ? (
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
                      {scanProgress.current_path}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12 }}>
                      Skipping symlinks &amp; cloud placeholders...
                    </div>
                  )}
                  <button className="btn btn-sm" onClick={() => void handleCancelScan()}>
                    Stop Scan &amp; Show Partial Results
                  </button>
                </div>
              );
            })()}

            {!scanningDrive && !activeNode && (
              <div className="card empty-state">
                <LayoutGrid size={36} />
                <div>Select a drive from the Drives tab to visualize its folders and files.</div>
                <button className="btn btn-primary" onClick={() => setTab("drives")}>
                  Go to Drives
                </button>
              </div>
            )}

            {!scanningDrive && scanResult && activeNode && (
              <>
                {!vizExpanded && (
                  <div className="kpi-strip">
                    <div className="kpi-card">
                      <div className="kpi-label">Folder Size</div>
                      <div className="kpi-value">{formatBytes(activeNode.size_bytes)}</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">Files Scanned</div>
                      <div className="kpi-value">{activeNode.file_count.toLocaleString()}</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">Scan Time</div>
                      <div className="kpi-value">{formatDuration(scanResult.duration_ms)}</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">Skipped (Safe/Denied)</div>
                      <div className="kpi-value">
                        {scanResult.skipped_reparse_or_denied.toLocaleString()}
                      </div>
                    </div>
                  </div>
                )}

                <div className={`viz-container ${vizExpanded ? "viz-expanded" : ""}`}>
                  <div className="command-bar">
                    <div className="command-group">
                      {breadcrumbs.length > 1 && (
                        <button
                          className="crumb-btn"
                          onClick={() => setBreadcrumbs((prev) => prev.slice(0, -1))}
                        >
                          <ArrowLeft size={12} /> Back
                        </button>
                      )}
                      {breadcrumbs.map((b, i) => (
                        <button
                          key={`${b.path}-${i}`}
                          className={`crumb-btn ${i === breadcrumbs.length - 1 ? "current" : ""}`}
                          onClick={() => setBreadcrumbs((prev) => prev.slice(0, i + 1))}
                        >
                          {b.name}
                        </button>
                      ))}
                    </div>

                    <div className="command-group">
                      <input
                        ref={searchRef}
                        type="search"
                        className="search-input"
                        placeholder="Search (Ctrl+F)..."
                        value={vizQuery}
                        onChange={(e) => setVizQuery(e.target.value)}
                      />
                      <select
                        className="select-input"
                        value={vizFilter}
                        onChange={(e) => setVizFilter(e.target.value)}
                        aria-label="Filter items"
                      >
                        <option value="all">All types</option>
                        <option value="large">&gt; 100 MB</option>
                        <option value="Media">Media</option>
                        <option value="Archives">Archives</option>
                        <option value="Code & Dev">Code &amp; Dev</option>
                        <option value="Temp & Logs">Temp &amp; Logs</option>
                      </select>
                      <button
                        type="button"
                        className={`chip ${vizMode === "treemap" ? "active" : ""}`}
                        onClick={() => setVizMode("treemap")}
                      >
                        Treemap
                      </button>
                      <button
                        type="button"
                        className={`chip ${vizMode === "sunburst" ? "active" : ""}`}
                        onClick={() => setVizMode("sunburst")}
                      >
                        Sunburst
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setVizExpanded((v) => !v)}
                        title={vizExpanded ? "Collapse chart (Esc)" : "Expand chart"}
                      >
                        {vizExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                        {vizExpanded ? "Collapse" : "Expand"}
                      </button>
                    </div>
                  </div>

                  <div
                    style={
                      vizExpanded
                        ? undefined
                        : ({ "--viz-height": `${vizHeight}px` } as CSSProperties)
                    }
                  >
                    {vizMode === "treemap" ? (
                      <TreemapView
                        node={filteredNode ?? activeNode}
                        onSelectNode={(n) => void handleSelectFolder(n)}
                        onContextMenu={openNodeContextMenu}
                      />
                    ) : (
                      <SunburstView
                        node={filteredNode ?? activeNode}
                        onSelectNode={(n) => void handleSelectFolder(n)}
                        onContextMenu={openNodeContextMenu}
                      />
                    )}
                    {!vizExpanded && (
                      <div
                        className={`viz-resize-handle ${resizingViz ? "dragging" : ""}`}
                        onMouseDown={startVizResize}
                        onDoubleClick={() => {
                          setVizHeight(460);
                          try {
                            localStorage.setItem("drivemedic-viz-height", "460");
                          } catch {
                            // Ignore storage errors
                          }
                        }}
                        role="separator"
                        aria-orientation="horizontal"
                        aria-label="Resize visualizer"
                        title="Drag up or down to resize visualizer (double-click to reset)"
                      />
                    )}
                  </div>
                </div>

                {!vizExpanded && (
                  <FileTreeTable
                    node={filteredNode ?? activeNode}
                    onSelectFolder={(n) => void handleSelectFolder(n)}
                    onOpenExplorer={(p) => void api.openInExplorer(p)}
                    onContextMenu={openNodeContextMenu}
                  />
                )}
              </>
            )}
          </>
        )}

        {tab === "duplicates" && (
          <DuplicatesView
            drives={drives}
            result={duplicateResult}
            scanning={scanningDuplicates}
            progress={duplicateProgress}
            onScan={(p, min) => void handleScanDuplicates(p, min)}
            onCancel={() => void handleCancelScan()}
            onOpenExplorer={(p) => void api.openInExplorer(p)}
            onDeleteCopies={(paths) => void handleDeleteDuplicateCopies(paths)}
            onContextMenu={(e, path, name) =>
              setContextMenu({ x: e.clientX, y: e.clientY, path, name, isDir: false })
            }
          />
        )}

        {tab === "cleaner" && (
          <CleanerView
            summary={junkSummary}
            scanning={scanningJunk}
            minAgeHours={minAgeHours}
            onChangeMinAge={setMinAgeHours}
            onScan={() => void handleScanJunk()}
            selectedCategories={selectedCategories}
            onToggleCategory={handleToggleCategory}
            onSelectAll={handleSelectAll}
            onSelectSafeOnly={handleSelectSafeOnly}
            onClearSelection={handleClearSelection}
            permanentDelete={permanentDelete}
            onTogglePermanent={setPermanentDelete}
            onPreview={(items) => void handlePreview(items)}
          />
        )}

        {tab === "audit" && (
          <AuditLogView entries={auditEntries} onRefresh={() => void loadAuditLog()} />
        )}

        {tab === "settings" && (
          <SettingsView
            settings={settings}
            onChange={handleUpdateSettings}
            onReset={() => handleUpdateSettings(DEFAULT_SETTINGS)}
          />
        )}
      </main>

      {preview && (
        <PreviewModal
          preview={preview}
          executing={executingCleanup}
          onCancel={() => setPreview(null)}
          onConfirm={() => void handleConfirmCleanup()}
          onContextMenu={(e, path, name) =>
            setContextMenu({
              x: e.clientX,
              y: e.clientY,
              path,
              name,
              isDir: false,
            })
          }
        />
      )}

      {contextMenu && (
        <ContextMenu
          menu={contextMenu}
          onClose={() => setContextMenu(null)}
          onOpenExplorer={(p) => void api.openInExplorer(p)}
        />
      )}
    </div>
  );
}
