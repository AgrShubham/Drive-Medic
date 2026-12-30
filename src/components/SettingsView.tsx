import { Palette, Shield, SlidersHorizontal, HardDrive, Info } from "lucide-react";

export type AppTheme = "system" | "dark" | "light" | "graphite" | "paper";
export type DensityMode = "comfortable" | "compact";

export interface AppSettings {
  theme: AppTheme;
  density: DensityMode;
  defaultMinAgeHours: number;
  defaultPermanentDelete: boolean;
  defaultVizMode: "treemap" | "sunburst";
  defaultScanDepth: number;
}

interface SettingsViewProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  onReset: () => void;
}

const THEME_OPTIONS: Array<{
  id: AppTheme;
  name: string;
  desc: string;
  bg: string;
  surface: string;
  accent: string;
  border: string;
}> = [
  {
    id: "system",
    name: "Use system setting",
    desc: "Matches your Windows light or dark mode.",
    bg: "linear-gradient(135deg, #f4f5f7 50%, #18181a 50%)",
    surface: "#88909c",
    accent: "#0969da",
    border: "#88909c",
  },
  {
    id: "dark",
    name: "Dark",
    desc: "Neutral charcoal surfaces for low-light use.",
    bg: "#18181a",
    surface: "#242427",
    accent: "#2f7cf6",
    border: "#34343a",
  },
  {
    id: "light",
    name: "Light",
    desc: "Crisp white cards on a cool neutral canvas.",
    bg: "#f4f5f7",
    surface: "#ffffff",
    accent: "#0969da",
    border: "#d8dce3",
  },
  {
    id: "graphite",
    name: "Graphite",
    desc: "Balanced blue-gray dark for extended sessions.",
    bg: "#1e2228",
    surface: "#292f37",
    accent: "#4c9aff",
    border: "#3c444f",
  },
  {
    id: "paper",
    name: "Paper",
    desc: "Warm off-white tones with softer contrast.",
    bg: "#f5f2eb",
    surface: "#fffdf8",
    accent: "#1d5fa7",
    border: "#ddd7ca",
  },
];

export function SettingsView({ settings, onChange, onReset }: SettingsViewProps) {
  const patch = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p>Appearance, scanning behavior, and cleanup safety defaults. Saved automatically.</p>
        </div>
        <button className="btn btn-sm" onClick={onReset}>
          Reset Defaults
        </button>
      </div>

      <section className="card settings-section">
        <div className="settings-section-title">
          <Palette size={15} /> Appearance
        </div>

        <div className="theme-grid">
          {THEME_OPTIONS.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`theme-card ${active ? "active" : ""}`}
                onClick={() => patch("theme", t.id)}
              >
                <div
                  className="theme-preview"
                  style={{ background: t.bg, borderColor: t.border }}
                >
                  <div className="theme-preview-rail" style={{ background: t.surface, borderRightColor: t.border }} />
                  <div className="theme-preview-body">
                    <div className="theme-preview-card" style={{ background: t.surface, borderColor: t.border }}>
                      <div className="theme-preview-bar" style={{ background: t.accent }} />
                    </div>
                  </div>
                </div>
                <div className="theme-meta">
                  <div className="theme-name">{t.name}</div>
                  <div className="theme-desc">{t.desc}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Interface Density</div>
            <div className="settings-hint">Adjust padding across tables, cards, and lists.</div>
          </div>
          <select
            className="select-input"
            value={settings.density}
            onChange={(e) => patch("density", e.target.value as DensityMode)}
          >
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        </div>
      </section>

      <section className="card settings-section">
        <div className="settings-section-title">
          <SlidersHorizontal size={15} /> Scanning &amp; Visualizer
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Default Visualizer Chart</div>
            <div className="settings-hint">Choose whether to open scans in Treemap or Sunburst view.</div>
          </div>
          <select
            className="select-input"
            value={settings.defaultVizMode}
            onChange={(e) => patch("defaultVizMode", e.target.value as "treemap" | "sunburst")}
          >
            <option value="treemap">Treemap</option>
            <option value="sunburst">Sunburst</option>
          </select>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Initial Folder Scan Depth</div>
            <div className="settings-hint">Higher depth shows more detail in Sunburst rings (slightly slower).</div>
          </div>
          <select
            className="select-input"
            value={settings.defaultScanDepth}
            onChange={(e) => patch("defaultScanDepth", Number(e.target.value))}
          >
            <option value={2}>2 levels (Fastest)</option>
            <option value={3}>3 levels (Balanced)</option>
            <option value={4}>4 levels (Deep)</option>
          </select>
        </div>
      </section>

      <section className="card settings-section">
        <div className="settings-section-title">
          <Shield size={15} /> Cleaning &amp; Safety
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Default Temp File Age Filter</div>
            <div className="settings-hint">Skip recently modified temp files used by active apps or installers.</div>
          </div>
          <select
            className="select-input"
            value={settings.defaultMinAgeHours}
            onChange={(e) => patch("defaultMinAgeHours", Number(e.target.value))}
          >
            <option value={24}>24 hours (Recommended)</option>
            <option value={48}>48 hours</option>
            <option value={168}>7 days</option>
            <option value={0}>Include recent files</option>
          </select>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Default Delete Mode</div>
            <div className="settings-hint">Keep Recycle Bin enabled so cleaned files remain recoverable.</div>
          </div>
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={settings.defaultPermanentDelete}
              onChange={(e) => patch("defaultPermanentDelete", e.target.checked)}
            />
            <span>Permanent delete by default</span>
          </label>
        </div>

        <div className="settings-row" style={{ alignItems: "flex-start" }}>
          <div>
            <div className="settings-label">Hard-Coded Protected Paths</div>
            <div className="settings-hint">Always enforced by the Rust backend and cannot be disabled.</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxWidth: 340, justifyContent: "flex-end" }}>
            <span className="badge badge-protected">System32 / WinSxS</span>
            <span className="badge badge-protected">Browser Logins &amp; Cookies</span>
            <span className="badge badge-protected">.git / .ssh</span>
            <span className="badge badge-protected">Personal Folders</span>
          </div>
        </div>
      </section>

      <section className="card settings-section">
        <div className="settings-section-title">
          <HardDrive size={15} /> Planned Features
        </div>
        <div className="settings-hint" style={{ lineHeight: 1.65 }}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li><strong>Exclusion List:</strong> Pin folders you never want scanned or suggested.</li>
            <li><strong>Low-Disk Reminders:</strong> Optional weekly check alerts (never silent deletion).</li>
            <li><strong>Duplicate Finder:</strong> Fast BLAKE3 content hashing with preview before removal.</li>
            <li><strong>Dev Artifact Cleanup:</strong> Opt-in scan for stale <code>node_modules</code>, <code>target/</code>, and virtualenvs.</li>
          </ul>
        </div>
      </section>

      <section className="card" style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--text-muted)", fontSize: 12 }}>
        <Info size={14} />
        <span>Drive Medic v0.1.0 · Tauri v2 + Rust + React · Settings stored locally.</span>
      </section>
    </>
  );
}
