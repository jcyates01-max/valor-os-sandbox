import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { EstimateStatusBadge } from "@/components/valor/EstimateStatusBadge";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export type EstimateOption = {
  id: string;
  name: string | null;
  job_type: string | null;
  status: string | null;
  created_at: string | null;
};

export type VersionOption = {
  jobId: string;
  estimateId: string;
  createdAt: string;
  isCurrent: boolean;
  grandTotal: number;
  label: string;
};

export type EstimateGroup = {
  estimate: EstimateOption;
  versions: VersionOption[]; // newest first
  currentVersion: VersionOption | null;
  nextVersionLabel: string;
};

export type EstimateVersionSelection = {
  estimateId: string;
  jobId: string;
  isCurrent: boolean;
  versionLabel: string;
  nextVersionLabel: string;
};

function parseMajorFromName(name: string | null): number {
  if (!name) return 1;
  const m = name.match(/\sV(\d+)(?:\.\d+)?(?=\s|$)/);
  if (m) return Number(m[1]) || 1;
  return 1;
}

function computeNextVersionLabel(currentLabel: string): string {
  const m = currentLabel.match(/^V(\d+)(?:\.(\d+))?$/);
  if (!m) return `${currentLabel}.1`;
  const major = Number(m[1]);
  const minor = Number(m[2] ?? 0);
  return `V${major}.${minor + 1}`;
}

/**
 * Reusable estimate + version picker.
 * Groups a customer's estimates and lists each estimate's versions beneath
 * (newest first) with a "Current" badge and grand total. Selecting a version
 * previews THAT version's read-only internal view via a search-scoped iframe.
 */
export function EstimatePicker({
  customerId,
  selection,
  onSelect,
  previewHeight = 700,
}: {
  customerId: string;
  selection: EstimateVersionSelection | null;
  onSelect: (sel: EstimateVersionSelection) => void;
  previewHeight?: number;
}) {
  const [groups, setGroups] = useState<EstimateGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const estRes = await supabase
        .from("estimates")
        .select("id, name, job_type, status, created_at")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (estRes.error) {
        setError(estRes.error.message);
        setGroups([]);
        return;
      }
      const ests = (estRes.data ?? []) as EstimateOption[];
      if (ests.length === 0) {
        setGroups([]);
        return;
      }
      const estIds = ests.map((e) => e.id);
      const jobsRes = await supabase
        .from("jobs")
        .select("id, estimate_id, created_at, is_current_version")
        .in("estimate_id", estIds)
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (jobsRes.error) {
        setError(jobsRes.error.message);
        setGroups([]);
        return;
      }
      const jobRows = (jobsRes.data ?? []) as Array<{
        id: string;
        estimate_id: string;
        created_at: string;
        is_current_version: boolean;
      }>;

      // Sum line_totals per job.
      const totals = new Map<string, number>();
      if (jobRows.length > 0) {
        const jobIds = jobRows.map((j) => j.id);
        const liRes = await supabase
          .from("line_items")
          .select("job_id, line_total")
          .in("job_id", jobIds);
        if (!liRes.error && liRes.data) {
          for (const r of liRes.data as Array<{ job_id: string; line_total: number | null }>) {
            totals.set(r.job_id, (totals.get(r.job_id) ?? 0) + (Number(r.line_total) || 0));
          }
        }
      }

      // Group jobs by estimate + build labels (chronological order).
      const byEstimate = new Map<string, typeof jobRows>();
      for (const j of jobRows) {
        if (!byEstimate.has(j.estimate_id)) byEstimate.set(j.estimate_id, []);
        byEstimate.get(j.estimate_id)!.push(j);
      }

      const built: EstimateGroup[] = ests.map((est) => {
        const rows = byEstimate.get(est.id) ?? [];
        const major = parseMajorFromName(est.name);
        const chronological: VersionOption[] = rows.map((j, idx) => ({
          jobId: j.id,
          estimateId: est.id,
          createdAt: j.created_at,
          isCurrent: j.is_current_version,
          grandTotal: totals.get(j.id) ?? 0,
          label: idx === 0 ? `V${major}` : `V${major}.${idx}`,
        }));
        const current = chronological.find((v) => v.isCurrent) ?? null;
        const nextLabel = computeNextVersionLabel(current?.label ?? chronological[0]?.label ?? `V${major}`);
        // Newest-first for display.
        const versions = [...chronological].reverse();
        return { estimate: est, versions, currentVersion: current, nextVersionLabel: nextLabel };
      });
      if (cancelled) return;
      setGroups(built);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  const selectedVersion = useMemo(() => {
    if (!selection || !groups) return null;
    for (const g of groups) {
      const v = g.versions.find((x) => x.jobId === selection.jobId);
      if (v) return { group: g, version: v };
    }
    return null;
  }, [selection, groups]);

  const approvedGroups = useMemo(
    () =>
      (groups ?? []).filter(
        (g) => String(g.estimate.status ?? "").toLowerCase() === "approved",
      ),
    [groups],
  );
  const hasApproved = approvedGroups.length > 0;
  const [showAll, setShowAll] = useState(false);
  const effectiveShowAll = showAll || !hasApproved;
  const visibleGroups = effectiveShowAll ? groups ?? [] : approvedGroups;

  return (
    <section className="space-y-5">
      {error && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[12px] text-destructive">
          {error}
        </p>
      )}
      {groups === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : groups.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          This customer has no estimates yet.
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] text-muted-foreground">
              {hasApproved ? (
                effectiveShowAll ? (
                  <>Showing all estimates.</>
                ) : (
                  <>Showing approved estimates only.</>
                )
              ) : (
                <>No approved estimates yet — showing all.</>
              )}
            </p>
            {hasApproved && (
              <label className="inline-flex items-center gap-2 text-[12px] text-[#111]">
                <input
                  type="checkbox"
                  checked={showAll}
                  onChange={(e) => setShowAll(e.target.checked)}
                  className="h-3.5 w-3.5"
                />
                Show all estimates
              </label>
            )}
          </div>
          <div className="space-y-4">
            {visibleGroups.map((g) => (
              <div key={g.estimate.id} className="rounded-md border border-border bg-card overflow-hidden">
                <div className="flex items-center gap-3 border-b border-border bg-muted/40 px-4 py-2.5">
                  <span className="flex-1 truncate text-[13px] font-semibold text-[#111]">
                    {g.estimate.name ?? "Untitled estimate"}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{g.estimate.job_type ?? "—"}</span>
                  <EstimateStatusBadge status={g.estimate.status} />
                </div>
                {g.versions.length === 0 ? (
                  <p className="px-4 py-3 text-[12px] text-muted-foreground">No versions yet.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {g.versions.map((v) => {
                      const selected = selection?.jobId === v.jobId;
                      const created = new Date(v.createdAt).toLocaleDateString();
                      return (
                        <li key={v.jobId}>
                          <button
                            type="button"
                            onClick={() =>
                              onSelect({
                                estimateId: v.estimateId,
                                jobId: v.jobId,
                                isCurrent: v.isCurrent,
                                versionLabel: v.label,
                                nextVersionLabel: g.nextVersionLabel,
                              })
                            }
                            className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                              selected ? "bg-[rgba(4,188,188,0.10)]" : "hover:bg-muted/40"
                            }`}
                          >
                            <span
                              className={`inline-flex h-4 w-4 items-center justify-center rounded-full border ${
                                selected ? "border-[#04bcbc] bg-[#04bcbc]" : "border-border"
                              }`}
                              aria-hidden
                            >
                              {selected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                            </span>
                            <span className="text-[13px] font-semibold text-[#111] w-14">{v.label}</span>
                            {v.isCurrent && (
                              <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                                Current
                              </span>
                            )}
                            <span className="flex-1 truncate text-[12px] text-muted-foreground">{created}</span>
                            <span className="tabular-nums text-[12px] font-semibold text-[#111]">
                              {usd.format(v.grandTotal)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {selectedVersion && (
            <div className="rounded-md border border-border overflow-hidden bg-white">
              <iframe
                key={selectedVersion.version.jobId}
                title="Estimate version preview"
                src={
                  selectedVersion.version.isCurrent
                    ? `/estimates/${selectedVersion.group.estimate.id}`
                    : `/estimates/${selectedVersion.group.estimate.id}?job=${selectedVersion.version.jobId}`
                }
                className="w-full"
                style={{ height: `${previewHeight}px`, border: "0" }}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
