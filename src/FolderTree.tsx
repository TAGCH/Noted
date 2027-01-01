import { DragEvent, MouseEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CatNode } from "./categoryTree";
import { useI18n } from "./i18n";
import { inheritedGrants, sharedCount } from "./shares";
import type { Shares } from "./types";
import { beginDrag, endDrag, isInvalidCategoryDrop, readDrag } from "./dnd";

export const CAT_COLOR_PRESETS = [
  "#60a5fa",
  "#34d399",
  "#fbbf24",
  "#f97316",
  "#f472b6",
  "#a78bfa",
  "#fb7185",
  "#22d3ee",
];

export function colorForCategory(path: string, colors: Record<string, string>): string | undefined {
  let current = path;
  while (current) {
    const found = colors[current];
    if (found) return found;
    const slash = current.lastIndexOf("/");
    current = slash === -1 ? "" : current.slice(0, slash);
  }
  return undefined;
}

export function FolderTree({
  nodes,
  selected,
  expanded,
  starred,
  shares,
  colors,
  onSelect,
  onToggle,
  onDropNote,
  onDropCategory,
  onEnsureOpen,
  onContextMenu,
  depth = 0,
}: {
  nodes: CatNode[];
  selected: string;
  expanded: Record<string, boolean>;
  starred: Set<string>;
  shares: Shares;
  colors: Record<string, string>;
  onSelect: (path: string) => void;
  onToggle: (path: string, open: boolean) => void;
  onDropNote: (notePath: string, category: string) => void;
  onDropCategory: (from: string, newParent: string) => void;
  onEnsureOpen: (path: string) => void;
  onContextMenu: (node: CatNode, open: boolean, event: MouseEvent) => void;
  depth?: number;
}) {
  return (
    <>
      {nodes.map((node) => (
        <FolderRow
          key={node.path}
          node={node}
          selected={selected}
          expanded={expanded}
          starred={starred}
          shares={shares}
          colors={colors}
          depth={depth}
          onSelect={onSelect}
          onToggle={onToggle}
          onDropNote={onDropNote}
          onDropCategory={onDropCategory}
          onEnsureOpen={onEnsureOpen}
          onContextMenu={onContextMenu}
        />
      ))}
    </>
  );
}

function FolderRow({
  node,
  selected,
  expanded,
  starred,
  shares,
  colors,
  depth,
  onSelect,
  onToggle,
  onDropNote,
  onDropCategory,
  onEnsureOpen,
  onContextMenu,
}: {
  node: CatNode;
  selected: string;
  expanded: Record<string, boolean>;
  starred: Set<string>;
  shares: Shares;
  colors: Record<string, string>;
  depth: number;
  onSelect: (path: string) => void;
  onToggle: (path: string, open: boolean) => void;
  onDropNote: (notePath: string, category: string) => void;
  onDropCategory: (from: string, newParent: string) => void;
  onEnsureOpen: (path: string) => void;
  onContextMenu: (node: CatNode, open: boolean, event: MouseEvent) => void;
}) {
  const open = expanded[node.path] ?? depth < 1;
  const hasKids = node.children.length > 0;
  const isStarred = starred.has(node.path);
  const people = sharedCount(node.path, shares);
  const sharedHere = Boolean(shares[node.path]);
  const color = colorForCategory(node.path, colors);
  const [dropOver, setDropOver] = useState(false);
  const { t } = useI18n();
  const [dragging, setDragging] = useState(false);

  function allowDrop(e: DragEvent) {
    const item = readDrag(e);
    if (!item) return false;
    if (item.type === "category" && isInvalidCategoryDrop(item.path, node.path)) return false;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    return true;
  }

  return (
    <div>
      <div
        className={`tree-row ${selected === node.path ? "active" : ""} ${dropOver ? "drop-over" : ""} ${dragging ? "dragging" : ""}`}
        style={{
          paddingLeft: 4 + depth * 16,
          ["--cat-color" as string]: color ?? "#94a3b8",
        }}
        draggable
        onDragStart={(e) => {
          beginDrag({ type: "category", path: node.path }, e);
          setDragging(true);
        }}
        onDragEnd={() => {
          endDrag();
          setDragging(false);
          setDropOver(false);
        }}
        onDragEnter={(e) => {
          if (allowDrop(e)) {
            setDropOver(true);
            onEnsureOpen(node.path);
          }
        }}
        onDragOver={(e) => {
          if (allowDrop(e)) setDropOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropOver(false);
          const data = readDrag(e);
          if (!data) return;
          if (data.type === "note") onDropNote(data.path, node.path);
          if (data.type === "category" && !isInvalidCategoryDrop(data.path, node.path)) {
            onDropCategory(data.path, node.path);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu(node, open, e);
        }}
      >
        <button
          type="button"
          className={`chevron${hasKids ? "" : " blank"}`}
          draggable={false}
          aria-hidden={!hasKids}
          aria-label={hasKids ? (open ? t("fold") : t("unfold")) : undefined}
          tabIndex={hasKids ? 0 : -1}
          onClick={(e) => {
            e.stopPropagation();
            if (hasKids) onToggle(node.path, !open);
          }}
        >
          <ChevronIcon open={open} />
        </button>
        <div
          className="cat-label"
          role="button"
          tabIndex={0}
          title={node.path}
          aria-current={selected === node.path || undefined}
          onClick={() => onSelect(node.path)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect(node.path);
            }
          }}
        >
          <FolderIcon />
          <span className="cat-name">{node.name}</span>
          {people > 0 && (
            <SharedIcon
              className={sharedHere ? "" : "inherited"}
              label={
                sharedHere
                  ? t("share.count", { count: people })
                  : t("share.countFrom", {
                      count: people,
                      from: [...new Set([...inheritedGrants(node.path, shares).values()].map((i) => i.from))].join(", "),
                    })
              }
            />
          )}
          {isStarred && (
            <span className="cat-star" role="img" aria-label={t("starred")}>
              ★
            </span>
          )}
          <small>{node.count}</small>
        </div>
        <button
          type="button"
          className="more-btn"
          draggable={false}
          title={t("more")}
          aria-label={t("moreNamed", { title: node.name })}
          aria-haspopup="menu"
          onClick={(e) => onContextMenu(node, open, e)}
        >
          <MoreIcon />
        </button>
      </div>
      {hasKids && open && (
        <FolderTree
          nodes={node.children}
          selected={selected}
          expanded={expanded}
          starred={starred}
          shares={shares}
          colors={colors}
          onSelect={onSelect}
          onToggle={onToggle}
          onDropNote={onDropNote}
          onDropCategory={onDropCategory}
          onEnsureOpen={onEnsureOpen}
          onContextMenu={onContextMenu}
          depth={depth + 1}
        />
      )}
    </div>
  );
}

/** รูปคนสองคน บอกว่ากำลังแชร์อยู่ */
export function SharedIcon({ label, className = "" }: { label: string; className?: string }) {
  return (
    <span className={`shared-icon ${className}`} role="img" aria-label={label} title={label}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <circle cx="6" cy="5" r="2.6" />
        <path d="M1 13c0-2.8 2.2-4.4 5-4.4s5 1.6 5 4.4Z" />
        <path d="M10 2.6a2.5 2.5 0 0 1 0 4.8 4 4 0 0 0 0-4.8ZM11.3 8.8c2.2.3 3.7 1.8 3.7 4.2h-2.6c0-1.7-.4-3.1-1.1-4.2Z" />
      </svg>
    </span>
  );
}

function FolderIcon() {
  return (
    <svg className="folder-icon" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M2 5a2 2 0 0 1 2-2h3l1.8 2H14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" fill="currentColor" />
    </svg>
  );
}

export function MoreIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="3" cy="8" r="1.4" />
      <circle cx="8" cy="8" r="1.4" />
      <circle cx="13" cy="8" r="1.4" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={`chevron-icon${open ? " open" : ""}`}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path
        d="M6 4.5 10.5 8 6 11.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CategoryColorPicker({
  x,
  y,
  value,
  onChange,
  onClose,
}: {
  x: number;
  y: number;
  value?: string;
  onChange: (color: string | null) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useI18n();
  const [pos, setPos] = useState({ x, y });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      x: Math.min(x, window.innerWidth - rect.width - pad),
      y: Math.min(y, window.innerHeight - rect.height - pad),
    });
  }, [x, y]);

  useEffect(() => {
    function onDoc(e: Event) {
      if (!ref.current?.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div ref={ref} className="cat-color-pop" style={{ left: pos.x, top: pos.y }} role="dialog" aria-label={t("cat.color")}>
      <div className="cat-color-row">
        {CAT_COLOR_PRESETS.map((color) => (
          <button
            key={color}
            type="button"
            className={`cat-color-swatch${value === color ? " on" : ""}`}
            style={{ background: color }}
            aria-label={color}
            title={color}
            onClick={() => onChange(color)}
          />
        ))}
        <label className="cat-color-swatch custom" title={t("cat.colorPick")}>
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(value ?? "") ? value : "#60a5fa"}
            onChange={(e) => onChange(e.target.value)}
            aria-label={t("cat.colorPick")}
          />
        </label>
      </div>
      <button type="button" className="ghost cat-color-clear" onClick={() => onChange(null)}>
        {t("cat.colorReset")}
      </button>
    </div>,
    document.body,
  );
}
