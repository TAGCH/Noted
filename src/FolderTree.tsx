import { DragEvent, MouseEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CatNode } from "./categoryTree";
import { useI18n } from "./i18n";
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
  colors,
  onSelect,
  onToggle,
  onStar,
  onColor,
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
  colors: Record<string, string>;
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
  onStar: (path: string) => void;
  onColor: (path: string, color: string | null) => void;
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
          colors={colors}
          depth={depth}
          onSelect={onSelect}
          onToggle={onToggle}
          onStar={onStar}
          onColor={onColor}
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
  colors,
  depth,
  onSelect,
  onToggle,
  onStar,
  onColor,
  onDropNote,
  onDropCategory,
  onEnsureOpen,
  onContextMenu,
}: {
  node: CatNode;
  selected: string;
  expanded: Record<string, boolean>;
  starred: Set<string>;
  colors: Record<string, string>;
  depth: number;
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
  onStar: (path: string) => void;
  onColor: (path: string, color: string | null) => void;
  onDropNote: (notePath: string, category: string) => void;
  onDropCategory: (from: string, newParent: string) => void;
  onEnsureOpen: (path: string) => void;
  onContextMenu: (node: CatNode, open: boolean, event: MouseEvent) => void;
}) {
  const open = expanded[node.path] ?? depth < 1;
  const hasKids = node.children.length > 0;
  const isStarred = starred.has(node.path);
  const ownColor = colors[node.path];
  const color = colorForCategory(node.path, colors);
  const [dropOver, setDropOver] = useState(false);
  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null);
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
          paddingLeft: 8 + depth * 14,
          ["--cat-color" as string]: color ?? "transparent",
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
            if (hasKids) onToggle(node.path);
          }}
        >
          <ChevronIcon open={open} />
        </button>
        <button
          type="button"
          className={`cat-swatch${ownColor ? " own" : color ? " inherited" : ""}`}
          draggable={false}
          title={t("cat.colorPick")}
          aria-label={t("cat.colorPick")}
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            setPicker({ x: rect.left, y: rect.bottom + 6 });
          }}
        />
        <span className="drag-grip" title={t("dragCat")} aria-hidden>
          ⋮⋮
        </span>
        <div
          className="cat-label"
          role="button"
          tabIndex={0}
          onClick={() => onSelect(node.path)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect(node.path);
            }
          }}
        >
          <span>
            {isStarred ? "★ " : ""}
            {node.name}
          </span>
          <small>{node.count}</small>
        </div>
        <button
          type="button"
          className={`star-btn ${isStarred ? "on" : ""}`}
          draggable={false}
          title={isStarred ? t("unstar") : t("star")}
          onClick={(e) => {
            e.stopPropagation();
            onStar(node.path);
          }}
        >
          {isStarred ? "★" : "☆"}
        </button>
      </div>
      {picker && (
        <CategoryColorPicker
          x={picker.x}
          y={picker.y}
          value={ownColor}
          onChange={(next) => {
            onColor(node.path, next);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {hasKids && open && (
        <FolderTree
          nodes={node.children}
          selected={selected}
          expanded={expanded}
          starred={starred}
          colors={colors}
          onSelect={onSelect}
          onToggle={onToggle}
          onStar={onStar}
          onColor={onColor}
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
