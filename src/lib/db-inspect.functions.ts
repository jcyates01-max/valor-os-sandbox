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
        const range = res.headers.get("content-range"); // e.g. "0-0/123" or "*/0"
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
