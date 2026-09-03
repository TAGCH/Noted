import type { CatNode } from "./categoryTree";

export function FolderTree({
  nodes,
  selected,
  expanded,
  onSelect,
  onToggle,
  depth = 0,
}: {
  nodes: CatNode[];
  selected: string;
  expanded: Record<string, boolean>;
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
  depth?: number;
}) {
  return (
    <>
      {nodes.map((node) => {
        const open = expanded[node.path] ?? depth < 1;
        const hasKids = node.children.length > 0;
        return (
          <div key={node.path}>
            <div
              className={`tree-row ${selected === node.path ? "active" : ""}`}
              style={{ paddingLeft: 8 + depth * 14 }}
            >
              <button
                type="button"
                className="chevron"
                aria-label={open ? "พับ" : "ขยาย"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (hasKids) onToggle(node.path);
                }}
              >
                {hasKids ? (open ? "▾" : "▸") : "·"}
              </button>
              <button type="button" className="cat-label" onClick={() => onSelect(node.path)}>
                <span>{node.name}</span>
                <small>{node.count}</small>
              </button>
            </div>
            {hasKids && open && (
              <FolderTree
                nodes={node.children}
                selected={selected}
                expanded={expanded}
                onSelect={onSelect}
                onToggle={onToggle}
                depth={depth + 1}
              />
            )}
          </div>
        );
      })}
    </>
  );
}
