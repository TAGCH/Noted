import type { Category } from "./types";

export type CatNode = {
  name: string;
  path: string;
  count: number;
  children: CatNode[];
};

export function buildCategoryTree(categories: Category[]): CatNode[] {
  const root: CatNode[] = [];
  for (const cat of categories) {
    const parts = cat.name.split("/").filter(Boolean);
    let level = root;
    let acc = "";
    parts.forEach((part, index) => {
      acc = acc ? `${acc}/${part}` : part;
      let node = level.find((n) => n.path === acc);
      if (!node) {
        node = { name: part, path: acc, count: 0, children: [] };
        level.push(node);
      }
      if (index === parts.length - 1) {
        node.count = cat.count;
      }
      level = node.children;
    });
  }
  rollup(root);
  return root;
}

function rollup(nodes: CatNode[]): number {
  let total = 0;
  for (const node of nodes) {
    const childTotal = rollup(node.children);
    node.count += childTotal;
    total += node.count;
  }
  return total;
}

export function inCategory(noteCategory: string, selected: string): boolean {
  return noteCategory === selected || noteCategory.startsWith(`${selected}/`);
}
