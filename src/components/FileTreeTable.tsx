import { useMemo, useState, type MouseEvent } from "react";
import { ArrowUpDown, ExternalLink, File, Folder } from "lucide-react";
import type { FileNode } from "../types";
import { formatBytes } from "../lib/format";

interface FileTreeTableProps {
  node: FileNode;
  onSelectFolder: (node: FileNode) => void;
  onOpenExplorer: (path: string) => void;
  onContextMenu?: (e: MouseEvent, node: FileNode) => void;
}

type SortKey = "name" | "size_bytes" | "file_count";

export function FileTreeTable({
  node,
  onSelectFolder,
  onOpenExplorer,
  onContextMenu,
}: FileTreeTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("size_bytes");
  const [sortDesc, setSortDesc] = useState(true);

  const sorted = useMemo(() => {
    const copy = [...node.children];
    copy.sort((a, b) => {
      const mul = sortDesc ? -1 : 1;
      if (sortKey === "name") return a.name.localeCompare(b.name) * mul;
      return (a[sortKey] - b[sortKey]) * mul;
    });
    return copy;
  }, [node, sortKey, sortDesc]);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDesc((v) => !v);
    } else {
      setSortKey(key);
      setSortDesc(key !== "name");
    }
  };

  const parentSize = Math.max(1, node.size_bytes);

  return (
    <div className="card table-wrap" style={{ padding: 0 }}>
      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort("name")}>
              Name <ArrowUpDown size={11} />
            </th>
            <th>Category</th>
            <th className="sortable" onClick={() => toggleSort("size_bytes")}>
              Size <ArrowUpDown size={11} />
            </th>
            <th style={{ width: 150 }}>Share</th>
            <th className="sortable" onClick={() => toggleSort("file_count")}>
              Files <ArrowUpDown size={11} />
            </th>
            <th style={{ textAlign: "right" }}>Action</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((child) => {
            const pct = Math.min(100, (child.size_bytes / parentSize) * 100);
            return (
              <tr
                key={child.path}
                onContextMenu={(e) => {
                  if (!onContextMenu) return;
                  e.preventDefault();
                  onContextMenu(e, child);
                }}
              >
                <td>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {child.is_dir ? (
                      <Folder size={15} color="#38bdf8" />
                    ) : (
                      <File size={15} color="#94a3b8" />
                    )}
                    {child.is_dir ? (
                      <button
                        type="button"
                        onClick={() => onSelectFolder(child)}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--text)",
                          padding: 0,
                          fontWeight: 500,
                          textAlign: "left",
                        }}
                      >
                        {child.name}
                      </button>
                    ) : (
                      <span>{child.name}</span>
                    )}
                  </div>
                </td>
                <td>
                  <span className="badge badge-neutral">{child.category}</span>
                </td>
                <td className="mono">{formatBytes(child.size_bytes)}</td>
                <td>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div className="progress-track" style={{ height: 6 }}>
                      <div
                        className="progress-fill"
                        style={{ width: `${pct}%`, background: "var(--accent)" }}
                      />
                    </div>
                    <span className="mono" style={{ width: 38, color: "var(--text-dim)" }}>
                      {pct.toFixed(0)}%
                    </span>
                  </div>
                </td>
                <td className="mono" style={{ color: "var(--text-muted)" }}>
                  {child.file_count.toLocaleString()}
                </td>
                <td style={{ textAlign: "right" }}>
                  <button
                    className="btn btn-sm"
                    onClick={() => onOpenExplorer(child.path)}
                    title="Open in Windows Explorer"
                  >
                    <ExternalLink size={12} />
                    Explorer
                  </button>
                </td>
              </tr>
            );
          })}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: "center", color: "var(--text-dim)", padding: 28 }}>
                Empty or unreadable directory.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
