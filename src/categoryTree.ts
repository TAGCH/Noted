import type { Category } from "./types";

export type CatNode = {
  name: string;
  path: string;
  count: number;
  children: CatNode[];
};

export function buildCategoryTree(
  categories: Category[],
  starred: string[] = [],
  locale = "th",
): CatNode[] {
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
  sortStarred(root, new Set(starred), locale);
  return root;
}

function sortStarred(nodes: CatNode[], starred: Set<string>, locale: string) {
  nodes.sort((a, b) => {
    const as = starred.has(a.path) ? 0 : 1;
    const bs = starred.has(b.path) ? 0 : 1;
    if (as !== bs) return as - bs;
    return a.name.localeCompare(b.name, locale);
  });
  for (const node of nodes) sortStarred(node.children, starred, locale);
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
