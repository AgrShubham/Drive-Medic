import { useMemo, useState, type MouseEvent } from "react";
import { Folder } from "lucide-react";
import type { FileNode } from "../types";
import { formatBytes, vizColor } from "../lib/format";

interface SunburstViewProps {
  node: FileNode;
  onSelectNode: (node: FileNode) => void;
  onContextMenu?: (e: MouseEvent, node: FileNode) => void;
}

interface ArcSegment {
  key: string;
  node: FileNode;
  innerR: number;
  outerR: number;
  startAngle: number;
  endAngle: number;
  fill: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

function arcPath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
) {
  const clampedEnd = Math.min(endAngle, startAngle + Math.PI * 1.9999);
  const largeArc = clampedEnd - startAngle > Math.PI ? 1 : 0;
  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, clampedEnd);
  const p3 = polarToCartesian(cx, cy, innerR, clampedEnd);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    "Z",
  ].join(" ");
}

export function SunburstView({ node, onSelectNode, onContextMenu }: SunburstViewProps) {
  const [hovered, setHovered] = useState<FileNode | null>(null);

  const topItems = useMemo(
    () =>
      [...node.children]
        .filter((c) => c.size_bytes > 0)
        .sort((a, b) => b.size_bytes - a.size_bytes)
        .slice(0, 24),
    [node]
  );

  const segments = useMemo(() => {
    const out: ArcSegment[] = [];
    const total = topItems.reduce((s, n) => s + n.size_bytes, 0);
    if (total <= 0) return out;

    let angle = -Math.PI / 2;
    topItems.forEach((item, idx) => {
      const span = (item.size_bytes / total) * Math.PI * 2;
      const color = vizColor(idx);
      out.push({
        key: item.path,
        node: item,
        innerR: 74,
        outerR: 150,
        startAngle: angle,
        endAngle: angle + span,
        fill: color,
      });

      if (item.children.length > 0 && span > 0.06) {
        const subItems = [...item.children]
          .filter((c) => c.size_bytes > 0)
          .sort((a, b) => b.size_bytes - a.size_bytes)
          .slice(0, 10);
        const subTotal = subItems.reduce((s, n) => s + n.size_bytes, 0);
        let subAngle = angle;
        subItems.forEach((sub, subIdx) => {
          const subSpan = (sub.size_bytes / subTotal) * span;
          if (subSpan > 0.015) {
            out.push({
              key: `${item.path}/${sub.path}`,
              node: sub,
              innerR: 156,
              outerR: 208,
              startAngle: subAngle,
              endAngle: subAngle + subSpan,
              fill: vizColor(idx + subIdx + 1),
            });
          }
          subAngle += subSpan;
        });
      }

      angle += span;
    });
    return out;
  }, [topItems]);

  if (segments.length === 0) {
    return (
      <div className="treemap-wrap empty-state">
        <div>No sized items to visualize inside this folder.</div>
      </div>
    );
  }

  const active = hovered ?? node;
  const parentSize = Math.max(1, node.size_bytes);

  return (
    <div
      className="card"
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(260px, 1fr) minmax(260px, 380px)",
        gridTemplateRows: "minmax(0, 1fr)",
        alignItems: "stretch",
        gap: 20,
        height: "var(--viz-height, 460px)",
        minHeight: 240,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          minHeight: 0,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 440 440"
          preserveAspectRatio="xMidYMid meet"
          style={{ width: "100%", height: "100%", display: "block" }}
        >
        {segments.map((seg) => (
          <path
            key={seg.key}
            d={arcPath(220, 220, seg.innerR, seg.outerR, seg.startAngle, seg.endAngle)}
            fill={seg.fill}
            stroke="var(--bg-card)"
            strokeWidth="1.5"
            opacity={hovered && hovered.path !== seg.node.path ? 0.5 : 1}
            style={{ cursor: seg.node.is_dir ? "pointer" : "default", transition: "opacity 0.12s" }}
            onMouseEnter={() => setHovered(seg.node)}
            onMouseLeave={() => setHovered(null)}
            onContextMenu={(e) => {
              if (!onContextMenu) return;
              e.preventDefault();
              onContextMenu(e, seg.node);
            }}
            onClick={() => {
              if (seg.node.is_dir) onSelectNode(seg.node);
            }}
          />
        ))}
        <text
          x="220"
          y="212"
          textAnchor="middle"
          fill="var(--text)"
          fontSize="18"
          fontWeight="600"
        >
          {formatBytes(active.size_bytes)}
        </text>
        <text x="220" y="236" textAnchor="middle" fill="var(--text-dim)" fontSize="12">
          {active.file_count.toLocaleString()} files
        </text>
        </svg>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 12,
          minWidth: 0,
          minHeight: 0,
          height: "100%",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            flexShrink: 0,
            padding: "10px 12px",
            borderRadius: "var(--radius-sm)",
            background: "var(--bg-subtle)",
            border: "1px solid var(--border)",
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <div style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 500 }}>
            {hovered ? "Previewing" : "Current folder"}
          </div>
          <div
            style={{
              fontSize: 15,
              fontWeight: 600,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={active.name}
          >
            {active.name}
          </div>
          <div
            className="mono"
            style={{
              color: "var(--text-muted)",
              fontSize: 11,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={active.path}
          >
            {active.path}
          </div>
          <div className="stat-row" style={{ marginTop: 4 }}>
            <span>
              <strong style={{ color: "var(--text)" }}>{formatBytes(active.size_bytes)}</strong> ·{" "}
              {active.category}
            </span>
            <span className="mono">
              {hovered ? `${((active.size_bytes / parentSize) * 100).toFixed(1)}%` : "100.0%"}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-dim)", marginBottom: 6, flexShrink: 0 }}>
            Largest items
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, overflowY: "auto", paddingRight: 4 }}>
            {topItems.slice(0, 12).map((item, idx) => {
              const isActive = hovered?.path === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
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
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    width: "100%",
                    padding: "6px 8px",
                    border: "none",
                    borderRadius: "var(--radius-sm)",
                    background: isActive ? "var(--bg-hover)" : "transparent",
                    color: "var(--text)",
                    textAlign: "left",
                    cursor: item.is_dir ? "pointer" : "default",
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      minWidth: 0,
                    }}
                    title={item.name}
                  >
                    <span
                      className="legend-dot"
                      style={{ background: vizColor(idx), flexShrink: 0 }}
                    />
                    {item.is_dir && <Folder size={13} color="var(--text-dim)" style={{ flexShrink: 0 }} />}
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</span>
                  </span>
                  <span className="mono" style={{ flexShrink: 0, color: "var(--text-muted)", fontSize: 11.5 }}>
                    {formatBytes(item.size_bytes)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
