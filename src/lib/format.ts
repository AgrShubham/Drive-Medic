export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${value >= 100 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatEpoch(secs: number): string {
  if (!secs) return "Unknown";
  return new Date(secs * 1000).toLocaleString();
}

export function formatIso(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export const CATEGORY_COLORS: Record<string, string> = {
  Folder: "#2b6cb0",
  Media: "#5f7a61",
  Archives: "#9a6b32",
  "Apps & System": "#52606d",
  Documents: "#3d7a80",
  "Code & Dev": "#486581",
  "Temp & Logs": "#9c4a4a",
  Other: "#6b7280",
};

export function categoryColor(cat: string): string {
  return CATEGORY_COLORS[cat] ?? "#2b6cb0";
}

// Curated, restrained desktop palette so sibling folders are clearly distinct without neon glare
export const VIZ_PALETTE = [
  "#2f6f9f", // Steel blue
  "#3b8269", // Sage green
  "#b0743a", // Warm ochre
  "#6e5b8a", // Muted plum
  "#3b7d8c", // Slate teal
  "#9e4f58", // Dusty rose
  "#5a7d4c", // Olive
  "#7b6a48", // Bronze
  "#4c638c", // Denim
  "#8c5f3f", // Terracotta
  "#4b7a78", // Sea slate
  "#6c6878", // Warm graphite
];

export function vizColor(index: number): string {
  return VIZ_PALETTE[index % VIZ_PALETTE.length];
}
