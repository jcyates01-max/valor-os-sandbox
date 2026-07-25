import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCreateEstimate } from "./-create-estimate/context";
import { sortSections } from "@/lib/section-order";
import { recomputeLines } from "@/lib/recompute";
import { ensureEditableJob } from "@/lib/ensureEditableJob";
import { ownsSessionJob } from "@/lib/editSession";

/** Target version for a write, plus id mappers for a just-made fork. */
type Writable = {
  jid: string;
  lid: (id: string) => string;
  cid: (id: string) => string;
};


import { FormulaNumberInput } from "@/components/valor/FormulaNumberInput";
import { Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";





export const Route = createFileRoute("/estimates/create/review")({
  component: ReviewStep,
});

import { DEFAULT_JOB_TYPE, getJobPath, type JobType } from "@/lib/job-type";

type LineRow = {
  id: string;
  section: string;
  sort_order: number;
  description: string;
  display_label: string | null;
  quantity: number;
  unit: string;
  unit_cost: number;
  margin_pct: number;
  line_total: number;
  calc_reference: string | null;
  is_overridden: boolean;
  computed_quantity: number | null;
  computed_unit_cost: number | null;
  computed_margin_pct: number | null;
  line_source: "computed" | "manual";
  show_price: boolean;
  show_cost: boolean;
  extra_details: string | null;
};

type DisplayMode = "price" | "cost" | "hidden";
function displayModeOf(r: { show_price: boolean | null; show_cost: boolean | null }): DisplayMode {
  if (r.show_cost) return "cost";
  if (r.show_price) return "price";
  return "hidden";
}

const DISCRETE_UNITS = new Set(["stick", "sheet", "count", "box", "each"]);

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
function computeLineTotal(q: number, uc: number, mp: number) {
  return round2(q * uc * (1 + mp));
}




function fmtMoney(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function fmtPct(n: number | null | undefined) {
  if (n == null) return "—";
  return `${Math.round(n * 100)}%`;
}

function ExtraDetailsEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (v: string) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div className="space-y-2">
      <textarea
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={2}
        placeholder="Extra details for this line…"
        className="w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[13px] italic"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void onSave(value)}
          className="rounded-[4px] border border-[#04bcbc] bg-[#04bcbc] px-2 py-1 text-[11px] font-sans font-semibold uppercase tracking-[0.5px] text-white hover:opacity-90"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[4px] border border-[var(--brand-border)] bg-white px-2 py-1 text-[11px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111]"
        >
          Cancel
        </button>
        {initial && (
          <button
            type="button"
            onClick={() => void onSave("")}
            className="ml-auto text-[11px] font-sans uppercase tracking-[0.5px] text-[var(--brand-muted)] underline-offset-2 hover:text-[#d64545] hover:underline"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

function ReviewStep() {
  const { estimateId, setEstimateId, registerSaver, setForkBanner } = useCreateEstimate();

  useEffect(() => {
    if (estimateId) return;
    if (typeof window === "undefined") return;
    const id = new URL(window.location.href).searchParams.get("id");
    if (id) setEstimateId(id);
  }, [estimateId, setEstimateId]);

  const [loaded, setLoaded] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const jobIdRef = useRef<string | null>(null);
  useEffect(() => {
    jobIdRef.current = jobId;
  }, [jobId]);

  const [jobType, setJobType] = useState<JobType>(DEFAULT_JOB_TYPE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<LineRow[]>([]);
  const [userCategories, setUserCategories] = useState<{ id: string; name: string }[]>([]);
  const [pendingCatDelete, setPendingCatDelete] = useState<{ id: string; name: string; count: number } | null>(null);
  const [deletingCat, setDeletingCat] = useState(false);

  // Saver: no-op true so Save & exit just navigates back
  useEffect(() => {
    registerSaver(async () => true);
    return () => registerSaver(null);
  }, [registerSaver]);

  const loadLines = useCallback(async (jid: string) => {
    const { data, error: e } = await supabase
      .from("line_items")
      .select(
        "id, section, sort_order, description, display_label, quantity, unit, unit_cost, margin_pct, line_total, calc_reference, is_overridden, computed_quantity, computed_unit_cost, computed_margin_pct, line_source, show_price, show_cost, extra_details",
      )
      .eq("job_id", jid)
      .order("section")
      .order("sort_order");
    if (e) throw new Error("line_items read failed: " + e.message);
    setLines((data ?? []) as LineRow[]);
  }, []);


  const compute = useCallback(async () => {
    if (!estimateId) return;
    setBusy(true);
    setError(null);
    try {
      const { data: est, error: estErr } = await supabase
        .from("estimates")
        .select("job_type")
        .eq("id", estimateId)
        .maybeSingle();
      if (estErr) throw new Error(estErr.message);
      const jt = ((est?.job_type as JobType) ?? DEFAULT_JOB_TYPE);
      setJobType(jt);

      // Copy-on-write: arriving at Review is not itself a change. If nothing
      // in this session touched the estimate, show the current version as-is
      // (no recompute, no fork). Once the session owns a version — because an
      // earlier step changed something — recompute lands on that version.
      const { data: curJob, error: curErr } = await supabase
        .from("jobs")
        .select("id")
        .eq("estimate_id", estimateId)
        .eq("is_current_version", true)
        .maybeSingle();
      if (curErr) throw new Error(curErr.message);
      if (!curJob) throw new Error("No current job version found.");
      const sessionOwns = ownsSessionJob(estimateId, (curJob as { id: string }).id);

      let jid = (curJob as { id: string }).id;
      if (sessionOwns) {
        const editable = await ensureEditableJob(estimateId);
        if (editable.forked && editable.banner) setForkBanner(editable.banner);
        jid = editable.jobId;
      }
      setJobId(jid);


      // Load user-defined categories for this job (blank/remodel/other paths)
      const { data: catRows } = await supabase
        .from("job_categories")
        .select("id, name")
        .eq("job_id", jid);
      setUserCategories(((catRows ?? []) as { id: string; name: string }[]));

      if (sessionOwns) await recomputeLines(jid);
      await loadLines(jid);
    } catch (e) {
      const err = e as { message?: string };
      setError(err.message ?? "Compute failed");
    } finally {
      setBusy(false);
      setLoaded(true);
    }
  }, [estimateId, loadLines]);


  // Auto-compute on arrival
  const didAutoRef = useRef(false);
  useEffect(() => {
    if (!estimateId) {
      setLoaded(true);
      return;
    }
    if (didAutoRef.current) return;
    didAutoRef.current = true;
    void compute();
  }, [estimateId, compute]);

  const grouped = useMemo(() => {
    const map = new Map<string, LineRow[]>();
    for (const r of lines) {
      const k = r.section || "other";
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.sort_order - b.sort_order);
    const entries: Array<[string, LineRow[]]> = Array.from(map.entries());
    return sortSections<LineRow[]>(entries);
  }, [lines]);


  const grandTotal = useMemo(
    () => lines.reduce((s, r) => s + (Number(r.line_total) || 0), 0),
    [lines],
  );
  const animatedTotal = useCountUp(grandTotal, 750);

  // Copy-on-write: the first actual edit made on Review forks a new minor and
  // re-points local row ids at the clone's rows.
  const forkInFlight = useRef<Promise<Writable> | null>(null);
  const ensureWritableJob = useCallback(async (): Promise<Writable> => {
    const jid = jobIdRef.current;
    if (!estimateId || !jid) {
      return { jid: jid ?? "", lid: (id: string) => id, cid: (id: string) => id };
    }
    if (forkInFlight.current) return forkInFlight.current;
    const p = (async (): Promise<Writable> => {
      const editable = await ensureEditableJob(estimateId);
      const map = editable.forked ? (editable.idMap ?? {}) : {};
      const lid = (id: string) => map.line_items?.[id] ?? id;
      const cid = (id: string) => map.job_categories?.[id] ?? id;
      if (editable.forked) {
        if (editable.banner) setForkBanner(editable.banner);
        jobIdRef.current = editable.jobId;
        setJobId(editable.jobId);
        setLines((prev) => prev.map((r) => ({ ...r, id: lid(r.id) })));
        setUserCategories((prev) => prev.map((c) => ({ ...c, id: cid(c.id) })));
      }
      return { jid: editable.jobId, lid, cid };
    })();
    forkInFlight.current = p;
    try {
      return await p;
    } finally {
      forkInFlight.current = null;
    }
  }, [estimateId, setForkBanner]);

  const commitEdit = useCallback(
    async (row: LineRow, field: "quantity" | "unit_cost" | "margin_pct", next: number | null) => {
      const v = next == null ? 0 : Number(next);
      const q = field === "quantity" ? v : Number(row.quantity) || 0;
      const uc = field === "unit_cost" ? v : Number(row.unit_cost) || 0;
      const mp = field === "margin_pct" ? v : Number(row.margin_pct) || 0;
      const lt = computeLineTotal(q, uc, mp);
      const { lid } = await ensureWritableJob();
      const id = lid(row.id);
      setLines((prev) =>
        prev.map((r) =>
          r.id === id ? { ...r, [field]: v, line_total: lt, is_overridden: true } : r,
        ),
      );
      const patch: Record<string, number | boolean> = {
        [field]: v,
        line_total: lt,
        is_overridden: true,
      };
      const { error: uErr } = await supabase
        .from("line_items")
        .update(patch)
        .eq("id", id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [ensureWritableJob],
  );

  const resetRow = useCallback(async (row: LineRow) => {
    const q = Number(row.computed_quantity ?? row.quantity) || 0;
    const uc = Number(row.computed_unit_cost ?? row.unit_cost) || 0;
    const mp = Number(row.computed_margin_pct ?? row.margin_pct) || 0;
    const lt = computeLineTotal(q, uc, mp);
    const { lid } = await ensureWritableJob();
    const id = lid(row.id);
    setLines((prev) =>
      prev.map((r) =>
        r.id === id
          ? { ...r, quantity: q, unit_cost: uc, margin_pct: mp, line_total: lt, is_overridden: false }
          : r,
      ),
    );
    const { error: uErr } = await supabase
      .from("line_items")
      .update({
        quantity: q,
        unit_cost: uc,
        margin_pct: mp,
        line_total: lt,
        is_overridden: false,
      })
      .eq("id", id);
    if (uErr) setError("Reset failed: " + uErr.message);
  }, [ensureWritableJob]);

  const commitText = useCallback(
    async (row: LineRow, field: "description" | "unit", value: string) => {
      const { lid } = await ensureWritableJob();
      const id = lid(row.id);
      setLines((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ [field]: value })
        .eq("id", id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [ensureWritableJob],
  );

  const commitLabel = useCallback(
    async (row: LineRow, value: string) => {
      const trimmed = value.trim();
      const next = trimmed.length ? trimmed : null;
      if ((row.display_label ?? null) === next) return;
      const { lid } = await ensureWritableJob();
      const id = lid(row.id);
      setLines((prev) => prev.map((r) => (r.id === id ? { ...r, display_label: next } : r)));
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ display_label: next })
        .eq("id", id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [ensureWritableJob],
  );

  const [extraEditing, setExtraEditing] = useState<Record<string, boolean>>({});
  const commitExtraDetails = useCallback(
    async (row: LineRow, value: string) => {
      const trimmed = value.replace(/\s+$/g, "");
      const next = trimmed.length ? trimmed : null;
      if ((row.extra_details ?? null) === next) return;
      const { lid } = await ensureWritableJob();
      const id = lid(row.id);
      setLines((prev) => prev.map((r) => (r.id === id ? { ...r, extra_details: next } : r)));
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ extra_details: next })
        .eq("id", id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [ensureWritableJob],
  );

  const addManualLine = useCallback(
    async (section: string, sortOrder: number) => {
      if (!jobIdRef.current) return;
      const { jid } = await ensureWritableJob();
      const payload = {
        job_id: jid,
        section,
        sort_order: sortOrder,
        line_source: "manual" as const,
        is_overridden: false,
        description: "New line",
        unit: "each",
        quantity: 1,
        unit_cost: 0,
        margin_pct: 0,
        line_total: 0,
        calc_reference: null,
      };
      const { data, error: iErr } = await supabase
        .from("line_items")
        .insert(payload)
        .select(
          "id, section, sort_order, description, display_label, quantity, unit, unit_cost, margin_pct, line_total, calc_reference, is_overridden, computed_quantity, computed_unit_cost, computed_margin_pct, line_source, show_price, show_cost, extra_details",
        )
        .single();
      if (iErr) {
        setError("Add line failed: " + iErr.message);
        return;
      }
      setLines((prev) => [...prev, data as LineRow]);
    },
    [ensureWritableJob],
  );

  const deleteRow = useCallback(async (row: LineRow) => {
    const { lid } = await ensureWritableJob();
    const id = lid(row.id);
    let prevLines: LineRow[] = [];
    setLines((prev) => {
      prevLines = prev;
      return prev.filter((r) => r.id !== id);
    });
    const { error: dErr } = await supabase.from("line_items").delete().eq("id", id);
    if (dErr) {
      setError("Delete failed: " + dErr.message);
      setLines(prevLines);
    }
  }, [ensureWritableJob]);

  const setDisplayMode = useCallback(
    async (row: LineRow, mode: DisplayMode) => {
      const show_price = mode === "price";
      const show_cost = mode === "cost";
      const { lid } = await ensureWritableJob();
      const id = lid(row.id);
      setLines((prev) => prev.map((r) => (r.id === id ? { ...r, show_price, show_cost } : r)));
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ show_price, show_cost })
        .eq("id", id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [ensureWritableJob],
  );

  const bulkSetDisplayMode = useCallback(
    async (mode: "price" | "cost") => {
      if (!jobIdRef.current) return;
      const { jid } = await ensureWritableJob();
      const show_price = mode === "price";
      const show_cost = mode === "cost";
      setLines((prev) => prev.map((r) => ({ ...r, show_price, show_cost })));
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ show_price, show_cost })
        .eq("job_id", jid);
      if (uErr) setError("Bulk update failed: " + uErr.message);
    },
    [ensureWritableJob],
  );

  const userCategoryByName = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    for (const c of userCategories) m.set(c.name, c);
    return m;
  }, [userCategories]);

  const isRemodelOrOther = jobType === "Remodel" || jobType === "Other";

  const confirmDeleteCategory = useCallback(async () => {
    if (!pendingCatDelete || !jobIdRef.current) return;
    setDeletingCat(true);
    try {
      const { name, id: catId } = pendingCatDelete;
      const { jid, cid } = await ensureWritableJob();
      const id = cid(catId);
      const { error: liErr } = await supabase
        .from("line_items")
        .delete()
        .eq("job_id", jid)
        .eq("section", name);
      if (liErr) throw new Error("Line delete failed: " + liErr.message);

      if (isRemodelOrOther) {
        const { error: lbErr } = await supabase
          .from("job_labor")
          .delete()
          .eq("job_id", jid)
          .eq("label", name);
        if (lbErr) throw new Error("Labor delete failed: " + lbErr.message);
      }

      const { error: cErr } = await supabase
        .from("job_categories")
        .delete()
        .eq("id", id);
      if (cErr) throw new Error("Category delete failed: " + cErr.message);

      setLines((prev) => prev.filter((r) => r.section !== name));
      setUserCategories((prev) => prev.filter((c) => c.id !== id));
      setPendingCatDelete(null);
    } catch (e) {
      const err = e as { message?: string };
      setError(err.message ?? "Delete failed");
    } finally {
      setDeletingCat(false);
    }
  }, [pendingCatDelete, ensureWritableJob, isRemodelOrOther]);





  if (!estimateId) {
    return (
      <section className="mx-auto max-w-2xl rounded-[6px] border border-[var(--brand-border)] bg-white p-10 text-center shadow-[var(--shadow-card)]">
        <h1 className="font-display font-bold text-[28px] text-[#111]">Review</h1>
        <p className="mt-3 text-[14px] text-[var(--brand-muted)]">
          Finish Setup first to review pricing.
        </p>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="font-display font-bold text-[28px] text-[#111]">Review</h1>
          <p className="text-[14px] text-[var(--brand-muted)]">
            {getJobPath(jobType) === "hdpe_composite"
              ? "HDPE cabinetry — flat per-LF pricing, plus backsplash if configured."
              : getJobPath(jobType) === "blank"
              ? "No structured takeoff for this project type — totals come from custom line items and shared sections."
              : "Computed materials from Details inputs. Recompute after any change."}
          </p>
        </div>
        <button
          type="button"
          onClick={compute}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-[4px] border-[1.5px] border-[#04bcbc] bg-transparent px-[20px] py-[11px] text-[13px] font-sans font-semibold uppercase tracking-[0.5px] text-[#111] hover:bg-[rgba(4,188,188,0.10)] disabled:opacity-50"
        >
          {busy ? "Computing…" : "Recompute"}
        </button>
      </header>

      {error && (
        <div className="rounded-[4px] border border-[#d64545]/40 bg-[#d64545]/10 px-4 py-3 text-[13px] text-[#a52a2a]">
          {error}
        </div>
      )}

      {!loaded ? (
        <div className="text-center text-[var(--brand-muted)] py-10">Loading…</div>
      ) : lines.length === 0 ? (
        <div className="rounded-[6px] border border-[var(--brand-border)] bg-white p-10 text-center shadow-[var(--shadow-card)]">
          <p className="text-[14px] text-[var(--brand-muted)]">
            No line items computed yet. Click Recompute.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-[var(--brand-border)] bg-white px-4 py-3 shadow-[var(--shadow-card)]">
            <span className="text-[11px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)]">
              Customer view — apply to all
            </span>
            <button
              type="button"
              onClick={() => void bulkSetDisplayMode("price")}
              className="rounded-[4px] border border-[var(--brand-border)] px-3 py-1 text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[#111] hover:bg-[rgba(4,188,188,0.10)] hover:border-[#04bcbc]"
            >
              Show all as Price
            </button>
            <button
              type="button"
              onClick={() => void bulkSetDisplayMode("cost")}
              className="rounded-[4px] border border-[var(--brand-border)] px-3 py-1 text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[#111] hover:bg-[rgba(4,188,188,0.10)] hover:border-[#04bcbc]"
            >
              Show all as Cost
            </button>
          </div>

          {grouped.map(([section, rows]) => {
            const subtotal = rows.reduce((s, r) => s + (Number(r.line_total) || 0), 0);
            const sectionCost = rows.reduce(
              (s, r) => s + (Number(r.quantity) || 0) * (Number(r.unit_cost) || 0),
              0,
            );
            const sectionProfit = subtotal - sectionCost;
            return (
              <section
                key={section}
                className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden"
              >
                <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--brand-border)]">
                  <h2 className="font-display font-bold text-[16px] uppercase tracking-[0.06em] text-[#111]">
                    {section === "countertop" ? "Countertops" : section}
                  </h2>

                  {userCategoryByName.has(section) && (
                    <button
                      type="button"
                      onClick={() => {
                        const cat = userCategoryByName.get(section)!;
                        setPendingCatDelete({ id: cat.id, name: cat.name, count: rows.length });
                      }}
                      className="inline-flex items-center gap-1 text-[12px] text-[#a52a2a] hover:text-[#d64545]"
                      aria-label={`Delete category ${section}`}
                      title={`Delete category ${section}`}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete category
                    </button>
                  )}
                </div>
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="bg-black text-white">
                      <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Description
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Qty
                      </th>
                      <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Unit
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Unit cost
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Markup %
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Profit
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Line total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.flatMap((r, idx) => {
                      const isManual = r.line_source === "manual";
                      const isInt = !isManual && DISCRETE_UNITS.has(r.unit);
                      const allowNegUc =
                        isManual || r.calc_reference === "labor:adjustment";
                      const qtyOpts = isInt
                        ? { integer: true, min: 0 }
                        : { min: 0 };
                      const ucOpts = allowNegUc ? {} : { min: 0 };
                      const qNumPL = Number(r.quantity);
                      const ucNumPL = Number(r.unit_cost);
                      const hasCostPL = Number.isFinite(qNumPL) && Number.isFinite(ucNumPL);
                      const profitPL = hasCostPL
                        ? Number(r.line_total) - qNumPL * ucNumPL
                        : null;
                      const overridden = !isManual && !!r.is_overridden;
                      const computedQtyDiffers =
                        overridden &&
                        r.computed_quantity != null &&
                        Number(r.computed_quantity) !== Number(r.quantity);
                      const computedUcDiffers =
                        overridden &&
                        r.computed_unit_cost != null &&
                        Number(r.computed_unit_cost) !== Number(r.unit_cost);

                      const nodes: ReactElement[] = [];

                      nodes.push(
                        <tr
                          key={r.id}
                          className="border-t border-[var(--brand-border)] align-top"
                          style={
                            overridden
                              ? { boxShadow: "inset 3px 0 0 0 #04bcbc" }
                              : isManual
                                ? { boxShadow: "inset 3px 0 0 0 #f4b400" }
                                : undefined
                          }
                        >
                          <td className="px-4 py-2.5">
                            <input
                              key={`lbl-${r.id}-${r.display_label ?? ""}`}
                              type="text"
                              defaultValue={r.display_label ?? ""}
                              placeholder={r.description || "Line name"}
                              aria-label="Line name"
                              onBlur={(e) => void commitLabel(r, e.currentTarget.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") e.currentTarget.blur();
                              }}
                              className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                            />
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              {overridden && (
                                <span className="inline-flex items-center rounded-full border border-[#04bcbc]/40 bg-[rgba(4,188,188,0.10)] px-2 py-0.5 text-[10px] font-sans font-semibold uppercase tracking-[0.5px] text-[#04bcbc]">
                                  Edited
                                </span>
                              )}
                              {isManual && (
                                <span className="inline-flex items-center rounded-full border border-[#f4b400]/40 bg-[rgba(244,180,0,0.10)] px-2 py-0.5 text-[10px] font-sans font-semibold uppercase tracking-[0.5px] text-[#8a6500]">
                                  Manual
                                </span>
                              )}
                              {r.display_label && r.display_label.trim() !== "" && (
                                <button
                                  type="button"
                                  onClick={() => void commitLabel(r, "")}
                                  className="text-[11px] font-sans uppercase tracking-[0.5px] text-[var(--brand-muted)] underline-offset-2 hover:text-[#04bcbc] hover:underline"
                                  title={`Reset to default: ${r.description}`}
                                >
                                  Reset name
                                </button>
                              )}
                              {isManual && (
                                <button
                                  type="button"
                                  onClick={() => void deleteRow(r)}
                                  className="text-[11px] font-sans uppercase tracking-[0.5px] text-[var(--brand-muted)] underline-offset-2 hover:text-[#d64545] hover:underline"
                                >
                                  Remove
                                </button>
                              )}
                              {overridden && !isManual && (
                                <button
                                  type="button"
                                  onClick={() => void resetRow(r)}
                                  className="text-[11px] font-sans uppercase tracking-[0.5px] text-[var(--brand-muted)] underline-offset-2 hover:text-[#04bcbc] hover:underline"
                                >
                                  Reset to computed
                                </button>
                              )}
                            </div>
                            <div className="mt-2 inline-flex overflow-hidden rounded-[4px] border border-[var(--brand-border)]" role="group" aria-label="Customer display">
                              {(["price", "cost", "hidden"] as const).map((m) => {
                                const active = displayModeOf(r) === m;
                                return (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => void setDisplayMode(r, m)}
                                    aria-pressed={active}
                                    className={
                                      "px-2 py-0.5 text-[10px] font-sans font-semibold uppercase tracking-[0.5px] border-r border-[var(--brand-border)] last:border-r-0 " +
                                      (active
                                        ? "bg-[#111] text-white"
                                        : "bg-white text-[var(--brand-muted)] hover:text-[#111]")
                                    }
                                    title={
                                      m === "price"
                                        ? "Customer sees line total"
                                        : m === "cost"
                                          ? "Customer sees quantity × unit cost"
                                          : "Customer sees description only"
                                    }
                                  >
                                    {m === "price" ? "Price" : m === "cost" ? "Cost" : "Hidden"}
                                  </button>
                                );
                              })}
                            </div>
                            {r.extra_details && !extraEditing[r.id] && (
                              <div className="mt-2 whitespace-pre-wrap text-[12px] italic font-light text-[var(--brand-muted)]">
                                {r.extra_details}
                              </div>
                            )}
                            <div className="mt-2">
                              {extraEditing[r.id] ? (
                                <ExtraDetailsEditor
                                  initial={r.extra_details ?? ""}
                                  onCancel={() =>
                                    setExtraEditing((s) => ({ ...s, [r.id]: false }))
                                  }
                                  onSave={async (v) => {
                                    await commitExtraDetails(r, v);
                                    setExtraEditing((s) => ({ ...s, [r.id]: false }));
                                  }}
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExtraEditing((s) => ({ ...s, [r.id]: true }))
                                  }
                                  className="text-[11px] font-sans uppercase tracking-[0.5px] text-[var(--brand-muted)] underline-offset-2 hover:text-[#04bcbc] hover:underline"
                                >
                                  {r.extra_details ? "Edit extra details" : "+ Extra Details"}
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-2 text-right font-mono tabular-nums w-[140px]">
                            <FormulaNumberInput
                              value={Number(r.quantity)}
                              opts={qtyOpts}
                              ariaLabel="Quantity"
                              onCommit={(v) => void commitEdit(r, "quantity", v)}
                            />
                            {computedQtyDiffers && (
                              <div className="mt-1 text-[11px] text-[var(--brand-muted)] text-right">
                                calc: {r.computed_quantity}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--brand-muted)] w-[100px]">
                            {isManual ? (
                              <input
                                type="text"
                                defaultValue={r.unit}
                                aria-label="Unit"
                                onBlur={(e) => {
                                  const v = e.currentTarget.value;
                                  if (v !== r.unit) void commitText(r, "unit", v);
                                }}
                                className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                              />
                            ) : (
                              r.unit
                            )}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums w-[160px]">
                            <FormulaNumberInput
                              value={Number(r.unit_cost)}
                              opts={ucOpts}
                              ariaLabel="Unit cost"
                              onCommit={(v) => void commitEdit(r, "unit_cost", v)}
                            />
                            {computedUcDiffers && (
                              <div className="mt-1 text-[11px] text-[var(--brand-muted)] text-right">
                                calc: {fmtMoney(Number(r.computed_unit_cost))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums w-[120px]">
                            <FormulaNumberInput
                              value={Math.round(Number(r.margin_pct) * 10000) / 100}
                              opts={{ min: 0 }}
                              suffix="%"
                              ariaLabel="Markup %"
                              onCommit={(v) =>
                                void commitEdit(
                                  r,
                                  "margin_pct",
                                  v == null ? 0 : Math.round((v / 100) * 10000) / 10000,
                                )
                              }
                            />
                            {overridden &&
                              r.computed_margin_pct != null &&
                              Number(r.computed_margin_pct) !== Number(r.margin_pct) && (
                                <div className="mt-1 text-[11px] text-[var(--brand-muted)] text-right">
                                  calc: {fmtPct(Number(r.computed_margin_pct))}
                                </div>
                              )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {profitPL == null ? (
                              <span className="text-[var(--brand-muted)]">—</span>
                            ) : (
                              fmtMoney(profitPL)
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            <div className="flex items-center justify-end gap-2">
                              <span>{fmtMoney(r.line_total)}</span>
                              <button
                                type="button"
                                aria-label={`Delete ${r.description}`}
                                title="Delete line"
                                onClick={() => void deleteRow(r)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-transparent text-[var(--brand-muted)] hover:text-[#d64545] hover:border-[#d64545]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>,
                      );

                      const next = rows[idx + 1];
                      if (next) {
                        const midpoint = (r.sort_order + next.sort_order) / 2;
                        nodes.push(
                          <tr key={r.id + "-insert"} className="border-t border-dashed border-[var(--brand-border)]/60">
                            <td colSpan={7} className="px-4 py-1 text-left">
                              <button
                                type="button"
                                onClick={() => void addManualLine(section, midpoint)}
                                className="text-[11px] font-sans uppercase tracking-[0.5px] text-[var(--brand-muted)]/70 hover:text-[#04bcbc]"
                              >
                                + Insert line here
                              </button>
                            </td>
                          </tr>,
                        );
                      }
                      return nodes;
                    })}

                    <tr className="border-t border-[var(--brand-border)]">
                      <td colSpan={7} className="px-4 py-2 text-left">
                        <button
                          type="button"
                          onClick={() => {
                            const maxSort = rows.reduce((m, r) => Math.max(m, r.sort_order), 0);
                            void addManualLine(section, maxSort + 1);
                          }}
                          className="text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[#04bcbc] hover:underline"
                        >
                          + Add line
                        </button>
                      </td>
                    </tr>

                    <tr className="border-t border-[var(--brand-border)] bg-[var(--brand-bg)]">
                      <td colSpan={3} className="px-4 py-2.5 text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] text-[var(--brand-muted)]">
                        Section subtotal
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {fmtMoney(sectionCost)}
                      </td>
                      <td className="px-4 py-2.5" />
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {fmtMoney(sectionProfit)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {fmtMoney(subtotal)}
                      </td>
                    </tr>
                  </tbody>

                </table>
              </section>
            );
          })}

          {/* Grand total — the moment of impact */}
          {(() => {
            const grandCost = lines.reduce(
              (s, r) => s + (Number(r.quantity) || 0) * (Number(r.unit_cost) || 0),
              0,
            );
            const grandLineTotal = lines.reduce((s, r) => s + (Number(r.line_total) || 0), 0);
            const grandProfit = grandLineTotal - grandCost;
            return (
              <section className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden">
                <table className="w-full text-[13px]">
                  <tbody>
                    <tr>
                      <td className="px-4 py-5">
                        <span className="font-sans font-semibold uppercase tracking-[0.08em] text-[13px] text-[var(--brand-muted)]">
                          Grand total
                        </span>
                      </td>
                      <td className="px-4 py-5 w-[140px]" />
                      <td className="px-4 py-5 w-[100px]" />
                      <td className="px-4 py-5 w-[160px] text-right font-mono tabular-nums font-semibold text-[#111]">
                        {fmtMoney(grandCost)}
                      </td>
                      <td className="px-4 py-5 w-[120px]" />
                      <td className="px-4 py-5 text-right font-mono tabular-nums font-semibold text-[#111]">
                        {fmtMoney(grandProfit)}
                      </td>
                      <td
                        className="px-4 py-5 text-right font-display font-bold tabular-nums text-[#04bcbc]"
                        style={{ fontSize: "28px", lineHeight: 1 }}
                      >
                        {fmtMoney(animatedTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </section>
            );
          })()}


        </div>
      )}

      <AlertDialog
        open={pendingCatDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deletingCat) setPendingCatDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete category "{pendingCatDelete?.name ?? ""}" and its {pendingCatDelete?.count ?? 0} line item{(pendingCatDelete?.count ?? 0) === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingCat}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingCat}
              onClick={(ev) => {
                ev.preventDefault();
                void confirmDeleteCategory();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingCat ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------- count-up hook ----------
function useCountUp(target: number, durationMs: number): number {
  const [value, setValue] = useState(0);
  const fromRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  useEffect(() => {
    const from = fromRef.current;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      const v = from + (target - from) * eased;
      setValue(v);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
        rafRef.current = null;
      }
    };
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [target, durationMs]);
  return value;
}
