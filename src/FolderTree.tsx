import { DragEvent, MouseEvent, useState } from "react";
import type { CatNode } from "./categoryTree";
import { useI18n } from "./i18n";
import { beginDrag, endDrag, isInvalidCategoryDrop, readDrag } from "./dnd";

export function FolderTree({
  nodes,
  selected,
  expanded,
  starred,
  onSelect,
  onToggle,
  onStar,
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
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
  onStar: (path: string) => void;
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
          depth={depth}
          onSelect={onSelect}
          onToggle={onToggle}
          onStar={onStar}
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
  depth,
  onSelect,
  onToggle,
  onStar,
  onDropNote,
  onDropCategory,
  onEnsureOpen,
  onContextMenu,
}: {
  node: CatNode;
  selected: string;
  expanded: Record<string, boolean>;
  starred: Set<string>;
  depth: number;
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
  onStar: (path: string) => void;
  onDropNote: (notePath: string, category: string) => void;
  onDropCategory: (from: string, newParent: string) => void;
  onEnsureOpen: (path: string) => void;
  onContextMenu: (node: CatNode, open: boolean, event: MouseEvent) => void;
}) {
  const open = expanded[node.path] ?? depth < 1;
  const hasKids = node.children.length > 0;
  const isStarred = starred.has(node.path);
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
        style={{ paddingLeft: 8 + depth * 14 }}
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
          className="chevron"
          draggable={false}
          aria-label={open ? t("fold") : t("unfold")}
          onClick={(e) => {
            e.stopPropagation();
            if (hasKids) onToggle(node.path);
          }}
        >
          {hasKids ? (open ? "▾" : "▸") : "·"}
        </button>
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
      {hasKids && open && (
        <FolderTree
          nodes={node.children}
          selected={selected}
          expanded={expanded}
          starred={starred}
          onSelect={onSelect}
          onToggle={onToggle}
          onStar={onStar}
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
