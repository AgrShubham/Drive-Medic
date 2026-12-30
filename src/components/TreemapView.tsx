import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { FileNode } from "../types";
import { formatBytes, vizColor } from "../lib/format";

interface TreemapViewProps {
  node: FileNode;
  onSelectNode: (node: FileNode) => void;
  onContextMenu?: (e: MouseEvent, node: FileNode) => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  node: FileNode;
  idx: number;
}

interface ScaledItem {
  node: FileNode;
  idx: number;
  area: number;
}

function worstAspectRatio(row: ScaledItem[], sideLength: number): number {
  if (row.length === 0 || sideLength <= 0) return Infinity;
  let sum = 0;
  let maxA = 0;
  let minA = Infinity;
  for (const r of row) {
    sum += r.area;
    if (r.area > maxA) maxA = r.area;
    if (r.area < minA) minA = r.area;
  }
  const s2 = sum * sum;
  const w2 = sideLength * sideLength;
  return Math.max((w2 * maxA) / s2, s2 / (w2 * minA));
}

/**
 * Bruls-Huizing-van Wijk Squarified Treemap layout in real pixel coordinates.
 * Preserves exact byte-size area proportions while keeping tiles close to square.
 */
function squarifyLayout(
  items: FileNode[],
  containerW: number,
  containerH: number
): Rect[] {
  const totalBytes = items.reduce((s, n) => s + Math.max(0, n.size_bytes), 0);
  if (totalBytes <= 0 || containerW <= 0 || containerH <= 0) return [];

  const totalArea = containerW * containerH;
  const scaled: ScaledItem[] = items
    .map((node, idx) => ({
      node,
      idx,
      area: (node.size_bytes / totalBytes) * totalArea,
    }))
    .filter((i) => i.area > 0);

  const out: Rect[] = [];
  let x = 0;
  let y = 0;
  let w = containerW;
  let h = containerH;
  let remaining = scaled.slice();

  while (remaining.length > 0) {
    const shortSide = Math.min(w, h);
    const horizontal = w >= h; // Cut a vertical strip on wide rects, horizontal strip on tall rects

    const row: ScaledItem[] = [remaining[0]];
    remaining = remaining.slice(1);
    let bestWorst = worstAspectRatio(row, shortSide);

    while (remaining.length > 0) {
      const candidate = remaining[0];
      const nextWorst = worstAspectRatio([...row, candidate], shortSide);
      if (nextWorst <= bestWorst) {
        row.push(candidate);
        remaining = remaining.slice(1);
        bestWorst = nextWorst;
      } else {
        break;
      }
    }

    const rowArea = row.reduce((s, r) => s + r.area, 0);
    if (horizontal) {
      // Lay out a vertical column of width colW on the left side
      const colW = h > 0 ? rowArea / h : 0;
      let curY = y;
      for (const item of row) {
        const tileH = colW > 0 ? item.area / colW : 0;
        out.push({ x, y: curY, w: colW, h: tileH, node: item.node, idx: item.idx });
        curY += tileH;
      }
      x += colW;
      w = Math.max(0, w - colW);
    } else {
      // Lay out a horizontal row of height rowH on the top side
      const rowH = w > 0 ? rowArea / w : 0;
      let curX = x;
      for (const item of row) {
        const tileW = rowH > 0 ? item.area / rowH : 0;
        out.push({ x: curX, y, w: tileW, h: rowH, node: item.node, idx: item.idx });
        curX += tileW;
      }
      y += rowH;
      h = Math.max(0, h - rowH);
    }
  }

  return out;
}

export function TreemapView({ node, onSelectNode, onContextMenu }: TreemapViewProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 460 });
  const [hovered, setHovered] = useState<FileNode | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rects = useMemo(() => {
    const items = [...node.children]
      .filter((c) => c.size_bytes > 0)
      .sort((a, b) => b.size_bytes - a.size_bytes)
      .slice(0, 48);
    return squarifyLayout(items, size.w, size.h);
  }, [node, size]);

  if (node.children.every((c) => c.size_bytes <= 0)) {
    return (
      <div className="treemap-wrap empty-state">
        <div>No sized items to visualize inside this folder.</div>
      </div>
    );
  }

  const parentSize = Math.max(1, node.size_bytes);
  const inspect = hovered ?? node;
  const pct = (inspect.size_bytes / parentSize) * 100;

  return (
    <div>
      <div ref={wrapRef} className="treemap-wrap" aria-label="Interactive storage treemap">
        {rects.map(({ x, y, w, h, node: item, idx }) => {
          const bg = vizColor(idx);
          const showLabel = w >= 58 && h >= 26;
          const showSizeStacked = w >= 72 && h >= 44;
          const showSizeInline = !showSizeStacked && w >= 120 && h >= 26;
          const sharePct = (item.size_bytes / parentSize) * 100;
          return (
            <button
              key={item.path}
              type="button"
              className={`treemap-tile ${showSizeInline ? "treemap-tile-inline" : ""}`}
              style={{
                left: `${x}px`,
                top: `${y}px`,
                width: `${w}px`,
                height: `${h}px`,
                background: bg,
                cursor: item.is_dir ? "pointer" : "default",
              }}
              title={`${item.path}\n${formatBytes(item.size_bytes)} (${sharePct.toFixed(1)}%) · ${item.file_count} files`}
              onMouseEnter={() => setHovered(item)}
              onMouseLeave={() => setHovered(null)}
              onContextMenu={(e) => {
                if (!onContextMenu) return;
                e.preventDefault();
                onContextMenu(e, item);
              }}
              onClick={() => {
                if (item.is_dir) onSelectNode(item);
              }}
            >
              {showLabel && <span className="treemap-label">{item.name}</span>}
              {(showSizeStacked || showSizeInline) && (
                <span className="treemap-size">
                  {formatBytes(item.size_bytes)}
                  {showSizeStacked && w >= 130 && h >= 58 ? ` · ${sharePct.toFixed(1)}%` : ""}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="viz-inspector">
        <span className="viz-inspector-path mono" title={inspect.path}>
          {hovered ? "" : "Current: "}
          <strong>{inspect.name}</strong> — {inspect.path}
        </span>
        <span className="mono" style={{ flexShrink: 0, color: "var(--text)" }}>
          {formatBytes(inspect.size_bytes)}
          {hovered ? ` (${pct.toFixed(1)}%)` : ""} · {inspect.file_count.toLocaleString()} files
        </span>
      </div>
    </div>
  );
}
