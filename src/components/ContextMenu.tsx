import { useEffect } from "react";
import { Copy, ExternalLink, FolderOpen } from "lucide-react";

export interface ContextMenuState {
  x: number;
  y: number;
  path: string;
  name: string;
  isDir: boolean;
  onOpenFolder?: () => void;
}

interface ContextMenuProps {
  menu: ContextMenuState;
  onClose: () => void;
  onOpenExplorer: (path: string) => void;
}

export function ContextMenu({ menu, onClose, onOpenExplorer }: ContextMenuProps) {
  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const left = Math.min(menu.x, window.innerWidth - 220);
  const top = Math.min(menu.y, window.innerHeight - 140);

  return (
    <div
      className="ctx-menu"
      style={{ left, top }}
      role="menu"
      aria-label={`Actions for ${menu.name}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="ctx-menu-header" title={menu.path}>
        {menu.name}
      </div>
      <button
        type="button"
        className="ctx-menu-item"
        onClick={() => {
          onOpenExplorer(menu.path);
          onClose();
        }}
      >
        <ExternalLink size={13} />
        Open in Explorer
      </button>
      {menu.isDir && menu.onOpenFolder && (
        <button
          type="button"
          className="ctx-menu-item"
          onClick={() => {
            menu.onOpenFolder?.();
            onClose();
          }}
        >
          <FolderOpen size={13} />
          Open in Visualizer
        </button>
      )}
      <button
        type="button"
        className="ctx-menu-item"
        onClick={() => {
          void navigator.clipboard?.writeText(menu.path);
          onClose();
        }}
      >
        <Copy size={13} />
        Copy Path
      </button>
    </div>
  );
}
