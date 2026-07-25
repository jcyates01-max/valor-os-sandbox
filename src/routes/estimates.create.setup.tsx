import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCreateEstimate } from "./-create-estimate/context";
import {
  DEFAULT_JOB_TYPE,
  JOB_TYPE_LABEL,
  JOB_TYPES,
  getJobPath,
  type JobType,
} from "@/lib/job-type";
import {
  suggestEstimateName as suggestName,
  uniqueEstimateName as uniqueName,
} from "@/lib/estimateName";
import { ensureEditableJob } from "@/lib/ensureEditableJob";
import { claimSessionJob } from "@/lib/editSession";


export const Route = createFileRoute("/estimates/create/setup")({
  component: SetupStep,
});

type CustomerOption = { id: string; full_name: string | null; company: string | null };
type BacksplashType = "none" | "A" | "B" | "C" | "D";



type VersionSnapInput = {
  jobType: string;
  gas: boolean;
  electric: boolean;
  plumbing: boolean;
  backsplashType: string;
  c22: number;
  c23: number;
  bw: number;
  cols: number;
  marginOverridePct: string;
};

// Fingerprint of every Setup field that lives on the VERSION (jobs row and
// its children). Used to decide whether a save is an actual change.
function snapOf(v: VersionSnapInput): string {
  return JSON.stringify([
    v.jobType, v.gas, v.electric, v.plumbing, v.backsplashType,
    v.c22, v.c23, v.bw, v.cols, v.marginOverridePct.trim(),
  ]);
}

function SetupStep() {
  const navigate = useNavigate();
  const { estimateId, setEstimateId, registerSaver, setForkBanner } = useCreateEstimate();


  // Resume from ?id=<uuid>, or pre-fill customer from ?customerId=<uuid>
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("id");
    if (id && !estimateId) setEstimateId(id);
    if (!id) {
      const preCust = url.searchParams.get("customerId");
      if (preCust) setCustomerId((prev) => prev || preCust);
    }
  }, [estimateId, setEstimateId]);

  const [customers, setCustomers] = useState<CustomerOption[] | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState<string>("");
  const [name, setName] = useState("");
  const [nameDirty, setNameDirty] = useState(false);
  const [jobType, setJobType] = useState<JobType>(DEFAULT_JOB_TYPE);
  const [homeModel, setHomeModel] = useState("");
  const [gas, setGas] = useState(false);
  const [electric, setElectric] = useState(false);
  const [plumbing, setPlumbing] = useState(false);
  const [appliancesText, setAppliancesText] = useState("");
  const [backsplashType, setBacksplashType] = useState<BacksplashType>("none");

  const [c22, setC22] = useState(1);
  const [c23, setC23] = useState(0);
  const [bw, setBw] = useState(0);
  const [cols, setCols] = useState(0);
  const [marginOverridePct, setMarginOverridePct] = useState<string>("");

  // Version fingerprint as loaded from the DB; null until hydrated.
  const versionSnapRef = useRef<string | null>(null);
  const versionSnap = () =>
    snapOf({ jobType, gas, electric, plumbing, backsplashType, c22, c23, bw, cols, marginOverridePct });



  // Load customers + (if resuming) the estimate snapshot
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: custs } = await supabase
        .from("customers")
        .select("id, full_name, company")
        .order("full_name");
      if (cancelled) return;
      setCustomers((custs ?? []) as CustomerOption[]);

      if (estimateId) {
        const { data: est, error: estErr } = await supabase
          .from("estimates")
          .select("customer_id, name, home_model, job_type, notes")
          .eq("id", estimateId)
          .maybeSingle();
        if (cancelled) return;
        if (estErr) {
          setError(estErr.message);
        } else if (est) {
          setCustomerId((est.customer_id as string) ?? "");
          setName((est.name as string) ?? "");
          setNameDirty(true); // existing name is "user's"
          setHomeModel((est.home_model as string) ?? "");
          setJobType(((est.job_type as JobType) ?? DEFAULT_JOB_TYPE));
          setAppliancesText((est.notes as string) ?? "");

          // current job
          const { data: job } = await supabase
            .from("jobs")
            .select("id, markup_override_pct")
            .eq("estimate_id", estimateId)
            .eq("is_current_version", true)
            .maybeSingle();
          if (job?.id) {
            const jobId = job.id as string;
            const mo = (job as { markup_override_pct: number | null }).markup_override_pct;
            setMarginOverridePct(mo == null ? "" : String(Math.round(Number(mo) * 10000) / 100));
            const [{ data: cabs }, { data: backs }, { data: clmns }, { data: bsRow }, { data: gasRow }, { data: elecRow }, { data: plumbRow }] =
              await Promise.all([
                supabase.from("job_cabinets").select("kind").eq("job_id", jobId),
                supabase.from("job_backwalls").select("id").eq("job_id", jobId),
                supabase.from("job_columns").select("id").eq("job_id", jobId),
                supabase.from("job_backsplashes").select("type").eq("job_id", jobId).maybeSingle(),
                supabase.from("job_gas").select("job_id").eq("job_id", jobId).maybeSingle(),
                supabase.from("job_electric").select("job_id").eq("job_id", jobId).maybeSingle(),
                supabase.from("job_plumbing").select("job_id").eq("job_id", jobId).maybeSingle(),
              ]);
            if (cancelled) return;
            const cabList = (cabs ?? []) as { kind: string }[];
            const n22 = cabList.filter((c) => c.kind === "2x2").length;
            const n23 = cabList.filter((c) => c.kind === "2x3").length;
            const nBw = (backs ?? []).length;
            const nCols = (clmns ?? []).length;
            const bsT = (bsRow?.type as BacksplashType | undefined) ?? "none";
            const mopct = mo == null ? "" : String(Math.round(Number(mo) * 10000) / 100);
            setC22(n22);
            setC23(n23);
            setBw(nBw);
            setCols(nCols);
            setBacksplashType(bsT);
            setGas(!!gasRow);
            setElectric(!!elecRow);
            setPlumbing(!!plumbRow);
            versionSnapRef.current = snapOf({
              jobType: ((est.job_type as JobType) ?? DEFAULT_JOB_TYPE),
              gas: !!gasRow,
              electric: !!elecRow,
              plumbing: !!plumbRow,
              backsplashType: bsT,
              c22: n22,
              c23: n23,
              bw: nBw,
              cols: nCols,
              marginOverridePct: mopct,
            });
          }

        }
      }
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [estimateId]);

  // Smart-default for estimate name from customer
  const lastSuggestedRef = useRef<string>("");
  useEffect(() => {
    if (nameDirty) return;
    if (!customerId) return;
    const cust = customers?.find((c) => c.id === customerId);
    if (!cust?.full_name) return;
    const suggested = suggestName(cust.full_name, jobType);
    if (!name || name === lastSuggestedRef.current) {
      lastSuggestedRef.current = suggested;
      // try uniqueness asynchronously
      uniqueName(suggested, estimateId, { customerId, jobType }).then((unique) => {
        // only set if user still hasn't typed
        if (!nameDirty) {
          lastSuggestedRef.current = unique;
          setName(unique);
        }
      });
    }
  }, [customerId, customers, nameDirty, name, estimateId, jobType]);

  const onNameChange = (v: string) => {
    setName(v);
    if (v !== lastSuggestedRef.current) setNameDirty(true);
  };

  // --- SAVE ---
  const save = useCallback(async (): Promise<boolean> => {
    setError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Estimate name is required.");
      return false;
    }

    try {
      // 1) Upsert estimate
      const estPayload = {
        customer_id: customerId || null,
        name: trimmedName,
        home_model: homeModel.trim() || null,
        job_type: jobType,
        status: "draft",
        status_changed_at: new Date().toISOString(),
        notes: appliancesText.trim() || null,
      };

      let currentEstId = estimateId;
      if (!currentEstId) {
        // Re-resolve the major counter at WRITE time so a concurrently created
        // estimate can't hand out the same " V<n>".
        if (!nameDirty) {
          estPayload.name = await uniqueName(trimmedName, null, { customerId, jobType });
        }
        const { data: ins, error: insErr } = await supabase

          .from("estimates")
          .insert(estPayload)
          .select("id")
          .single();
        if (insErr) throw new Error("estimates insert failed: " + insErr.message);
        currentEstId = ins!.id as string;
        setEstimateId(currentEstId);
        // reflect in URL so resume works
        if (typeof window !== "undefined") {
          const url = new URL(window.location.href);
          url.searchParams.set("id", currentEstId);
          window.history.replaceState({}, "", url.toString());
        }
      } else {
        const { error: updErr } = await supabase
          .from("estimates")
          .update(estPayload)
          .eq("id", currentEstId);
        if (updErr) throw new Error("estimates update failed: " + updErr.message);
      }

      // 2) Upsert current job (version 1 on first save)
      const { data: existingJob, error: jobReadErr } = await supabase
        .from("jobs")
        .select("id")
        .eq("estimate_id", currentEstId)
        .eq("is_current_version", true)
        .maybeSingle();
      if (jobReadErr) throw new Error("jobs read failed: " + jobReadErr.message);

      // Parse margin override: percent input → decimal fraction, blank → null
      let markupOverride: number | null = null;
      const moTrim = marginOverridePct.trim();
      if (moTrim !== "") {
        const n = Number(moTrim);
        if (!Number.isFinite(n)) {
          throw new Error("Margin override must be a number (percent, e.g. 25).");
        }
        markupOverride = n / 100;
      }

      let jobId: string;
      if (!existingJob) {
        const { data: j, error: jErr } = await supabase
          .from("jobs")
          .insert({
            estimate_id: currentEstId,
            version_number: 1,
            is_current_version: true,
            takeoff_name: trimmedName,
            markup_override_pct: markupOverride,
          })
          .select("id")
          .single();
        if (jErr) throw new Error("jobs insert failed: " + jErr.message);
        jobId = j!.id as string;
        // Born in this session → built in place, never forked.
        claimSessionJob(currentEstId, jobId);
      } else {
        // Copy-on-write: the first actual change in this session forks a new
        // minor (drafts included). No change → no new version.
        const snapNow = versionSnap();
        if (snapNow !== versionSnapRef.current) {
          const editable = await ensureEditableJob(currentEstId);
          if (editable.forked && editable.banner) setForkBanner(editable.banner);
          jobId = editable.jobId;
        } else {
          jobId = existingJob.id as string;
        }
        versionSnapRef.current = snapNow;
        const { error: jUErr } = await supabase
          .from("jobs")
          .update({ takeoff_name: trimmedName, markup_override_pct: markupOverride })
          .eq("id", jobId);
        if (jUErr) throw new Error("jobs update failed: " + jUErr.message);
      }


      // 3) Structure rows — framed only; on HDPE and blank paths, purge
      const path = getJobPath(jobType);
      if (path !== "framed_finished") {
        const results = await Promise.all([
          supabase.from("job_cabinets").delete().eq("job_id", jobId),
          supabase.from("job_backwalls").delete().eq("job_id", jobId),
          supabase.from("job_columns").delete().eq("job_id", jobId),
        ]);
        for (const r of results) {
          if (r.error) throw new Error("Structure purge failed: " + r.error.message);
        }
      } else {
        await reconcileCabinets(jobId, c22, c23);
        await reconcileSimple("job_backwalls", jobId, bw);
        await reconcileSimple("job_columns", jobId, cols);
      }

      // 4) Backsplash (both job types) — 0 or 1
      const { data: existingBs } = await supabase
        .from("job_backsplashes")
        .select("id, type")
        .eq("job_id", jobId)
        .maybeSingle();
      if (backsplashType === "none") {
        if (existingBs) {
          const { error: bDelErr } = await supabase
            .from("job_backsplashes")
            .delete()
            .eq("job_id", jobId);
          if (bDelErr) throw new Error("job_backsplashes delete failed: " + bDelErr.message);
        }
      } else {
        if (!existingBs) {
          const { error: bInsErr } = await supabase
            .from("job_backsplashes")
            .insert({ job_id: jobId, type: backsplashType });
          if (bInsErr) throw new Error("job_backsplashes insert failed: " + bInsErr.message);
        } else if (existingBs.type !== backsplashType) {
          const { error: bUErr } = await supabase
            .from("job_backsplashes")
            .update({ type: backsplashType })
            .eq("job_id", jobId);
          if (bUErr) throw new Error("job_backsplashes update failed: " + bUErr.message);
        }
      }

      // 5) Trade scope rows — presence-only
      await reconcileTrade("job_gas", jobId, gas, { gas_tier_id: null, amount: 0 });
      await reconcileTrade("job_electric", jobId, electric, { electric_tier_id: null, amount: 0 });
      await reconcileTrade("job_plumbing", jobId, plumbing, { amount: 0 });

      return true;
    } catch (e) {
      const err = e as { message?: string };
      const msg = err?.message ?? "Save failed";
      setError(msg);
      // Re-throw so the layout's catch surfaces the real error as a toast
      // and navigation cannot proceed past a failed save.
      throw e instanceof Error ? e : new Error(msg);
    }
  }, [
    appliancesText, backsplashType, bw, c22, c23, cols, customerId, electric,
    estimateId, gas, homeModel, jobType, marginOverridePct, name, nameDirty, plumbing, setEstimateId,

  ]);

  // Register saver with layout footer
  useEffect(() => {
    registerSaver(save);
    return () => registerSaver(null);
  }, [registerSaver, save]);

  if (!loaded) {
    return <div className="text-center text-[var(--brand-muted)] py-10">Loading…</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="font-display font-bold text-[28px] text-[#111]">Setup</h1>
        <p className="text-[14px] text-[var(--brand-muted)]">
          Capture the basics and the choices that configure the rest of the estimate. No pricing runs here.
        </p>
      </header>

      {error && (
        <div className="rounded-[4px] border border-[#d64545]/40 bg-[#d64545]/10 px-4 py-3 text-[13px] text-[#a52a2a]">
          {error}
        </div>
      )}

      <Section title="Customer & estimate">
        <FieldRow>
          <FieldLabel>Customer</FieldLabel>
          <div className="flex gap-2">
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="flex-1 h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
            >
              <option value="">— None —</option>
              {customers?.map((c) => (
                <option key={c.id} value={c.id}>
                  {(c.full_name ?? "—") + (c.company ? ` (${c.company})` : "")}
                </option>
              ))}
            </select>
            <Link
              to="/customers/new"
              className="inline-flex items-center px-3 h-9 rounded-[4px] border border-[var(--brand-border)] bg-white text-[13px] font-semibold uppercase tracking-[0.5px] text-[#111] hover:bg-[rgba(4,188,188,0.06)]"
            >
              + New
            </Link>
          </div>
          <Helper>Optional — an estimate can exist without a customer.</Helper>
        </FieldRow>

        <FieldRow>
          <FieldLabel required>Job type</FieldLabel>
          <select
            value={jobType}
            onChange={(e) => setJobType(e.target.value as JobType)}
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          >
            {JOB_TYPES.map((jt) => (
              <option key={jt} value={jt}>{jt}</option>
            ))}
          </select>
        </FieldRow>



        <FieldRow>
          <FieldLabel required>Estimate name</FieldLabel>
          <input
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="e.g. Donato Maisano Outdoor Kitchen Project June 2026"
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          />
        </FieldRow>

        <FieldRow>
          <FieldLabel>Margin override</FieldLabel>
          <div className="relative">
            <input
              inputMode="decimal"
              value={marginOverridePct}
              onChange={(e) => setMarginOverridePct(e.target.value)}
              placeholder=""
              className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 pr-8 text-[14px]"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[14px] text-[var(--brand-muted)]">%</span>
          </div>
          <Helper>
            Optional. Leave blank to use standard per-category margins. Enter a percent to override the margin on every line of this estimate (e.g. 25 = 25%). Carries forward to new versions.
          </Helper>
        </FieldRow>

        <FieldRow>
          <FieldLabel>Home model</FieldLabel>
          <input
            value={homeModel}
            onChange={(e) => setHomeModel(e.target.value)}
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          />
          <Helper>Optional — e.g. the model/plan name when the same layout repeats in a community.</Helper>
        </FieldRow>
      </Section>

      <Section title="Which trades does this job involve?">
        <div className="flex flex-wrap gap-6">
          <TradeToggle label="Gas" checked={gas} onChange={setGas} />
          <TradeToggle label="Electric" checked={electric} onChange={setElectric} />
          <TradeToggle label="Plumbing" checked={plumbing} onChange={setPlumbing} />
        </div>
        <Helper>Scope only — tier amounts come later.</Helper>
      </Section>

      <Section title="What appliances the customer wants">
        <textarea
          value={appliancesText}
          onChange={(e) => setAppliancesText(e.target.value)}
          rows={4}
          className="w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[14px]"
        />
        <Helper>In the customer's words — you'll pick exact models later.</Helper>
      </Section>

      {getJobPath(jobType) !== "blank" && (
        <Section title="Backsplash">
          <FieldRow>
            <FieldLabel>Backsplash type</FieldLabel>
            <select
              value={backsplashType}
              onChange={(e) => setBacksplashType(e.target.value as BacksplashType)}
              className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
            >
              <option value="none">None</option>
              <option value="A">A — Granite</option>
              <option value="B">B — Full tile</option>
              <option value="C">C — Tile + accent behind grill</option>
              <option value="D">D — Stone wall + granite behind grill</option>
            </select>
            <Helper>Pick the layout type; dimensions come on the next step.</Helper>
          </FieldRow>
        </Section>
      )}

      {getJobPath(jobType) === "framed_finished" && (
        <Section title="Structure counts">
          <Helper>How many of each — you'll enter dimensions on the next step.</Helper>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-2">
            <CountField label="# of 2×2 Cabinets" value={c22} onChange={setC22} />
            <CountField label="# of 2×3 Cabinets" value={c23} onChange={setC23} />
            <CountField label="# of 2×3 Backwalls" value={bw} onChange={setBw} />
            <CountField label="# of Columns" value={cols} onChange={setCols} />
          </div>
        </Section>
      )}

      {getJobPath(jobType) === "blank" && (
        <Section title="Structure">
          <Helper>
            No structured takeoff for this project type — build it from custom line items below.
          </Helper>
        </Section>
      )}

      {/* dev-helper to navigate explicitly; the layout footer is the real driver */}
      <div className="hidden">
        <button onClick={() => navigate({ to: "/estimates/create/details" })}>Next</button>
      </div>
    </div>
  );
}

// ---------- helpers ----------

async function reconcileCabinets(jobId: string, target22: number, target23: number) {
  const { data: rows } = await supabase
    .from("job_cabinets")
    .select("id, kind, position")
    .eq("job_id", jobId)
    .order("position");
  const all = (rows ?? []) as { id: string; kind: string; position: number }[];
  const rows22 = all.filter((r) => r.kind === "2x2").sort((a, b) => a.position - b.position);
  const rows23 = all.filter((r) => r.kind === "2x3").sort((a, b) => a.position - b.position);

  // delete extras (highest position first within kind)
  const toDelete22 = rows22.slice(target22);
  const toDelete23 = rows23.slice(target23);
  const delIds = [...toDelete22, ...toDelete23].map((r) => r.id);
  if (delIds.length) {
    const { error } = await supabase.from("job_cabinets").delete().in("id", delIds);
    if (error) throw new Error("job_cabinets delete failed: " + error.message);
  }
  const keep22 = rows22.slice(0, target22);
  const keep23 = rows23.slice(0, target23);

  // renumber positions: 2x2 first then 2x3
  let pos = 1;
  for (const r of keep22) {
    if (r.position !== pos) {
      await supabase.from("job_cabinets").update({ position: pos }).eq("id", r.id);
    }
    pos++;
  }
  const need22 = target22 - keep22.length;
  for (let i = 0; i < need22; i++) {
    const { error } = await supabase
      .from("job_cabinets")
      .insert({ job_id: jobId, position: pos, kind: "2x2" });
    if (error) throw new Error("job_cabinets insert failed: " + error.message);
    pos++;
  }
  for (const r of keep23) {
    if (r.position !== pos) {
      await supabase.from("job_cabinets").update({ position: pos }).eq("id", r.id);
    }
    pos++;
  }
  const need23 = target23 - keep23.length;
  for (let i = 0; i < need23; i++) {
    const { error } = await supabase
      .from("job_cabinets")
      .insert({ job_id: jobId, position: pos, kind: "2x3" });
    if (error) throw new Error("job_cabinets insert failed: " + error.message);
    pos++;
  }
}

async function reconcileSimple(table: "job_backwalls" | "job_columns", jobId: string, target: number) {
  const { data: rows } = await supabase
    .from(table)
    .select("id, position")
    .eq("job_id", jobId)
    .order("position");
  const all = (rows ?? []) as { id: string; position: number }[];
  if (all.length > target) {
    const toDelete = all.slice(target).map((r) => r.id);
    const { error } = await supabase.from(table).delete().in("id", toDelete);
    if (error) throw new Error(`${table} delete failed: ` + error.message);
  }
  const keep = all.slice(0, target);
  let pos = 1;
  for (const r of keep) {
    if (r.position !== pos) {
      await supabase.from(table).update({ position: pos }).eq("id", r.id);
    }
    pos++;
  }
  const need = target - keep.length;
  for (let i = 0; i < need; i++) {
    const { error } = await supabase.from(table).insert({ job_id: jobId, position: pos });
    if (error) throw new Error(`${table} insert failed: ` + error.message);
    pos++;
  }
}

async function reconcileTrade(
  table: "job_gas" | "job_electric" | "job_plumbing",
  jobId: string,
  on: boolean,
  payload: Record<string, unknown>,
) {
  const { data: existing } = await supabase
    .from(table)
    .select("job_id")
    .eq("job_id", jobId)
    .maybeSingle();
  if (on && !existing) {
    const { error } = await supabase.from(table).insert({ job_id: jobId, ...payload });
    if (error) throw new Error(`${table} insert failed: ` + error.message);
  } else if (!on && existing) {
    const { error } = await supabase.from(table).delete().eq("job_id", jobId);
    if (error) throw new Error(`${table} delete failed: ` + error.message);
  }
}

// ---------- presentational ----------

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-6 shadow-[var(--shadow-card)]">
      <h2 className="font-display font-bold text-[18px] text-[#111] mb-4">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function FieldRow({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-1.5">{children}</div>;
}

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="font-sans font-semibold uppercase tracking-[0.5px] text-[12px] text-[#5a6060]">
      {children}
      {required && <span className="text-[#04bcbc] ml-1">*</span>}
    </label>
  );
}

function Helper({ children }: { children: React.ReactNode }) {
  return <p className="text-[12px] text-[var(--brand-muted)]">{children}</p>;
}

function TradeToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[#04bcbc]"
      />
      <span className="text-[14px] text-[#111] font-medium">{label}</span>
    </label>
  );
}

function CountField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel>{label}</FieldLabel>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          onChange(Number.isFinite(n) && n >= 0 ? n : 0);
        }}
        className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
      />
    </div>
  );
}
