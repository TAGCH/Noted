import type { Grant, Shares } from "./types";

/** โน้ตหรือหมวดเหนือขึ้นไปทั้งหมด: "a/b/c.md" -> ["a", "a/b"] */
function parents(path: string): string[] {
  const parts = path.split("/");
  return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join("/"));
}

/** สิทธิ์ที่ได้มาจากหมวดด้านบน: รหัสบัญชี -> หมวดที่ให้สิทธิ์กับสิทธิ์รวม (กติกาเดียวกับ grant_for ใน space.rs) */
export function inheritedGrants(path: string, shares: Shares): Map<string, { from: string; grant: Grant }> {
  const out = new Map<string, { from: string; grant: Grant }>();
  for (const from of parents(path)) {
    for (const [id, grant] of Object.entries(shares[from] ?? {})) {
      const prev = out.get(id);
      out.set(id, {
        from: prev ? `${prev.from}, ${from}` : from,
        grant: {
          edit: grant.edit || Boolean(prev?.grant.edit),
          export: grant.export || Boolean(prev?.grant.export),
        },
      });
    }
  }
  return out;
}

/** จำนวนคนที่เข้าถึงได้ รวมที่ได้สิทธิ์จากหมวดด้านบน */
export function sharedCount(path: string, shares: Shares): number {
  return new Set([...Object.keys(shares[path] ?? {}), ...inheritedGrants(path, shares).keys()]).size;
}
