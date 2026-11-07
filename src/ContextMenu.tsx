import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ContextItem =
  | { kind: "label"; label: string }
  | { kind: "sep" }
  | {
      kind: "item";
      label: string;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    };

export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: ContextItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const itemsRef = useRef(items);
  const cursorRef = useRef(0);
  itemsRef.current = items;
  const [pos, setPos] = useState({ x, y });
  const actionable = items.flatMap((item, index) =>
    item.kind === "item" && !item.disabled ? [index] : [],
  );
  const [cursor, setCursor] = useState(actionable[0] ?? 0);
  cursorRef.current = cursor;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    let nx = x;
    let ny = y;
    if (nx + rect.width > window.innerWidth - pad) {
      nx = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (ny + rect.height > window.innerHeight - pad) {
      ny = Math.max(pad, window.innerHeight - rect.height - pad);
    }
    setPos((prev) => (prev.x === nx && prev.y === ny ? prev : { x: nx, y: ny }));
    el.focus({ preventScroll: true });
  }, [x, y, items]);

  useEffect(() => {
    const first = items.findIndex((item) => item.kind === "item" && !item.disabled);
    setCursor(first < 0 ? 0 : first);
  }, [x, y, items]);

  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const current = itemsRef.current;
      const choices = current.flatMap((item, index) =>
        item.kind === "item" && !item.disabled ? [index] : [],
      );
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (!choices.length) return;
      const at = Math.max(0, choices.indexOf(cursorRef.current));
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCursor(choices[(at + 1) % choices.length]);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setCursor(choices[(at - 1 + choices.length) % choices.length]);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const item = current[cursorRef.current];
        if (item?.kind === "item" && !item.disabled) {
          onClose();
          item.onSelect();
        }
      }
    }
    function onPointer(e: MouseEvent) {
      if (e.button === 2) return;
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function onScroll(e: Event) {
      const target = e.target;
      if (target instanceof Node && ref.current?.contains(target)) return;
      onClose();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      className="ctx-menu"
      role="menu"
      tabIndex={-1}
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, index) => {
        if (item.kind === "label") {
          return (
            <div key={`l-${index}`} className="ctx-label" title={item.label}>
              {item.label}
            </div>
          );
        }
        if (item.kind === "sep") {
          return <div key={`s-${index}`} className="ctx-sep" role="separator" />;
        }
        const hot = index === cursor;
        return (
          <button
            key={`i-${index}`}
            type="button"
            role="menuitem"
            data-idx={index}
            className={`ctx-item${item.danger ? " danger" : ""}${hot ? " active" : ""}`}
            disabled={item.disabled}
            onMouseEnter={() => {
              if (!item.disabled) setCursor(index);
            }}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
