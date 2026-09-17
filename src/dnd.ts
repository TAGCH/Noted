export type DragItem = { type: "note" | "category"; path: string };

let current: DragItem | null = null;

export function beginDrag(item: DragItem, e: { dataTransfer: DataTransfer }) {
  current = item;
  const payload = JSON.stringify(item);
  e.dataTransfer.setData("text/plain", payload);
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.dropEffect = "move";
}

export function readDrag(e?: { dataTransfer: DataTransfer }): DragItem | null {
  if (current) return current;
  const raw = e?.dataTransfer.getData("text/plain") ?? "";
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DragItem;
  } catch {
    return null;
  }
}

export function endDrag() {
  current = null;
}

export function isInvalidCategoryDrop(from: string, dest: string) {
  return dest === from || dest.startsWith(`${from}/`);
}
