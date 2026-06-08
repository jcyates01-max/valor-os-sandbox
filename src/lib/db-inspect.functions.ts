import { createServerFn } from "@tanstack/react-start";

export type TableInfo = { name: string; count: number | null; error?: string };

export const listTables = createServerFn({ method: "GET" }).handler(async () => {
  const url = process.env.SUPABASE_URL!;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
  if (!url || !key) {
    return { tables: [] as TableInfo[], error: "Supabase env vars missing" };
  }

  const base = `${url}/rest/v1/`;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };

  // PostgREST root returns an OpenAPI document listing all exposed tables.
  const rootRes = await fetch(base, { headers });
  if (!rootRes.ok) {
    return { tables: [] as TableInfo[], error: `Root fetch failed: ${rootRes.status} ${rootRes.statusText}` };
  }
  const spec = (await rootRes.json()) as { definitions?: Record<string, unknown>; paths?: Record<string, unknown> };
  const names = Object.keys(spec.definitions ?? {}).sort();

  const tables: TableInfo[] = await Promise.all(
    names.map(async (name) => {
      try {
        const res = await fetch(`${base}${encodeURIComponent(name)}?select=*`, {
          method: "HEAD",
          headers: { ...headers, Prefer: "count=exact", Range: "0-0" },
        });
        if (!res.ok) {
          return { name, count: null, error: `${res.status}` };
        }
        const range = res.headers.get("content-range"); // "0-0/123" or "*/123"
        const total = range?.split("/")[1];
        const count = total && total !== "*" ? Number(total) : null;
        return { name, count };
      } catch (e) {
        return { name, count: null, error: e instanceof Error ? e.message : "error" };
      }
    }),
  );

  return { tables, error: null as string | null };
});
