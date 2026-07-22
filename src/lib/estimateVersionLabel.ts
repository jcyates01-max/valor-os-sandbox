import { supabase } from "@/integrations/supabase/client";

export function parseMajor(name: string | null | undefined): number {
  if (!name) return 1;
  const m = name.match(/\sV(\d+)(?:\.\d+)?(?=\s|$)/);
  return m ? Number(m[1]) || 1 : 1;
}

export async function estimateVersionLabel(
  estimateId: string,
  jobId: string,
  estimateName: string | null,
): Promise<string> {
  const major = parseMajor(estimateName);
  const { data } = await supabase
    .from("jobs")
    .select("id, created_at")
    .eq("estimate_id", estimateId)
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as Array<{ id: string }>;
  const idx = rows.findIndex((r) => r.id === jobId);
  if (idx <= 0) return `V${major}`;
  return `V${major}.${idx}`;
}
