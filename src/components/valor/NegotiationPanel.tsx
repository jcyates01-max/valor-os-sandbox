import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  effectiveMarkupPct,
  solveMarkupFromTotal,
  solveTotalFromMarkup,
  type NegotiationBucket,
} from "@/lib/contract";
import { cloneEstimateVersion } from "@/lib/cloneEstimateVersion";
import { recomputeLines } from "@/lib/recompute";
import { estimatePdfFilename } from "@/lib/utils";
import { writeContractFees } from "@/lib/contractFees";
import {
  estimateVersionLabel,
  parseMajor,
} from "@/lib/estimateVersionLabel";
import type { ContractRow, ContractType } from "@/components/valor/ContractPanel";




type LineItem = {
  section: string | null;
  quantity: number | null;
  unit_cost: number | null;
  line_total: number | null;
};

type Loaded = {
  totalCost: number;
  currentGrandTotal: number;
  appliancePriceTotal: number;
  applianceCostTotal: number;
  nonApplianceCost: number;
  currentEffectiveMarkup: number | null;
  overridePrefill: string; // whole-percent string, "" when unset
};

function fmtMoney(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function fmtPct(n: number): string {
  return `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
}

async function buildApplyConfirmMsg(
  estimateId: string,
  currentJobId: string,
  overridePctWhole: number,
  projected: number | null,
): Promise<string> {
  const base =
    `Create a new estimate version with a ${overridePctWhole.toFixed(2)}% markup override` +
    (projected != null ? ` (projected ${fmtMoney(projected)})` : "") +
    ` and snapshot its figures onto this contract?`;

  const { data: est, error: estErr } = await supabase
    .from("estimates")
    .select("status, name")
    .eq("id", estimateId)
    .maybeSingle();
  if (estErr) return base;

  const status = String((est?.status as string | null) ?? "").toLowerCase();
  const estName = (est?.name as string | null) ?? null;
  if (status !== "approved") return base;

  const { data: jobs } = await supabase
    .from("jobs")
    .select("id")
    .eq("estimate_id", estimateId)
    .order("created_at", { ascending: true });
  const jobRows = (jobs ?? []) as Array<{ id: string }>;

  const currentLabel = await estimateVersionLabel(estimateId, currentJobId, estName);
  const major = parseMajor(estName);
  const nextIdx = jobRows.length;
  const newLabel = `V${major}.${nextIdx}`;

  return (
    base +
    `\n\n${currentLabel} is the customer-approved version; ${newLabel} will not have been customer-approved. The signed contract will serve as approval of the new figures.`
  );
}

const labelCls =
  "text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] mb-1 block";
const inputCls =
  "w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[13px] text-[#111] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent,#111)] disabled:bg-neutral-100 disabled:text-neutral-500";

export type ContractSnapshotPatch = Partial<
  Pick<
    ContractRow,
    | "grand_total"
    | "cost_amount"
    | "estimate_title"
    | "estimate_date"
    | "overhead_amount"
    | "profit_amount"
    | "profit_pct"
  >
>;

export function NegotiationPanel({
  contractId,
  estimateId,
  contractType,
  overheadPct,
  isDraft,
  onApplied,
}: {
  contractId: string;
  estimateId: string;
  contractType: ContractType;
  overheadPct: number | null;
  isDraft: boolean;
  onApplied?: (patch: ContractSnapshotPatch) => void;
}) {

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);


  // Live inputs — never persisted.
  const [overrideStr, setOverrideStr] = useState<string>("");
  const [priceStr, setPriceStr] = useState<string>("");
  // Tracks whichever input the user last edited, so Apply can use the
  // full-precision source (avoids the 4-dp display rounding on markup).
  const lastSourceRef = useRef<"override" | "price">("override");

  // Apply state
  const [applying, setApplying] = useState(false);
  const [applyErr, setApplyErr] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<
    | { achieved: number; target: number | null; createdNewVersion: boolean }
    | null
  >(null);


  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    setError(null);
    (async () => {
      try {
        const jobRes = await supabase
          .from("jobs")
          .select("id, markup_override_pct")
          .eq("estimate_id", estimateId)
          .eq("is_current_version", true)
          .maybeSingle();
        if (jobRes.error) throw new Error(jobRes.error.message);
        const job = jobRes.data as { id: string; markup_override_pct: number | null } | null;
        if (!job) throw new Error("No current job for this estimate.");

        const liRes = await supabase
          .from("line_items")
          .select("section, quantity, unit_cost, line_total")
          .eq("job_id", job.id);
        if (liRes.error) throw new Error(liRes.error.message);
        const lines = (liRes.data ?? []) as LineItem[];

        let totalCost = 0;
        let currentGrandTotal = 0;
        let appliancePriceTotal = 0;
        let applianceCostTotal = 0;
        for (const l of lines) {
          const qty = Number(l.quantity ?? 0);
          const uc = Number(l.unit_cost ?? 0);
          const lt = Number(l.line_total ?? 0);
          const cost = qty * uc;
          totalCost += cost;
          currentGrandTotal += lt;
          if ((l.section ?? "").toLowerCase() === "appliances") {
            appliancePriceTotal += lt;
            applianceCostTotal += cost;
          }
        }
        const nonApplianceCost = Math.max(0, totalCost - applianceCostTotal);
        const currentEffectiveMarkup =
          totalCost > 0 ? effectiveMarkupPct(totalCost, currentGrandTotal) : null;

        const mo = job.markup_override_pct;
        const overridePrefill =
          mo == null ? "" : String(Math.round(Number(mo) * 10000) / 100);

        if (cancelled) return;
        setLoaded({
          totalCost,
          currentGrandTotal,
          appliancePriceTotal,
          applianceCostTotal,
          nonApplianceCost,
          currentEffectiveMarkup,
          overridePrefill,
        });
        // Seed live inputs from prefill.
        setOverrideStr(overridePrefill);
        if (overridePrefill !== "") {
          try {
            const bucket: NegotiationBucket = {
              appliancePriceTotal,
              nonApplianceCost,
            };
            const projected = solveTotalFromMarkup(bucket, Number(overridePrefill));
            setPriceStr(projected.toFixed(2));
          } catch {
            setPriceStr("");
          }
        } else {
          setPriceStr("");
        }
      } catch (e) {
        if (!cancelled) setError((e as { message?: string }).message ?? "Failed to load negotiation data.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [estimateId]);

  const bucket = useMemo<NegotiationBucket | null>(() => {
    if (!loaded) return null;
    return {
      appliancePriceTotal: loaded.appliancePriceTotal,
      nonApplianceCost: loaded.nonApplianceCost,
    };
  }, [loaded]);

  const overrideNum = overrideStr.trim() === "" ? null : Number(overrideStr);
  const priceNum = priceStr.trim() === "" ? null : Number(priceStr);

  const projectedPrice = useMemo<number | null>(() => {
    if (!bucket) return null;
    if (overrideNum == null || !Number.isFinite(overrideNum)) return null;
    try {
      return solveTotalFromMarkup(bucket, overrideNum);
    } catch {
      return null;
    }
  }, [bucket, overrideNum]);

  const projectedEffectiveMarkup = useMemo<number | null>(() => {
    if (!loaded) return null;
    if (loaded.totalCost <= 0) return null;
    const p = projectedPrice ?? (priceNum != null && Number.isFinite(priceNum) ? priceNum : null);
    if (p == null) return null;
    try {
      return effectiveMarkupPct(loaded.totalCost, p);
    } catch {
      return null;
    }
  }, [loaded, projectedPrice, priceNum]);

  const belowCost = overrideNum != null && Number.isFinite(overrideNum) && overrideNum < 0;

  function onOverrideChange(v: string) {
    lastSourceRef.current = "override";
    setOverrideStr(v);
    setApplyResult(null);
    if (!bucket) return;
    const n = Number(v);
    if (v.trim() === "" || !Number.isFinite(n)) {
      setPriceStr("");
      return;
    }
    try {
      const p = solveTotalFromMarkup(bucket, n);
      setPriceStr(p.toFixed(2));
    } catch {
      setPriceStr("");
    }
  }

  function onPriceChange(v: string) {
    lastSourceRef.current = "price";
    setPriceStr(v);
    setApplyResult(null);
    if (!bucket) return;
    const n = Number(v);
    if (v.trim() === "" || !Number.isFinite(n)) {
      setOverrideStr("");
      return;
    }
    if (bucket.nonApplianceCost <= 0) return;
    try {
      const m = solveMarkupFromTotal(bucket, n);
      // Show a friendly rounded value in the input — 4 dp is well below cent noise.
      setOverrideStr(String(Math.round(m * 10000) / 10000));
    } catch {
      setOverrideStr("");
    }
  }

  async function onApply() {
    if (!isDraft || applying) return;
    if (!bucket || !loaded) return;

    // Resolve the whole-percent override at full precision. If the user last
    // typed a target price and we have an adjustable bucket, resolve from that
    // price so the achieved total lands within cents of the target. Otherwise
    // use whatever's in the override input.
    let overridePctWhole: number | null = null;
    let targetPrice: number | null = null;
    if (
      lastSourceRef.current === "price" &&
      priceStr.trim() !== "" &&
      bucket.nonApplianceCost > 0
    ) {
      const p = Number(priceStr);
      if (!Number.isFinite(p)) {
        setApplyErr("Final price must be a number.");
        return;
      }
      targetPrice = p;
      try {
        overridePctWhole = solveMarkupFromTotal(bucket, p);
      } catch (e) {
        setApplyErr((e as { message?: string }).message ?? "Could not solve markup.");
        return;
      }
    } else {
      if (overrideStr.trim() === "") {
        setApplyErr("Enter a markup override or a final price first.");
        return;
      }
      const n = Number(overrideStr);
      if (!Number.isFinite(n)) {
        setApplyErr("Markup override must be a number.");
        return;
      }
      overridePctWhole = n;
    }

    const overrideFraction = overridePctWhole / 100;

    const projected =
      overridePctWhole != null ? solveTotalFromMarkup(bucket, overridePctWhole) : null;
    const confirmMsg =
      `Create a new estimate version with a ${overridePctWhole.toFixed(2)}% markup override` +
      (projected != null ? ` (projected ${fmtMoney(projected)})` : "") +
      ` and snapshot its figures onto this contract?`;
    if (!window.confirm(confirmMsg)) return;

    setApplying(true);
    setApplyErr(null);
    setApplyResult(null);
    try {
      // 1. Look up the current job + its current override.
      const curRes = await supabase
        .from("jobs")
        .select("id, markup_override_pct")
        .eq("estimate_id", estimateId)
        .eq("is_current_version", true)
        .maybeSingle();
      if (curRes.error) throw new Error(curRes.error.message);
      const cur = curRes.data as { id: string; markup_override_pct: number | null } | null;
      if (!cur) throw new Error("No current job version found for estimate.");

      const curOverride = cur.markup_override_pct == null ? null : Number(cur.markup_override_pct);
      const overridesEqual =
        curOverride != null && Math.abs(curOverride - overrideFraction) < 1e-9;

      let jobId = cur.id;
      let createdNewVersion = false;
      if (!overridesEqual) {
        // 2. Clone → set override at full precision → recompute lines.
        //    All three must complete or the contract snapshot is skipped.
        const newJobId = await cloneEstimateVersion(estimateId);
        const { error: updErr } = await supabase
          .from("jobs")
          .update({ markup_override_pct: overrideFraction })
          .eq("id", newJobId);
        if (updErr) throw new Error("jobs override update failed: " + updErr.message);
        await recomputeLines(newJobId);
        jobId = newJobId;
        createdNewVersion = true;
      }

      // 3. Re-read line_items on the (now) current job to compute snapshot totals.
      const liRes = await supabase
        .from("line_items")
        .select("section, quantity, unit_cost, line_total")
        .eq("job_id", jobId);
      if (liRes.error) throw new Error(liRes.error.message);
      const lines = (liRes.data ?? []) as LineItem[];

      let totalCost = 0;
      let grandTotal = 0;
      let appliancePriceTotal = 0;
      let applianceCostTotal = 0;
      for (const l of lines) {
        const qty = Number(l.quantity ?? 0);
        const uc = Number(l.unit_cost ?? 0);
        const lt = Number(l.line_total ?? 0);
        totalCost += qty * uc;
        grandTotal += lt;
        if ((l.section ?? "").toLowerCase() === "appliances") {
          appliancePriceTotal += lt;
          applianceCostTotal += qty * uc;
        }
      }

      // 4. Refresh the estimate title from the (possibly renamed) estimate.
      const estRes = await supabase
        .from("estimates")
        .select("name")
        .eq("id", estimateId)
        .maybeSingle();
      if (estRes.error) throw new Error(estRes.error.message);
      const estName = (estRes.data as { name: string | null } | null)?.name ?? "Estimate";
      const estimateTitle = estimatePdfFilename(estName);
      const today = new Date();
      const estimateDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

      // 5. Snapshot onto the contract. markup_override_pct on contracts is the
      //    whole-number percent (25 = 25%); the estimate side keeps its
      //    decimal-fraction convention.
      const snapshot: Record<string, unknown> = {
        cost_amount: totalCost,
        grand_total: grandTotal,
        markup_override_pct: overridePctWhole,
        appliance_price_total: appliancePriceTotal,
        appliance_cost_total: applianceCostTotal,
        estimate_title: estimateTitle,
        estimate_date: estimateDate,
        source_job_id: jobId,
      };
      const upd = await supabase.from("contracts").update(snapshot).eq("id", contractId);
      if (upd.error) throw new Error("contract snapshot failed: " + upd.error.message);

      // Recompute + persist fee columns so they match the new cost/total/overhead trio.
      const feePatch = await writeContractFees(contractId, {
        contract_type: contractType,
        cost_amount: totalCost,
        grand_total: grandTotal,
        overhead_pct: overheadPct,
      });

      // Local UI reflects the newly-snapshotted values.
      onApplied?.({
        grand_total: grandTotal,
        cost_amount: totalCost,
        estimate_title: estimateTitle,
        estimate_date: estimateDate,
        overhead_amount: feePatch.overhead_amount,
        profit_amount: feePatch.profit_amount,
        profit_pct: feePatch.profit_pct,
      });


      // Refresh in-panel figures (current grand total, effective markup, prefill).
      setLoaded({
        totalCost,
        currentGrandTotal: grandTotal,
        appliancePriceTotal,
        applianceCostTotal,
        nonApplianceCost: Math.max(0, totalCost - applianceCostTotal),
        currentEffectiveMarkup:
          totalCost > 0 ? effectiveMarkupPct(totalCost, grandTotal) : null,
        overridePrefill: String(Math.round(overrideFraction * 10000) / 100),
      });
      setApplyResult({ achieved: grandTotal, target: targetPrice, createdNewVersion });
    } catch (e) {
      setApplyErr((e as { message?: string }).message ?? "Apply failed.");
    } finally {
      setApplying(false);
    }
  }

  const applyDisabled =
    !isDraft ||
    applying ||
    !loaded ||
    (overrideStr.trim() === "" && priceStr.trim() === "");

  return (
    <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-5 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-[13px] font-semibold text-[#111]">Negotiation</h3>
          <p className="text-[11px] text-[var(--brand-muted)] mt-1">
            Live from the estimate's current version. Nothing here is saved until you Apply.
          </p>
        </div>
        <div>
          <button
            type="button"
            onClick={() => void onApply()}
            disabled={applyDisabled}
            className="rounded-md border border-[#04bcbc] bg-[#04bcbc] px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:border-border disabled:bg-neutral-100 disabled:text-neutral-500"
          >
            {applying ? "Applying…" : "Apply to estimate"}
          </button>
        </div>
      </div>


      {error && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[12px] text-destructive">
          {error}
        </p>
      )}

      {applyErr && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[12px] text-destructive">
          {applyErr}
        </p>
      )}

      {applyResult && (
        <div className="rounded-md border border-[#04bcbc]/40 bg-[#04bcbc]/10 p-3 text-[12px] text-[#111]">
          {applyResult.createdNewVersion
            ? "New estimate version created and contract snapshot updated."
            : "Override unchanged — contract snapshot refreshed."}{" "}
          {applyResult.target != null &&
          Math.abs(applyResult.target - applyResult.achieved) >= 0.005 ? (
            <span className="font-semibold">
              Target {fmtMoney(applyResult.target)} → Achieved{" "}
              {fmtMoney(applyResult.achieved)}
            </span>
          ) : (
            <span className="font-semibold">
              Achieved {fmtMoney(applyResult.achieved)}
            </span>
          )}
        </div>
      )}


      {!loaded && !error ? (
        <p className="text-[13px] text-muted-foreground">Loading…</p>
      ) : loaded ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Stat label="Total cost" value={fmtMoney(loaded.totalCost)} />
            <Stat label="Current grand total" value={fmtMoney(loaded.currentGrandTotal)} />
            <Stat
              label="Current effective markup"
              value={
                loaded.currentEffectiveMarkup == null
                  ? "—"
                  : fmtPct(loaded.currentEffectiveMarkup)
              }
            />
            <Stat label="Non-appliance cost" value={fmtMoney(loaded.nonApplianceCost)} />
          </div>

          <div className="rounded-md border border-border bg-neutral-50 p-3">
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Appliance price total" value={fmtMoney(loaded.appliancePriceTotal)} />
              <Stat label="Appliance cost total" value={fmtMoney(loaded.applianceCostTotal)} />
            </div>
            <p className="mt-2 text-[11px] text-[var(--brand-muted)]">
              Appliance pricing is locked by brand rules and does not move with the override.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Markup override %</label>
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                className={inputCls}
                value={overrideStr}
                onChange={(e) => onOverrideChange(e.target.value)}
                disabled={!isDraft}
                placeholder="e.g. 25"
              />
            </div>
            <div>
              <label className={labelCls}>Final price $</label>
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                className={inputCls}
                value={priceStr}
                onChange={(e) => onPriceChange(e.target.value)}
                disabled={!isDraft || loaded.nonApplianceCost <= 0}
                placeholder="e.g. 12500"
              />
              {loaded.nonApplianceCost <= 0 && (
                <p className="mt-1 text-[11px] text-[var(--brand-muted)]">
                  No adjustable cost on this estimate.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Stat
              label="Projected price"
              value={projectedPrice != null ? fmtMoney(projectedPrice) : "—"}
            />
            <Stat
              label="Projected effective markup"
              value={
                projectedEffectiveMarkup != null ? fmtPct(projectedEffectiveMarkup) : "—"
              }
            />
            {belowCost && (
              <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-red-700">
                Below cost
              </span>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)]">
        {label}
      </div>
      <div className="mt-0.5 text-[14px] font-semibold text-[#111]">{value}</div>
    </div>
  );
}
