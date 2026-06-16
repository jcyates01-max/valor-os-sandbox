import { createServerFn } from "@tanstack/react-start";

export type TableInfo = { name: string; count: number | null; error?: string };

const TABLES = [
  "appliance_catalog",
  "brand_markup",
  "cabinetry_catalog",
  "category_markups",
  "countertop_levels",
  "customers",
  "electric_addons",
  "electric_tiers",
  "estimates",
  "gas_tiers",
  "hdpe_job_inputs",
  "job_appliances",
  "job_backsplashes",
  "job_backwalls",
  "job_cabinets",
  "job_columns",
  "job_countertop_selection",
  "job_electric",
  "job_electric_addons",
  "job_gas",
  "job_labor",
  "job_manual_inputs",
  "job_plumbing",
  "job_secondary_finishes",
  "jobs",
  "line_items",
  "material_prices",
  "materials",
  "stone_catalog",
  "takeoff_results",
  "tile_catalog",
  "backsplash_catalog",
] as const;

export const getTableCounts = createServerFn({ method: "GET" }).handler(async () => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return { tables: [] as TableInfo[], error: "Supabase env vars missing" };
  }

  const base = `${url}/rest/v1/`;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };

  const tables: TableInfo[] = await Promise.all(
    TABLES.map(async (name) => {
      try {
        const res = await fetch(`${base}${encodeURIComponent(name)}?select=*`, {
          method: "HEAD",
          headers: { ...headers, Prefer: "count=exact", Range: "0-0" },
        });
        if (!res.ok) {
          return { name, count: null, error: `HTTP ${res.status}` };
        }
        const range = res.headers.get("content-range");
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

export const inspectSchema = createServerFn({ method: "GET" }).handler(async () => {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const pubKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const key = serviceKey || pubKey;
  if (!url || !key) return { error: "missing env", hasService: !!serviceKey };

  const base = `${url}/rest/v1/`;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };

  const out: Record<string, { columns?: string[]; sample?: Record<string,unknown> | null; error?: string }> = {};
  const tables = [
    "line_items",
    "materials",
    "material_prices",
    "category_markups",
    "stone_catalog",
    "tile_catalog",
    "backsplash_catalog",
    "customers",
    "jobs",
    "job_backsplashes",
    "hdpe_job_inputs",
    "cabinetry_catalog",
  ];
  for (const t of tables) {
    try {
      const res = await fetch(`${base}${t}?select=*&limit=1`, { headers });
      if (!res.ok) {
        out[t] = { error: `HTTP ${res.status}: ${await res.text()}` };
        continue;
      }
      const data = (await res.json()) as unknown[];
      if (Array.isArray(data) && data.length > 0) {
        out[t] = { columns: Object.keys(data[0] as object), sample: data[0] as Record<string,unknown> };
      } else {
        out[t] = { columns: [], sample: null };
      }
    } catch (e) {
      out[t] = { error: e instanceof Error ? e.message : "error" };
    }
  }
  return { hasService: !!serviceKey, out };
});
