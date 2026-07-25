import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { FormulaNumberInput } from "@/components/valor/FormulaNumberInput";
import { rankJacketCandidates, type JacketProduct, type JacketRanking } from "@/lib/jacket";
import { useCreateEstimate } from "./-create-estimate/context";
import { ensureEditableJob } from "@/lib/ensureEditableJob";
import type { ChildIdMap } from "@/lib/cloneEstimateVersion";

/** The version a write must land on, plus the fork's old→new row id map. */
type WritableJob = { jobId: string; idMap?: ChildIdMap };




const JACKET_TRIGGER_CATEGORIES = new Set<string>([
  "Gas Grill",
  "Griddle",
  "Griddle / Flat Top",
  "Griddle / Teppanyaki",
]);
function isJacketTriggerCategory(c: string | null | undefined): boolean {
  return !!c && JACKET_TRIGGER_CATEGORIES.has(c);
}

type JacketMetaEntry = {
  autoMatched: boolean;
  ranking: JacketRanking;
  grillRowId: string;
};
type JacketSuggestion = {
  grillRowId: string;
  grillName: string;
  brand: string;
  ranking: JacketRanking;
};


export const Route = createFileRoute("/estimates/create/details")({
  component: DetailsStep,
});

import { DEFAULT_JOB_TYPE, getJobPath, pickHdpeCatalogId, type JobType } from "@/lib/job-type";

type CabinetRow = {
  id: string;
  position: number;
  kind: "2x2" | "2x3";
  height: number | null;
  depth: number | null;
  width: number | null;
  uprights: number | null;
  returns: number | null;
  width_count: number | null;
  linear_to_finish: number | null;
  corner_count: number | null;
};

type BackwallRow = {
  id: string;
  position: number;
  height: number | null;
  width: number | null;
  uprights: number | null;
  linear_to_finish: number | null;
  corner_count: number | null;
};

type ColumnRow = {
  id: string;
  position: number;
  height: number | null;
  support_bracket_length: number | null;
  support_bracket_count: number | null;
};

type CabCat = { id: string; product_name: string; price_per_lf: number };

type HdpeInputs = {
  cabinetry_catalog_id: string;
  total_linear_feet: string;
  price_per_lf_snapshot: number | null;
  color: string;
  door_style: string;
  handle: string;
  drawer_count: string;
  trash_pullout_count: string;
  cabinet_hardware_allowance_amount: string;
  pvc_ledger_included: boolean;
};

type BacksplashRow = {
  id: string;
  type: "A" | "B" | "C" | "D";
  backsplash_height: number | null;
  total_width: number | null;
  grill_width: number | null;
  grill_height: number | null;
  ceiling_height: number | null;
  tile_waste_pct: number | null; // stored as decimal (0.20 = 20%)
};

type FinishKind = "large_format_tile" | "normal_tile" | "stone";

type FinishInputs = {
  kind: FinishKind;
  tile_waste_pct: string; // stored as decimal in DB; displayed as percent
  lf_grout_width_in: string;
  lf_tile_width_in: string;
  lf_tile_height_in: string;
  lf_waste_extra_pieces: string;
};

const DEFAULT_FINISH: FinishInputs = {
  kind: "large_format_tile",
  tile_waste_pct: "",
  lf_grout_width_in: "",
  lf_tile_width_in: "",
  lf_tile_height_in: "",
  lf_waste_extra_pieces: "",
};

type CountertopLevel = {
  id: string;
  countertop_type: string;
  label: string;
  sort_order: number;
  default_price_per_sf: number;
  is_per_job_rate: boolean;
  is_default_selection: boolean;
  is_active: boolean;
};

type CountertopSel = {
  countertop_type: string;
  countertop_level_id: string;
  price_per_sf: string; // editable text when per-job rate
};

type ManualCountertop = {
  granite_tops_sf: string;
  riser_width_in: string;
  riser_height_in: string;
};

const EMPTY_MANUAL_CT: ManualCountertop = {
  granite_tops_sf: "",
  riser_width_in: "",
  riser_height_in: "",
};

type ElectricTier = { id: string; label: string; sort_order: number; default_amount: number };
type GasTier = {
  id: string;
  label: string;
  sort_order: number;
  default_amount: number;
  trip_count: number | null;
};
type ElectricState = {
  electric_tier_id: string | null;
  tier_default_amount: number | null;
  amount: string;
  is_overridden: boolean;
};
type GasState = {
  gas_tier_id: string | null;
  tier_default_amount: number | null;
  tier_trip_count: number | null;
  amount: string;
  is_overridden: boolean;
};
type SinkChoice = "none" | "standard" | "full";
type FaucetChoice = "none" | "standard" | "allowance";
type PlumbingState = {
  amount: string;
  is_overridden: boolean;
  sink_choice: SinkChoice;
  faucet_choice: FaucetChoice;
  faucet_allowance_amount: string;
};

const PLUMB_SKU = {
  sinkStd: "PLUMB-SINK-STD",
  sinkFull: "PLUMB-SINK-FULL",
  faucetStd: "PLUMB-FAUCET-STD",
  faucetAllow: "PLUMB-FAUCET-ALLOW",
} as const;

function skuToSinkChoice(sku: string | null | undefined): SinkChoice {
  if (sku === PLUMB_SKU.sinkStd) return "standard";
  if (sku === PLUMB_SKU.sinkFull) return "full";
  return "none";
}
function skuToFaucetChoice(sku: string | null | undefined): FaucetChoice {
  if (sku === PLUMB_SKU.faucetStd) return "standard";
  if (sku === PLUMB_SKU.faucetAllow) return "allowance";
  return "none";
}
function sinkChoiceToSku(c: SinkChoice): string | null {
  if (c === "standard") return PLUMB_SKU.sinkStd;
  if (c === "full") return PLUMB_SKU.sinkFull;
  return null;
}
function faucetChoiceToSku(c: FaucetChoice): string | null {
  if (c === "standard") return PLUMB_SKU.faucetStd;
  if (c === "allowance") return PLUMB_SKU.faucetAllow;
  return null;
}

type ElectricAddonCatalog = {
  id: string;
  label: string;
  default_amount: number;
  unit: string | null;
  is_active: boolean;
};
type ElectricAddonRow = {
  id: string;
  electric_addon_id: string;
  label: string;
  amount: string;
  unit: string | null;
};

type ApplianceCatalogRow = {
  id: string;
  category: string;
  brand: string;
  item_name: string;
  model_number: string | null;
  gas_type: string | null;
  retail_price_map: number;
  needs_plumbing: boolean;
};

type BrandMarkup = {
  brand: string;
  dealer_discount_pct: number | null;
};

type JobApplianceRow = {
  id: string;
  appliance_id: string | null;
  category: string | null;
  brand: string | null;
  item_name: string;
  model_number: string | null;
  gas_type: string | null;
  retail_price_map: number;
  needs_plumbing: boolean;
  quantity: number;
};

type LaborRow = {
  id: string;              // DB id, or a client-only "tmp-*" id for unsaved rows
  label: string;
  labor_days: string;
  day_rate: string;
  sort_order: number;
  _isNew?: boolean;
};

type LaborState = {
  rows: LaborRow[];
  adjustment: string;
  loadedIds: string[];     // ids as they existed in the DB at hydrate time
};

const PLUMBING_DEFAULT = 400;
const LABOR_DAY_RATE_DEFAULT = 1500;
const LABOR_ADJ_DEFAULT = 0;

function laborSeedLabels(jt: JobType | string): string[] {
  if (jt === "T&G Ceiling") return ["Install"];
  // Remodel / Other: no seeded labor rows — labor rows come from categories.
  if (jt === "Remodel" || jt === "Other") return [];
  return ["Build", "Install", "Finish"];
}
function makeTmpId(): string {
  return "tmp-" + Math.random().toString(36).slice(2, 10);
}
function seedLaborRows(jt: JobType | string): LaborRow[] {
  return laborSeedLabels(jt).map((label, i) => ({
    id: makeTmpId(),
    label,
    labor_days: "",
    day_rate: String(LABOR_DAY_RATE_DEFAULT),
    sort_order: i,
    _isNew: true,
  }));
}





function DetailsStep() {
  const { estimateId, setEstimateId, registerSaver, setForkBanner } = useCreateEstimate();

  // Resume id from URL
  useEffect(() => {
    if (estimateId) return;
    if (typeof window === "undefined") return;
    const id = new URL(window.location.href).searchParams.get("id");
    if (id) setEstimateId(id);
  }, [estimateId, setEstimateId]);

  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobType, setJobType] = useState<JobType>(DEFAULT_JOB_TYPE);
  const [jobId, setJobId] = useState<string | null>(null);

  const [cabinets, setCabinets] = useState<CabinetRow[]>([]);
  const [backwalls, setBackwalls] = useState<BackwallRow[]>([]);
  const [columns, setColumns] = useState<ColumnRow[]>([]);

  const [cabCat, setCabCat] = useState<CabCat[]>([]);
  const [hdpe, setHdpe] = useState<HdpeInputs>({
    cabinetry_catalog_id: "",
    total_linear_feet: "",
    price_per_lf_snapshot: null,
    color: "",
    door_style: "",
    handle: "",
    drawer_count: "",
    trash_pullout_count: "",
    cabinet_hardware_allowance_amount: "",
    pvc_ledger_included: false,
  });
  const [finish, setFinish] = useState<FinishInputs>(DEFAULT_FINISH);
  const [backsplash, setBacksplash] = useState<BacksplashRow | null>(null);
  const [schluterSticks, setSchluterSticks] = useState<string>("");

  const [ctLevels, setCtLevels] = useState<CountertopLevel[]>([]);
  const [ctSel, setCtSel] = useState<CountertopSel | null>(null);
  const [manualCt, setManualCt] = useState<ManualCountertop>(EMPTY_MANUAL_CT);

  const [electricTiers, setElectricTiers] = useState<ElectricTier[]>([]);
  const [gasTiers, setGasTiers] = useState<GasTier[]>([]);
  const [electric, setElectric] = useState<ElectricState | null>(null);
  const [gas, setGas] = useState<GasState | null>(null);
  const [plumbing, setPlumbing] = useState<PlumbingState | null>(null);
  // sku → material_id map for the four plumbing fixture catalog rows
  const [plumbMatBySku, setPlumbMatBySku] = useState<Record<string, string>>({});
  const [electricAddonsCatalog, setElectricAddonsCatalog] = useState<ElectricAddonCatalog[]>([]);
  const [electricAddons, setElectricAddons] = useState<ElectricAddonRow[]>([]);

  const [appliancesCatalog, setAppliancesCatalog] = useState<ApplianceCatalogRow[]>([]);
  const [brandMarkups, setBrandMarkups] = useState<Record<string, number | null>>({});
  const [appliances, setAppliances] = useState<JobApplianceRow[]>([]);
  const [jacketMeta, setJacketMeta] = useState<Record<string, JacketMetaEntry>>({});
  const [jacketSuggestion, setJacketSuggestion] = useState<JacketSuggestion | null>(null);
  const [labor, setLabor] = useState<LaborState>({
    rows: [],
    adjustment: String(LABOR_ADJ_DEFAULT),
    loadedIds: [],
  });
  const [vendorNotes, setVendorNotes] = useState<{
    granite: string;
    hdpe: string;
    gas: string;
    electric: string;
    plumbing: string;
  }>({ granite: "", hdpe: "", gas: "", electric: "", plumbing: "" });


  useEffect(() => {
    if (!estimateId) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoaded(false);
      setError(null);
      try {
        const { data: est, error: estErr } = await supabase
          .from("estimates")
          .select("job_type")
          .eq("id", estimateId)
          .maybeSingle();
        if (estErr) throw new Error(estErr.message);
        const jt = (est?.job_type as JobType) ?? DEFAULT_JOB_TYPE;
        const jtPath = getJobPath(jt);
        if (cancelled) return;
        setJobType(jt);

        // Read-only hydrate: never forks. Copy-on-write happens on the first
        // actual write (see ensureWritableJob below).
        const { data: curJob, error: curErr } = await supabase
          .from("jobs")
          .select("id")
          .eq("estimate_id", estimateId)
          .eq("is_current_version", true)
          .maybeSingle();
        if (curErr) throw new Error(curErr.message);
        if (!curJob) {
          setLoaded(true);
          return;
        }
        const jid = (curJob as { id: string }).id;

        const { data: job, error: jobErr } = await supabase
          .from("jobs")
          .select(
            "id, finish_large_format_tile, finish_normal_tile, finish_stone, tile_waste_pct, lf_grout_width_in, lf_tile_width_in, lf_tile_height_in, lf_waste_extra_pieces, vendor_note_granite, vendor_note_hdpe, vendor_note_gas, vendor_note_electric, vendor_note_plumbing",
          )
          .eq("id", jid)
          .maybeSingle();
        if (jobErr) throw new Error(jobErr.message);
        if (!job) {
          setLoaded(true);
          return;
        }
        if (cancelled) return;
        setJobId(jid);


        // Hydrate kitchen finish from jobs row
        const fKind: FinishKind = job.finish_stone
          ? "stone"
          : job.finish_normal_tile
            ? "normal_tile"
            : "large_format_tile";
        setFinish({
          kind: fKind,
          tile_waste_pct:
            job.tile_waste_pct != null
              ? String(Math.round(Number(job.tile_waste_pct) * 1000) / 10)
              : "",
          lf_grout_width_in:
            job.lf_grout_width_in != null ? String(job.lf_grout_width_in) : "",
          lf_tile_width_in:
            job.lf_tile_width_in != null ? String(job.lf_tile_width_in) : "",
          lf_tile_height_in:
            job.lf_tile_height_in != null ? String(job.lf_tile_height_in) : "",
          lf_waste_extra_pieces:
            job.lf_waste_extra_pieces != null ? String(job.lf_waste_extra_pieces) : "",
        });
        setVendorNotes({
          granite: (job.vendor_note_granite as string | null) ?? "",
          hdpe: (job.vendor_note_hdpe as string | null) ?? "",
          gas: (job.vendor_note_gas as string | null) ?? "",
          electric: (job.vendor_note_electric as string | null) ?? "",
          plumbing: (job.vendor_note_plumbing as string | null) ?? "",
        });

        // Backsplash row (both job types)
        const { data: bs, error: bsErr } = await supabase
          .from("job_backsplashes")
          .select("id, type, backsplash_height, total_width, grill_width, grill_height, ceiling_height, tile_waste_pct")
          .eq("job_id", jid)
          .maybeSingle();
        if (bsErr) throw new Error(bsErr.message);
        if (!cancelled) setBacksplash((bs as BacksplashRow | null) ?? null);

        // Manual inputs row (both job types) — covers schluter + countertop dims
        const { data: mi, error: miErr } = await supabase
          .from("job_manual_inputs")
          .select("schluter_sticks, granite_tops_sf, riser_width_in, riser_height_in")
          .eq("job_id", jid)
          .maybeSingle();
        if (miErr) throw new Error(miErr.message);
        if (!cancelled) {
          if (jtPath === "framed_finished") {
            setSchluterSticks(
              mi?.schluter_sticks != null ? String(mi.schluter_sticks) : "",
            );
          }
          setManualCt({
            granite_tops_sf:
              mi?.granite_tops_sf != null ? String(mi.granite_tops_sf) : "",
            riser_width_in:
              mi?.riser_width_in != null ? String(mi.riser_width_in) : "",
            riser_height_in:
              mi?.riser_height_in != null ? String(mi.riser_height_in) : "",
          });
        }

        // Countertop catalog + selection
        const [{ data: lvls, error: lvlErr }, { data: ctRow, error: ctErr }] =
          await Promise.all([
            supabase
              .from("countertop_levels")
              .select(
                "id, countertop_type, label, sort_order, default_price_per_sf, is_per_job_rate, is_default_selection, is_active",
              )
              .eq("is_active", true)
              .order("countertop_type")
              .order("sort_order"),
            supabase
              .from("job_countertop_selection")
              .select("countertop_level_id, price_per_sf")
              .eq("job_id", jid)
              .maybeSingle(),
          ]);
        if (lvlErr) throw new Error(lvlErr.message);
        if (ctErr) throw new Error(ctErr.message);
        if (cancelled) return;
        const levels = (lvls ?? []) as CountertopLevel[];
        setCtLevels(levels);
        if (ctRow?.countertop_level_id) {
          const lvl = levels.find((l) => l.id === ctRow.countertop_level_id);
          setCtSel({
            countertop_type: lvl?.countertop_type ?? "Granite",
            countertop_level_id: ctRow.countertop_level_id as string,
            price_per_sf:
              ctRow.price_per_sf != null ? String(ctRow.price_per_sf) : "",
          });
        } else {
          // Endowed-progress default: is_default_selection (Granite L3)
          const def =
            levels.find((l) => l.is_default_selection) ?? levels[0] ?? null;
          if (def) {
            setCtSel({
              countertop_type: def.countertop_type,
              countertop_level_id: def.id,
              price_per_sf: String(def.default_price_per_sf),
            });
          }
        }

        // Trades — tier catalogs (always) + per-version rows (presence = in scope)
        const [
          { data: eTiers, error: eTErr },
          { data: gTiers, error: gTErr },
          { data: eRow, error: eErr },
          { data: gRow, error: gErr },
          { data: pRow, error: pErr },
        ] = await Promise.all([
          supabase
            .from("electric_tiers")
            .select("id, label, sort_order, default_amount")
            .order("sort_order"),
          supabase.from("gas_tiers").select("*").order("sort_order"),
          supabase
            .from("job_electric")
            .select("electric_tier_id, tier_default_amount, amount, is_overridden")
            .eq("job_id", jid)
            .maybeSingle(),
          supabase
            .from("job_gas")
            .select("gas_tier_id, tier_default_amount, tier_trip_count, amount, is_overridden")
            .eq("job_id", jid)
            .maybeSingle(),
          supabase
            .from("job_plumbing")
            .select("amount, is_overridden, sink_material_id, faucet_material_id, faucet_allowance_amount")
            .eq("job_id", jid)
            .maybeSingle(),
        ]);
        if (eTErr) throw new Error(eTErr.message);
        if (gTErr) throw new Error(gTErr.message);
        if (eErr) throw new Error(eErr.message);
        if (gErr) throw new Error(gErr.message);
        if (pErr) throw new Error(pErr.message);
        if (cancelled) return;

        const eTiersList = (eTiers ?? []) as ElectricTier[];
        const gTiersList: GasTier[] = ((gTiers ?? []) as Array<Record<string, unknown>>).map((r) => ({
          id: r.id as string,
          label: r.label as string,
          sort_order: Number(r.sort_order ?? 0),
          default_amount: Number(r.default_amount ?? 0),
          trip_count:
            r.trip_count != null
              ? Number(r.trip_count)
              : r.default_trip_count != null
                ? Number(r.default_trip_count)
                : null,
        }));
        setElectricTiers(eTiersList);
        setGasTiers(gTiersList);

        if (eRow) {
          let etid = (eRow.electric_tier_id as string | null) ?? null;
          let tda = (eRow.tier_default_amount as number | null) ?? null;
          let amt = (eRow.amount as number | null) ?? null;
          let ovr = !!eRow.is_overridden;
          if (!etid) {
            const def =
              eTiersList.find((t) => /^basic$/i.test(t.label)) ??
              eTiersList.find((t) => /basic/i.test(t.label)) ??
              eTiersList[0] ?? null;
            if (def) {
              etid = def.id;
              tda = Number(def.default_amount);
              amt = Number(def.default_amount);
              ovr = false;
            }
          }
          setElectric({
            electric_tier_id: etid,
            tier_default_amount: tda,
            amount: amt == null ? "" : String(amt),
            is_overridden: ovr,
          });
        }

        if (gRow) {
          let gtid = (gRow.gas_tier_id as string | null) ?? null;
          let tda = (gRow.tier_default_amount as number | null) ?? null;
          let tcc = (gRow.tier_trip_count as number | null) ?? null;
          let amt = (gRow.amount as number | null) ?? null;
          let ovr = !!gRow.is_overridden;
          if (!gtid) {
            const def =
              gTiersList.find((t) => /single cooking/i.test(t.label)) ??
              gTiersList[0] ?? null;
            if (def) {
              gtid = def.id;
              tda = Number(def.default_amount);
              tcc = def.trip_count;
              amt = Number(def.default_amount);
              ovr = false;
            }
          }
          setGas({
            gas_tier_id: gtid,
            tier_default_amount: tda,
            tier_trip_count: tcc,
            amount: amt == null ? "" : String(amt),
            is_overridden: ovr,
          });
        }

        if (pRow) {
          const amt = (pRow.amount as number | null) ?? null;
          const ovr = !!pRow.is_overridden;
          const seeded = !ovr && (amt == null || amt === 0);
          // Resolve sku→id map for the four plumbing fixtures so we can render
          // selectors and (later) persist FK ids without keeping skus in state.
          const skus = [
            PLUMB_SKU.sinkStd, PLUMB_SKU.sinkFull,
            PLUMB_SKU.faucetStd, PLUMB_SKU.faucetAllow,
          ];
          const { data: pMats, error: pmErr } = await supabase
            .from("materials")
            .select("id, sku")
            .in("sku", skus);
          if (pmErr) throw new Error("materials (plumbing) read failed: " + pmErr.message);
          const skuById = new Map<string, string>();
          const idBySku: Record<string, string> = {};
          for (const m of pMats ?? []) {
            const id = m.id as string;
            const sku = m.sku as string;
            skuById.set(id, sku);
            idBySku[sku] = id;
          }
          setPlumbMatBySku(idBySku);
          const sinkSku = pRow.sink_material_id ? skuById.get(pRow.sink_material_id as string) : null;
          const faucetSku = pRow.faucet_material_id ? skuById.get(pRow.faucet_material_id as string) : null;
          const fAllow = (pRow.faucet_allowance_amount as number | null) ?? null;
          setPlumbing({
            amount: seeded ? String(PLUMBING_DEFAULT) : amt == null ? "" : String(amt),
            is_overridden: ovr,
            sink_choice: skuToSinkChoice(sinkSku),
            faucet_choice: skuToFaucetChoice(faucetSku),
            faucet_allowance_amount: fAllow == null ? "" : String(fAllow),
          });
        }

        // Electric add-ons — catalog + applied rows (only meaningful if electric in scope,
        // but catalog load is cheap and harmless either way).
        const [{ data: eAddCat, error: eACErr }, { data: eAddRows, error: eARErr }] =
          await Promise.all([
            supabase
              .from("electric_addons")
              .select("id, label, default_amount, unit, is_active")
              .eq("is_active", true)
              .order("label"),
            supabase
              .from("job_electric_addons")
              .select("id, electric_addon_id, label, amount, unit")
              .eq("job_id", jid)
              .order("label"),
          ]);
        if (eACErr) throw new Error(eACErr.message);
        if (eARErr) throw new Error(eARErr.message);
        if (!cancelled) {
          setElectricAddonsCatalog(
            ((eAddCat ?? []) as Array<Record<string, unknown>>).map((r) => ({
              id: r.id as string,
              label: r.label as string,
              default_amount: Number(r.default_amount ?? 0),
              unit: (r.unit as string | null) ?? null,
              is_active: !!r.is_active,
            })),
          );
          setElectricAddons(
            ((eAddRows ?? []) as Array<Record<string, unknown>>).map((r) => ({
              id: r.id as string,
              electric_addon_id: r.electric_addon_id as string,
              label: r.label as string,
              amount: r.amount == null ? "" : String(r.amount),
              unit: (r.unit as string | null) ?? null,
            })),
          );
        }

        // Appliances — catalog + brand markups + applied rows for this version
        const [
          { data: appCat, error: appCErr },
          { data: bMark, error: bMErr },
          { data: appRows, error: appRErr },
        ] = await Promise.all([
          supabase
            .from("appliance_catalog")
            .select("id, category, brand, item_name, model_number, gas_type, retail_price_map, needs_plumbing, is_active")
            .eq("is_active", true)
            .order("category")
            .order("brand")
            .order("item_name"),
          supabase.from("brand_markup").select("brand, dealer_discount_pct"),
          supabase
            .from("job_appliances")
            .select("id, appliance_id, category, brand, item_name, model_number, gas_type, retail_price_map, needs_plumbing, quantity")
            .eq("job_id", jid)
            .order("item_name"),
        ]);
        if (appCErr) throw new Error(appCErr.message);
        if (bMErr) throw new Error(bMErr.message);
        if (appRErr) throw new Error(appRErr.message);
        if (!cancelled) {
          setAppliancesCatalog(
            ((appCat ?? []) as Array<Record<string, unknown>>).map((r) => ({
              id: r.id as string,
              category: (r.category as string) ?? "",
              brand: (r.brand as string) ?? "",
              item_name: (r.item_name as string) ?? "",
              model_number: (r.model_number as string | null) ?? null,
              gas_type: (r.gas_type as string | null) ?? null,
              retail_price_map: Number(r.retail_price_map ?? 0),
              needs_plumbing: !!r.needs_plumbing,
            })),
          );
          const bm: Record<string, number | null> = {};
          for (const r of (bMark ?? []) as Array<Record<string, unknown>>) {
            bm[r.brand as string] =
              r.dealer_discount_pct == null ? null : Number(r.dealer_discount_pct);
          }
          setBrandMarkups(bm);
          setAppliances(
            ((appRows ?? []) as Array<Record<string, unknown>>).map((r) => ({
              id: r.id as string,
              appliance_id: (r.appliance_id as string | null) ?? null,
              category: (r.category as string | null) ?? null,
              brand: (r.brand as string | null) ?? null,
              item_name: (r.item_name as string) ?? "",
              model_number: (r.model_number as string | null) ?? null,
              gas_type: (r.gas_type as string | null) ?? null,
              retail_price_map: Number(r.retail_price_map ?? 0),
              needs_plumbing: !!r.needs_plumbing,
              quantity: Number(r.quantity ?? 1),
            })),
          );
        }

        // Labor — MANY rows per version. Per-version adjustment now lives on
        // jobs.labor_difficulty_travel_adjustment. Seed default rows for this
        // job type ONLY when the version has no rows yet.
        const [{ data: lRows, error: lErr }, { data: adjRow, error: adjErr }] =
          await Promise.all([
            supabase
              .from("job_labor")
              .select("id, label, labor_days, day_rate, labor_total, sort_order")
              .eq("job_id", jid)
              .order("sort_order"),
            supabase
              .from("jobs")
              .select("labor_difficulty_travel_adjustment")
              .eq("id", jid)
              .maybeSingle(),
          ]);
        if (lErr) throw new Error(lErr.message);
        if (adjErr) throw new Error(adjErr.message);
        if (!cancelled) {
          const adjRaw = (adjRow as { labor_difficulty_travel_adjustment: number | null } | null)
            ?.labor_difficulty_travel_adjustment;
          const adjStr = adjRaw == null ? String(LABOR_ADJ_DEFAULT) : String(adjRaw);
          const rowsFromDb: LaborRow[] = ((lRows ?? []) as Array<Record<string, unknown>>).map(
            (r, i) => ({
              id: r.id as string,
              label: ((r.label as string | null) ?? "").trim() || "Labor",
              labor_days: r.labor_days == null ? "" : String(r.labor_days),
              day_rate:
                r.day_rate == null ? String(LABOR_DAY_RATE_DEFAULT) : String(r.day_rate),
              sort_order: r.sort_order == null ? i : Number(r.sort_order),
              _isNew: false,
            }),
          );

          // Remodel/Other backfill: ensure a labor row exists for every category.
          // Preserve any existing labor row (never wipe entered data).
          let mergedRows = rowsFromDb;
          if (jt === "Remodel" || jt === "Other") {
            const { data: catRows } = await supabase
              .from("job_categories")
              .select("name, sort_order")
              .eq("job_id", jid)
              .order("sort_order", { ascending: true });
            const existingLabels = new Set(rowsFromDb.map((r) => r.label));
            const nextSortBase =
              rowsFromDb.reduce((m, r) => Math.max(m, r.sort_order), -1) + 1;
            const missing: LaborRow[] = [];
            let n = 0;
            for (const c of (catRows ?? []) as Array<{ name: string; sort_order: number | null }>) {
              const name = (c.name ?? "").trim();
              if (!name || existingLabels.has(name)) continue;
              missing.push({
                id: makeTmpId(),
                label: name,
                labor_days: "",
                day_rate: String(LABOR_DAY_RATE_DEFAULT),
                sort_order: nextSortBase + n,
                _isNew: true,
              });
              n += 1;
            }
            if (missing.length > 0) mergedRows = [...rowsFromDb, ...missing];
          }

          if (mergedRows.length > 0 || rowsFromDb.length > 0) {
            setLabor({
              rows: mergedRows,
              adjustment: adjStr,
              loadedIds: rowsFromDb.map((r) => r.id),
            });
          } else {
            setLabor({
              rows: seedLaborRows(jt),
              adjustment: adjStr,
              loadedIds: [],
            });
          }
        }










        if (jtPath === "framed_finished") {
          const [{ data: cabs }, { data: backs }, { data: cols }] = await Promise.all([
            supabase
              .from("job_cabinets")
              .select("id, position, kind, height, depth, width, uprights, returns, width_count, linear_to_finish, corner_count")
              .eq("job_id", jid)
              .order("position"),
            supabase
              .from("job_backwalls")
              .select("id, position, height, width, uprights, linear_to_finish, corner_count")
              .eq("job_id", jid)
              .order("position"),
            supabase
              .from("job_columns")
              .select("id, position, height, support_bracket_length, support_bracket_count")
              .eq("job_id", jid)
              .order("position"),
          ]);
          if (cancelled) return;
          setCabinets((cabs ?? []) as CabinetRow[]);
          setBackwalls((backs ?? []) as BackwallRow[]);
          setColumns((cols ?? []) as ColumnRow[]);
        } else if (jtPath === "hdpe_composite") {
          const [{ data: cc }, { data: hi }] = await Promise.all([
            supabase
              .from("cabinetry_catalog")
              .select("id, product_name, price_per_lf")
              .eq("is_active", true)
              .order("product_name"),
            supabase
              .from("hdpe_job_inputs")
              .select("cabinetry_catalog_id, total_linear_feet, price_per_lf_snapshot, color, door_style, handle, drawer_count, trash_pullout_count, cabinet_hardware_allowance_amount, pvc_ledger_included")
              .eq("job_id", jid)
              .maybeSingle(),
          ]);
          if (cancelled) return;
          setCabCat((cc ?? []) as CabCat[]);
          if (hi) {
            const row = hi as Record<string, unknown>;
            setHdpe({
              cabinetry_catalog_id: (row.cabinetry_catalog_id as string) ?? "",
              total_linear_feet:
                row.total_linear_feet != null ? String(row.total_linear_feet) : "",
              price_per_lf_snapshot: (row.price_per_lf_snapshot as number | null) ?? null,
              color: (row.color as string | null) ?? "",
              door_style: (row.door_style as string | null) ?? "",
              handle: (row.handle as string | null) ?? "",
              drawer_count: row.drawer_count != null ? String(row.drawer_count) : "",
              trash_pullout_count:
                row.trash_pullout_count != null ? String(row.trash_pullout_count) : "",
              cabinet_hardware_allowance_amount:
                row.cabinet_hardware_allowance_amount != null
                  ? String(row.cabinet_hardware_allowance_amount)
                  : "",
              pvc_ledger_included: !!row.pvc_ledger_included,
            });
          } else {
            setHdpe((prev) => ({
              ...prev,
              cabinet_hardware_allowance_amount: "300",
            }));
          }
        }
      } catch (e) {
        const err = e as { message?: string };
        setError(err.message ?? "Load failed");
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [estimateId]);

  const cabinets22 = useMemo(() => cabinets.filter((c) => c.kind === "2x2"), [cabinets]);
  const cabinets23 = useMemo(() => cabinets.filter((c) => c.kind === "2x3"), [cabinets]);

  const updateCabinet = (id: string, patch: Partial<CabinetRow>) =>
    setCabinets((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const updateBackwall = (id: string, patch: Partial<BackwallRow>) =>
    setBackwalls((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const updateColumn = (id: string, patch: Partial<ColumnRow>) =>
    setColumns((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  // ---- Copy-on-write ------------------------------------------------------
  // The first actual write in this session forks a new minor version (drafts
  // included). Local row ids are re-pointed at the clone's rows so in-flight
  // edits land on the new version, not the frozen one.
  const jobIdRef = useRef<string | null>(null);
  useEffect(() => {
    jobIdRef.current = jobId;
  }, [jobId]);
  const forkInFlight = useRef<Promise<WritableJob | null> | null>(null);

  const remapLocalIds = useCallback((map: ChildIdMap) => {
    const m = (t: string, id: string) => map[t]?.[id] ?? id;
    setCabinets((rs) => rs.map((r) => ({ ...r, id: m("job_cabinets", r.id) })));
    setBackwalls((rs) => rs.map((r) => ({ ...r, id: m("job_backwalls", r.id) })));
    setColumns((rs) => rs.map((r) => ({ ...r, id: m("job_columns", r.id) })));
    setBacksplash((b) => (b ? { ...b, id: m("job_backsplashes", b.id) } : b));
    setElectricAddons((rs) => rs.map((r) => ({ ...r, id: m("job_electric_addons", r.id) })));
    setAppliances((rs) => rs.map((r) => ({ ...r, id: m("job_appliances", r.id) })));
    setJacketMeta((prev) => {
      const next: Record<string, JacketMetaEntry> = {};
      for (const [k, v] of Object.entries(prev)) {
        next[m("job_appliances", k)] = {
          ...v,
          grillRowId: m("job_appliances", v.grillRowId),
        };
      }
      return next;
    });
    setJacketSuggestion((s) =>
      s ? { ...s, grillRowId: m("job_appliances", s.grillRowId) } : s,
    );
    setLabor((prev) => ({
      rows: prev.rows.map((r) => (r._isNew ? r : { ...r, id: m("job_labor", r.id) })),
      adjustment: prev.adjustment,
      loadedIds: prev.loadedIds.map((id) => m("job_labor", id)),
    }));
  }, []);

  const ensureWritableJob = useCallback(async (): Promise<WritableJob | null> => {
    if (!estimateId || !jobIdRef.current) return null;
    if (forkInFlight.current) return forkInFlight.current;
    const p = (async (): Promise<WritableJob> => {
      const editable = await ensureEditableJob(estimateId);
      if (editable.forked) {
        if (editable.banner) setForkBanner(editable.banner);
        remapLocalIds(editable.idMap ?? {});
        jobIdRef.current = editable.jobId;
        setJobId(editable.jobId);
      }
      return {
        jobId: editable.jobId,
        idMap: editable.forked ? (editable.idMap ?? {}) : undefined,
      };
    })();
    forkInFlight.current = p;
    try {
      return await p;
    } finally {
      forkInFlight.current = null;
    }
  }, [estimateId, remapLocalIds, setForkBanner]);

  // Fingerprint of everything Details persists onto the version. A save whose
  // fingerprint matches the hydrated one is not an actual change, so it must
  // not fork a new version.
  const detailsSnap = useCallback(
    () =>
      JSON.stringify([
        cabinets, backwalls, columns, hdpe, finish, backsplash, schluterSticks,
        ctSel, manualCt, electric, gas, plumbing, labor.rows, labor.adjustment,
        vendorNotes,
      ]),
    [cabinets, backwalls, columns, hdpe, finish, backsplash, schluterSticks,
      ctSel, manualCt, electric, gas, plumbing, labor, vendorNotes],
  );
  const detailsSnapRef = useRef<string | null>(null);
  useEffect(() => {
    if (loaded && detailsSnapRef.current === null) detailsSnapRef.current = detailsSnap();
  }, [loaded, detailsSnap]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!estimateId || !jobIdRef.current) return true; // nothing to save yet

    setError(null);
    try {
      const snapNow = detailsSnap();
      const changed = detailsSnapRef.current === null || snapNow !== detailsSnapRef.current;
      if (!changed) return true; // no-op save: never forks, never writes
      const fork = await ensureWritableJob();
      if (!fork) return true;
      const jobId = fork.jobId;
      const rid = (table: string, id: string) => fork.idMap?.[table]?.[id] ?? id;
      detailsSnapRef.current = snapNow;

      const path = getJobPath(jobType);
      if (path === "framed_finished") {
        for (const r of cabinets) {
          const { error: e } = await supabase
            .from("job_cabinets")
            .update({
              height: r.height,
              depth: r.depth,
              width: r.width,
              uprights: r.uprights,
              returns: r.returns,
              width_count: r.width_count,
              linear_to_finish: r.linear_to_finish,
              corner_count: r.corner_count,
            })
            .eq("id", rid("job_cabinets", r.id));
          if (e) throw new Error("job_cabinets update failed: " + e.message);
        }
        for (const r of backwalls) {
          const { error: e } = await supabase
            .from("job_backwalls")
            .update({
              height: r.height,
              width: r.width,
              uprights: r.uprights,
              linear_to_finish: r.linear_to_finish,
              corner_count: r.corner_count,
            })
            .eq("id", rid("job_backwalls", r.id));
          if (e) throw new Error("job_backwalls update failed: " + e.message);
        }
        for (const r of columns) {
          const { error: e } = await supabase
            .from("job_columns")
            .update({
              height: r.height,
              support_bracket_length: r.support_bracket_length,
              support_bracket_count: r.support_bracket_count,
            })
            .eq("id", rid("job_columns", r.id));
          if (e) throw new Error("job_columns update failed: " + e.message);
        }

        // Persist Kitchen finish to current jobs row
        const isLF = finish.kind === "large_format_tile";
        const pctNum =
          finish.tile_waste_pct === "" ? null : Number(finish.tile_waste_pct) / 100;
        const numOrNull = (s: string) => (s === "" ? null : Number(s));
        const { error: jErr } = await supabase
          .from("jobs")
          .update({
            finish_large_format_tile: finish.kind === "large_format_tile",
            finish_normal_tile: finish.kind === "normal_tile",
            finish_stone: finish.kind === "stone",
            tile_waste_pct: pctNum,
            lf_grout_width_in: null,
            lf_tile_width_in: isLF ? numOrNull(finish.lf_tile_width_in) : null,
            lf_tile_height_in: isLF ? numOrNull(finish.lf_tile_height_in) : null,
            lf_waste_extra_pieces: isLF ? numOrNull(finish.lf_waste_extra_pieces) : null,
          })
          .eq("id", jobId);
        if (jErr) throw new Error("jobs finish update failed: " + jErr.message);
      } else if (path === "hdpe_composite") {
        // Auto-derive the cabinetry catalog id from the project type.
        const derivedCatalogId =
          pickHdpeCatalogId(jobType, cabCat) ?? hdpe.cabinetry_catalog_id ?? null;
        const chosen = cabCat.find((c) => c.id === derivedCatalogId);
        const lfNum = hdpe.total_linear_feet === "" ? null : Number(hdpe.total_linear_feet);
        const snapshot = chosen ? Number(chosen.price_per_lf) : hdpe.price_per_lf_snapshot;
        const { data: existing } = await supabase
          .from("hdpe_job_inputs")
          .select("job_id")
          .eq("job_id", jobId)
          .maybeSingle();
        const numOrNullStr = (s: string) => (s === "" ? null : Number(s));
        const payload = {
          job_id: jobId,
          cabinetry_catalog_id: derivedCatalogId,
          total_linear_feet: lfNum,
          price_per_lf_snapshot: snapshot,
          color: hdpe.color || null,
          door_style: hdpe.door_style || null,
          handle: hdpe.handle || null,
          drawer_count: numOrNullStr(hdpe.drawer_count),
          trash_pullout_count: numOrNullStr(hdpe.trash_pullout_count),
          cabinet_hardware_allowance_amount: numOrNullStr(hdpe.cabinet_hardware_allowance_amount),
          pvc_ledger_included: hdpe.pvc_ledger_included,
        };
        if (!existing) {
          const { error: e } = await supabase.from("hdpe_job_inputs").insert(payload);
          if (e) throw new Error("hdpe_job_inputs insert failed: " + e.message);
        } else {
          const { error: e } = await supabase
            .from("hdpe_job_inputs")
            .update(payload)
            .eq("job_id", jobId);
          if (e) throw new Error("hdpe_job_inputs update failed: " + e.message);
        }
        if (chosen) {
          setHdpe((h) => ({
            ...h,
            cabinetry_catalog_id: derivedCatalogId ?? "",
            price_per_lf_snapshot: Number(chosen.price_per_lf),
          }));
        }
      }
      // path === "blank": no structure/finish/HDPE persistence.

      // Backsplash dimensions — both job types, only when a row exists
      if (backsplash) {
        const hasGrill =
          backsplash.type === "A" || backsplash.type === "C" || backsplash.type === "D";
        const hasCeiling = backsplash.type === "C" || backsplash.type === "D";
        const hasTile = backsplash.type === "B" || backsplash.type === "C";
        const { error: bsErr } = await supabase
          .from("job_backsplashes")
          .update({
            backsplash_height: backsplash.backsplash_height,
            total_width: backsplash.total_width,
            grill_width: hasGrill ? backsplash.grill_width : null,
            grill_height: hasGrill ? backsplash.grill_height : null,
            ceiling_height: hasCeiling ? backsplash.ceiling_height : null,
            tile_waste_pct: hasTile ? backsplash.tile_waste_pct : null,
          })
          .eq("id", rid("job_backsplashes", backsplash.id));
        if (bsErr) throw new Error("job_backsplashes update failed: " + bsErr.message);
      }

      // job_manual_inputs (1:1 with version) — upsert schluter + countertop dims
      // together so we don't clobber sibling columns.
      {
        const numOrNull = (s: string) => (s === "" ? null : Number(s));
        const sticksNum =
          schluterSticks === "" ? null : parseInt(schluterSticks, 10);
        const manualPatch: Record<string, number | null> = {
          granite_tops_sf: numOrNull(manualCt.granite_tops_sf),
          riser_width_in: numOrNull(manualCt.riser_width_in),
          riser_height_in: numOrNull(manualCt.riser_height_in),
        };
        if (path === "framed_finished") {
          manualPatch.schluter_sticks = sticksNum;
        }
        const { data: miExisting } = await supabase
          .from("job_manual_inputs")
          .select("job_id")
          .eq("job_id", jobId)
          .maybeSingle();
        if (!miExisting) {
          const { error: e } = await supabase
            .from("job_manual_inputs")
            .insert({ job_id: jobId, ...manualPatch });
          if (e) throw new Error("job_manual_inputs insert failed: " + e.message);
        } else {
          const { error: e } = await supabase
            .from("job_manual_inputs")
            .update(manualPatch)
            .eq("job_id", jobId);
          if (e) throw new Error("job_manual_inputs update failed: " + e.message);
        }
      }

      // Countertop selection — frozen snapshot rate per version
      if (ctSel && ctSel.countertop_level_id) {
        const lvl = ctLevels.find((l) => l.id === ctSel.countertop_level_id);
        const effectiveRate = lvl?.is_per_job_rate
          ? ctSel.price_per_sf === ""
            ? null
            : Number(ctSel.price_per_sf)
          : (lvl?.default_price_per_sf ?? null);
        const payload = {
          job_id: jobId,
          countertop_level_id: ctSel.countertop_level_id,
          price_per_sf: effectiveRate,
        };
        const { data: ctExisting } = await supabase
          .from("job_countertop_selection")
          .select("job_id")
          .eq("job_id", jobId)
          .maybeSingle();
        if (!ctExisting) {
          const { error: e } = await supabase
            .from("job_countertop_selection")
            .insert(payload);
          if (e) throw new Error("job_countertop_selection insert failed: " + e.message);
        } else {
          const { error: e } = await supabase
            .from("job_countertop_selection")
            .update(payload)
            .eq("job_id", jobId);
          if (e) throw new Error("job_countertop_selection update failed: " + e.message);
        }
      }

      // Trades — update only (rows are created/deleted in Setup)
      if (electric) {
        const amtNum = electric.amount === "" ? null : Number(electric.amount);
        const { error: e } = await supabase
          .from("job_electric")
          .update({
            electric_tier_id: electric.electric_tier_id,
            tier_default_amount: electric.tier_default_amount,
            amount: amtNum,
            is_overridden: electric.is_overridden,
          })
          .eq("job_id", jobId);
        if (e) throw new Error("job_electric update failed: " + e.message);
      }
      if (gas) {
        const amtNum = gas.amount === "" ? null : Number(gas.amount);
        const { error: e } = await supabase
          .from("job_gas")
          .update({
            gas_tier_id: gas.gas_tier_id,
            tier_default_amount: gas.tier_default_amount,
            tier_trip_count: gas.tier_trip_count,
            amount: amtNum,
            is_overridden: gas.is_overridden,
          })
          .eq("job_id", jobId);
        if (e) throw new Error("job_gas update failed: " + e.message);
      }
      if (plumbing) {
        const amtNum = plumbing.amount === "" ? null : Number(plumbing.amount);
        const sinkSku = sinkChoiceToSku(plumbing.sink_choice);
        const faucetSku = faucetChoiceToSku(plumbing.faucet_choice);
        const sinkId = sinkSku ? (plumbMatBySku[sinkSku] ?? null) : null;
        const faucetId = faucetSku ? (plumbMatBySku[faucetSku] ?? null) : null;
        const fAllow =
          plumbing.faucet_choice === "allowance" && plumbing.faucet_allowance_amount !== ""
            ? Number(plumbing.faucet_allowance_amount)
            : null;
        const { error: e } = await supabase
          .from("job_plumbing")
          .update({
            amount: amtNum,
            is_overridden: plumbing.is_overridden,
            sink_material_id: sinkId,
            faucet_material_id: faucetId,
            faucet_allowance_amount: fAllow,
          })
          .eq("job_id", jobId);
        if (e) throw new Error("job_plumbing update failed: " + e.message);
      }

      // Labor — MANY rows per version + one per-version adjustment on jobs.
      {
        const numOrNull = (s: string) => (s === "" ? null : Number(s));
        // 1) delete rows previously loaded that the owner removed
        const currentPersistedIds = new Set(
          labor.rows.filter((r) => !r._isNew).map((r) => r.id),
        );
        const toDelete = labor.loadedIds.filter((id) => !currentPersistedIds.has(id));
        if (toDelete.length > 0) {
          const { error: e } = await supabase
            .from("job_labor")
            .delete()
            .in("id", toDelete.map((id) => rid("job_labor", id)));
          if (e) throw new Error("job_labor delete failed: " + e.message);
        }
        // 2) insert / update each current row
        const insertedIdByTmp: Record<string, string> = {};
        for (const r of labor.rows) {
          const days = numOrNull(r.labor_days);
          const rate = numOrNull(r.day_rate);
          const total = days != null && rate != null ? days * rate : null;
          const label = (r.label ?? "").trim() || "Labor";
          const payload = {
            job_id: jobId,
            label,
            labor_days: days,
            day_rate: rate,
            labor_total: total,
            sort_order: r.sort_order,
          };
          if (r._isNew) {
            const { data: ins, error: e } = await supabase
              .from("job_labor")
              .insert(payload)
              .select("id")
              .single();
            if (e) throw new Error("job_labor insert failed: " + e.message);
            if (ins?.id) insertedIdByTmp[r.id] = ins.id as string;
          } else {
            const { error: e } = await supabase
              .from("job_labor")
              .update(payload)
              .eq("id", rid("job_labor", r.id));
            if (e) throw new Error("job_labor update failed: " + e.message);
          }
        }
        // 3) per-version adjustment on jobs
        const { error: eAdj } = await supabase
          .from("jobs")
          .update({
            labor_difficulty_travel_adjustment: numOrNull(labor.adjustment),
          })
          .eq("id", jobId);
        if (eAdj) throw new Error("jobs adjustment update failed: " + eAdj.message);
        // 4) sync local state — replace tmp ids with real ones and refresh loadedIds
        setLabor((prev) => {
          const next = prev.rows.map((r) =>
            r._isNew
              ? { ...r, id: insertedIdByTmp[r.id] ?? r.id, _isNew: false }
              : r,
          );
          return {
            rows: next,
            adjustment: prev.adjustment,
            loadedIds: next.map((r) => r.id),
          };
        });
      }

      // Vendor notes — five free-text fields on the current jobs row.
      {
        const norm = (s: string) => {
          const t = s.trim();
          return t === "" ? null : t;
        };
        const { error: eVN } = await supabase
          .from("jobs")
          .update({
            vendor_note_granite: norm(vendorNotes.granite),
            vendor_note_hdpe: norm(vendorNotes.hdpe),
            vendor_note_gas: norm(vendorNotes.gas),
            vendor_note_electric: norm(vendorNotes.electric),
            vendor_note_plumbing: norm(vendorNotes.plumbing),
          })
          .eq("id", jobId);
        if (eVN) throw new Error("jobs vendor notes update failed: " + eVN.message);
      }

      return true;
    } catch (e) {
      const err = e as { message?: string };
      setError(err.message ?? "Save failed");
      return false;
    }
  }, [estimateId, ensureWritableJob, detailsSnap, jobType, cabinets, backwalls, columns, cabCat, hdpe, finish, backsplash, schluterSticks, ctSel, ctLevels, manualCt, electric, gas, plumbing, plumbMatBySku, labor, vendorNotes]);

  useEffect(() => {
    registerSaver(save);
    return () => registerSaver(null);
  }, [registerSaver, save]);

  // Electric add-ons — immediate persistence (insert/update/delete)
  const addElectricAddon = useCallback(
    async (catalogId: string) => {
      const fork = await ensureWritableJob();
      if (!fork) return;
      const jobId = fork.jobId;
      const cat = electricAddonsCatalog.find((c) => c.id === catalogId);
      if (!cat) return;
      const payload = {
        job_id: jobId,
        electric_addon_id: cat.id,
        label: cat.label,
        amount: Number(cat.default_amount),
        unit: cat.unit,
      };
      const { data, error: e } = await supabase
        .from("job_electric_addons")
        .insert(payload)
        .select("id, electric_addon_id, label, amount, unit")
        .single();
      if (e) {
        setError("Add add-on failed: " + e.message);
        return;
      }
      setElectricAddons((prev) => [
        ...prev,
        {
          id: data.id as string,
          electric_addon_id: data.electric_addon_id as string,
          label: data.label as string,
          amount: data.amount == null ? "" : String(data.amount),
          unit: (data.unit as string | null) ?? null,
        },
      ]);
    },
    [ensureWritableJob, electricAddonsCatalog],
  );

  const updateElectricAddonAmount = useCallback(
    async (rowId: string, v: number | null) => {
      const fork = await ensureWritableJob();
      const id = fork?.idMap?.job_electric_addons?.[rowId] ?? rowId;
      setElectricAddons((prev) =>
        prev.map((r) => (r.id === id ? { ...r, amount: v == null ? "" : String(v) } : r)),
      );
      const { error: e } = await supabase
        .from("job_electric_addons")
        .update({ amount: v })
        .eq("id", id);
      if (e) setError("Add-on amount update failed: " + e.message);
    },
    [ensureWritableJob],
  );

  const removeElectricAddon = useCallback(async (rowId: string) => {
    const fork = await ensureWritableJob();
    const id = fork?.idMap?.job_electric_addons?.[rowId] ?? rowId;
    const { error: e } = await supabase
      .from("job_electric_addons")
      .delete()
      .eq("id", id);
    if (e) {
      setError("Remove add-on failed: " + e.message);
      return;
    }
    setElectricAddons((prev) => prev.filter((r) => r.id !== id));
  }, [ensureWritableJob]);

  // Appliances — immediate persistence (insert/update/delete)
  // Low-level insert from a catalog row, used by the normal add flow AND by
  // the jacket auto-match / picker. Returns the inserted JobApplianceRow.
  const insertApplianceFromCatalog = useCallback(
    async (c: ApplianceCatalogRow, quantity: number): Promise<JobApplianceRow | null> => {
      const fork = await ensureWritableJob();
      if (!fork) return null;
      const jobId = fork.jobId;
      const qty = Math.max(1, Math.floor(quantity || 1));
      const discSnap = c.brand && c.brand in brandMarkups ? brandMarkups[c.brand] : null;
      const payload = {
        job_id: jobId,
        appliance_id: c.id,
        category: c.category,
        brand: c.brand,
        item_name: c.item_name,
        model_number: c.model_number,
        gas_type: c.gas_type,
        retail_price_map: c.retail_price_map,
        needs_plumbing: c.needs_plumbing,
        quantity: qty,
        dealer_discount_pct: discSnap,
      };
      const { data, error: e } = await supabase
        .from("job_appliances")
        .insert(payload)
        .select(
          "id, appliance_id, category, brand, item_name, model_number, gas_type, retail_price_map, needs_plumbing, quantity",
        )
        .single();
      if (e) {
        setError("Add appliance failed: " + e.message);
        return null;
      }
      const row: JobApplianceRow = {
        id: data.id as string,
        appliance_id: (data.appliance_id as string | null) ?? null,
        category: (data.category as string | null) ?? null,
        brand: (data.brand as string | null) ?? null,
        item_name: (data.item_name as string) ?? "",
        model_number: (data.model_number as string | null) ?? null,
        gas_type: (data.gas_type as string | null) ?? null,
        retail_price_map: Number(data.retail_price_map ?? 0),
        needs_plumbing: !!data.needs_plumbing,
        quantity: Number(data.quantity ?? 1),
      };
      setAppliances((prev) => [...prev, row]);
      return row;
    },
    [ensureWritableJob, brandMarkups],
  );

  const addApplianceFromCatalog = useCallback(
    async (catalogId: string) => {
      const c = appliancesCatalog.find((x) => x.id === catalogId);
      if (!c) return;
      const grillRow = await insertApplianceFromCatalog(c, 1);
      if (!grillRow) return;

      // Jacket trigger: HDPE only, gas grill/griddle categories with a gas_type.
      if (getJobPath(jobType) !== "hdpe_composite") return;
      if (!isJacketTriggerCategory(grillRow.category) || !grillRow.gas_type) return;

      const jacketPool: JacketProduct[] = appliancesCatalog
        .filter((x) => x.category === "Insulating Jacket")
        .map((x) => ({
          id: x.id,
          brand: x.brand,
          itemName: x.item_name,
          modelNumber: x.model_number,
          retailPriceMap: x.retail_price_map,
        }));
      const ranking = rankJacketCandidates(
        { brand: grillRow.brand, itemName: grillRow.item_name, modelNumber: grillRow.model_number },
        jacketPool,
      );

      if (ranking.confident && ranking.ranked[0]) {
        const topId = ranking.ranked[0].jacket.id;
        const jacketCat = appliancesCatalog.find((x) => x.id === topId);
        if (jacketCat) {
          const jacketRow = await insertApplianceFromCatalog(jacketCat, grillRow.quantity);
          if (jacketRow) {
            setJacketMeta((m) => ({
              ...m,
              [jacketRow.id]: { autoMatched: true, ranking, grillRowId: grillRow.id },
            }));
          }
        }
      } else {
        setJacketSuggestion({
          grillRowId: grillRow.id,
          grillName: grillRow.item_name,
          brand: grillRow.brand ?? "",
          ranking,
        });
      }
    },
    [appliancesCatalog, insertApplianceFromCatalog, jobType],
  );


  const addCustomAppliance = useCallback(
    async (input: { category: string; item_name: string; retail_price_map: number; quantity: number }) => {
      const fork = await ensureWritableJob();
      if (!fork) return;
      const jobId = fork.jobId;
      const payload = {
        job_id: jobId,
        appliance_id: null,
        category: input.category || null,
        brand: null,
        item_name: input.item_name,
        model_number: null,
        gas_type: null,
        retail_price_map: input.retail_price_map,
        needs_plumbing: false,
        quantity: Math.max(0, Math.floor(input.quantity || 1)),
        dealer_discount_pct: null,
      };
      const { data, error: e } = await supabase
        .from("job_appliances")
        .insert(payload)
        .select(
          "id, appliance_id, category, brand, item_name, model_number, gas_type, retail_price_map, needs_plumbing, quantity",
        )
        .single();
      if (e) {
        setError("Add custom appliance failed: " + e.message);
        return;
      }
      setAppliances((prev) => [
        ...prev,
        {
          id: data.id as string,
          appliance_id: null,
          category: (data.category as string | null) ?? null,
          brand: null,
          item_name: (data.item_name as string) ?? "",
          model_number: null,
          gas_type: null,
          retail_price_map: Number(data.retail_price_map ?? 0),
          needs_plumbing: false,
          quantity: Number(data.quantity ?? 1),
        },
      ]);
    },
    [ensureWritableJob],
  );

  const updateApplianceQuantity = useCallback(
    async (rowId: string, v: number | null) => {
      const q = v == null ? 0 : Math.max(0, Math.floor(v));
      const fork = await ensureWritableJob();
      const id = fork?.idMap?.job_appliances?.[rowId] ?? rowId;
      setAppliances((prev) => prev.map((r) => (r.id === id ? { ...r, quantity: q } : r)));
      const { error: e } = await supabase
        .from("job_appliances")
        .update({ quantity: q })
        .eq("id", id);
      if (e) setError("Appliance quantity update failed: " + e.message);
    },
    [ensureWritableJob],
  );

  const removeAppliance = useCallback(async (rowId: string) => {
    const fork = await ensureWritableJob();
    const id = fork?.idMap?.job_appliances?.[rowId] ?? rowId;
    const { error: e } = await supabase
      .from("job_appliances")
      .delete()
      .eq("id", id);
    if (e) {
      setError("Remove appliance failed: " + e.message);
      return;
    }
    setAppliances((prev) => prev.filter((r) => r.id !== id));
    setJacketMeta((m) => {
      if (!(id in m)) return m;
      const { [id]: _drop, ...rest } = m;
      return rest;
    });
    setJacketSuggestion((s) => (s && s.grillRowId === id ? null : s));
  }, [ensureWritableJob]);

  // Pick a jacket from the not-confident prompt — add the row, clear the suggestion.
  const pickJacketForSuggestion = useCallback(
    async (jacketCatalogId: string) => {
      if (!jacketSuggestion) return;
      const jacketCat = appliancesCatalog.find((x) => x.id === jacketCatalogId);
      if (!jacketCat) return;
      const grill = appliances.find((r) => r.id === jacketSuggestion.grillRowId);
      const qty = grill?.quantity ?? 1;
      const row = await insertApplianceFromCatalog(jacketCat, qty);
      if (row) {
        setJacketMeta((m) => ({
          ...m,
          [row.id]: {
            autoMatched: false,
            ranking: jacketSuggestion.ranking,
            grillRowId: jacketSuggestion.grillRowId,
          },
        }));
      }
      setJacketSuggestion(null);
    },
    [jacketSuggestion, appliancesCatalog, appliances, insertApplianceFromCatalog],
  );

  const dismissJacketSuggestion = useCallback(() => setJacketSuggestion(null), []);

  // Swap an auto-matched jacket for another candidate from the same ranking.
  const swapJacket = useCallback(
    async (currentRowId: string, newJacketCatalogId: string) => {
      const meta = jacketMeta[currentRowId];
      if (!meta) return;
      const current = appliances.find((r) => r.id === currentRowId);
      const qty = current?.quantity ?? 1;
      const newCat = appliancesCatalog.find((x) => x.id === newJacketCatalogId);
      if (!newCat) return;
      // Delete the current jacket row, then insert the replacement.
      const fork = await ensureWritableJob();
      const curId = fork?.idMap?.job_appliances?.[currentRowId] ?? currentRowId;
      const { error: e } = await supabase
        .from("job_appliances")
        .delete()
        .eq("id", curId);
      if (e) {
        setError("Swap jacket failed: " + e.message);
        return;
      }
      setAppliances((prev) => prev.filter((r) => r.id !== curId));
      setJacketMeta((m) => {
        const { [curId]: _drop, ...rest } = m;
        return rest;
      });
      const row = await insertApplianceFromCatalog(newCat, qty);
      if (row) {
        setJacketMeta((m) => ({
          ...m,
          [row.id]: { autoMatched: false, ranking: meta.ranking, grillRowId: meta.grillRowId },
        }));
      }
    },
    [jacketMeta, appliances, appliancesCatalog, insertApplianceFromCatalog, ensureWritableJob],
  );







  if (!loaded) {
    return <div className="text-center text-[var(--brand-muted)] py-10">Loading…</div>;
  }

  if (!estimateId) {
    return (
      <section className="mx-auto max-w-2xl rounded-[6px] border border-[var(--brand-border)] bg-white p-10 text-center shadow-[var(--shadow-card)]">
        <h1 className="font-display font-bold text-[28px] text-[#111]">Details</h1>
        <p className="mt-3 text-[14px] text-[var(--brand-muted)]">
          Finish Setup first to begin entering details.
        </p>
      </section>
    );
  }

  const path = getJobPath(jobType);
  const headerHelp =
    path === "framed_finished"
      ? "Enter dimensions for each piece configured in Setup."
      : path === "hdpe_composite"
        ? "Enter total linear feet — cabinetry rate is set by the project type."
        : "No structured takeoff for this project type — build it from custom line items below.";

  const sharedSections = (
    <>
      {(electric || gas || plumbing) && (
        <SectionGroup title="Trades">
          <TradesCard
            electric={electric}
            gas={gas}
            plumbing={plumbing}
            electricTiers={electricTiers}
            gasTiers={gasTiers}
            onElectricChange={setElectric}
            onGasChange={setGas}
            onPlumbingChange={setPlumbing}
            electricAddons={electricAddons}
            electricAddonsCatalog={electricAddonsCatalog}
            onAddElectricAddon={addElectricAddon}
            onUpdateElectricAddonAmount={updateElectricAddonAmount}
            onRemoveElectricAddon={removeElectricAddon}
            electricNote={vendorNotes.electric}
            onElectricNoteChange={(v) => setVendorNotes({ ...vendorNotes, electric: v })}
            gasNote={vendorNotes.gas}
            onGasNoteChange={(v) => setVendorNotes({ ...vendorNotes, gas: v })}
            plumbingNote={vendorNotes.plumbing}
            onPlumbingNoteChange={(v) => setVendorNotes({ ...vendorNotes, plumbing: v })}
          />

        </SectionGroup>
      )}
      <SectionGroup title="Appliances">
        <AppliancesCard
          catalog={appliancesCatalog}
          brandMarkups={brandMarkups}
          applied={appliances}
          onAddFromCatalog={addApplianceFromCatalog}
          onAddCustom={addCustomAppliance}
          onUpdateQuantity={updateApplianceQuantity}
          onRemove={removeAppliance}
          jacketMeta={jacketMeta}
          jacketSuggestion={jacketSuggestion}
          onPickJacketSuggestion={pickJacketForSuggestion}
          onDismissJacketSuggestion={dismissJacketSuggestion}
          onSwapJacket={swapJacket}
        />
      </SectionGroup>
      <SectionGroup title="Labor">
        <LaborCard value={labor} onChange={(updater) => setLabor(updater)} />
      </SectionGroup>

    </>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-1">
        <h1 className="font-display font-bold text-[28px] text-[#111]">Details</h1>
        <p className="text-[14px] text-[var(--brand-muted)]">{headerHelp}</p>
        <p className="text-[12px] text-[var(--brand-muted)] italic">
          Tip: type math right in a cell — e.g. <span className="font-mono not-italic">96 + 24 - 6</span> — and it calculates when you click away.
        </p>
      </header>



      {error && (
        <div className="rounded-[4px] border border-[#d64545]/40 bg-[#d64545]/10 px-4 py-3 text-[13px] text-[#a52a2a]">
          {error}
        </div>
      )}

      {path === "framed_finished" && (
        <>
          <SectionGroup title="Kitchen finish">
            <FinishCard
              value={finish}
              onChange={(p) => setFinish((f) => ({ ...f, ...p }))}
              hasTile={finish.kind === "normal_tile"}
            />
          </SectionGroup>
          {cabinets22.length > 0 && (
            <SectionGroup title="2×2 Cabinets">
              {cabinets22.map((r, i) => (
                <CabinetCard
                  key={r.id}
                  title={`2×2 Cabinet ${i + 1}`}
                  note={r.position === 1 ? "Includes the grill/sink support framing (added once per job)." : undefined}
                  row={r}
                  onChange={(patch) => updateCabinet(r.id, patch)}
                />
              ))}
            </SectionGroup>
          )}
          {cabinets23.length > 0 && (
            <SectionGroup title="2×3 Cabinets">
              {cabinets23.map((r, i) => (
                <CabinetCard
                  key={r.id}
                  title={`2×3 Cabinet ${i + 1}`}
                  note={r.position === 1 ? "Includes the grill/sink support framing (added once per job)." : undefined}
                  row={r}
                  onChange={(patch) => updateCabinet(r.id, patch)}
                />
              ))}
            </SectionGroup>
          )}
          {backwalls.length > 0 && (
            <SectionGroup title="Backwalls">
              {backwalls.map((r, i) => (
                <BackwallCard
                  key={r.id}
                  title={`Backwall ${i + 1}`}
                  row={r}
                  onChange={(patch) => updateBackwall(r.id, patch)}
                />
              ))}
            </SectionGroup>
          )}
          {columns.length > 0 && (
            <SectionGroup title="Columns">
              {columns.map((r, i) => (
                <ColumnCard
                  key={r.id}
                  title={`Column ${i + 1}`}
                  row={r}
                  onChange={(patch) => updateColumn(r.id, patch)}
                />
              ))}
            </SectionGroup>
          )}
          {cabinets.length === 0 && backwalls.length === 0 && columns.length === 0 && (
            <EmptyHint>No structures configured in Setup. Go back and add some.</EmptyHint>
          )}
          {backsplash && (
            <SectionGroup title="Backsplash dimensions">
              <BacksplashCard
                row={backsplash}
                onChange={(patch) => setBacksplash((b) => (b ? { ...b, ...patch } : b))}
              />
            </SectionGroup>
          )}
          <SectionGroup title="Schluter">
            <SchluterCard
              value={schluterSticks}
              onChange={setSchluterSticks}
            />
          </SectionGroup>
          <SectionGroup title="Countertop">
            <CountertopCard
              levels={ctLevels}
              sel={ctSel}
              onSelChange={setCtSel}
              manual={manualCt}
              onManualChange={(p) => setManualCt((m) => ({ ...m, ...p }))}
            />
            <VendorNoteCard
              title="Granite vendor note"
              value={vendorNotes.granite}
              onChange={(v) => setVendorNotes({ ...vendorNotes, granite: v })}
            />
          </SectionGroup>

          {sharedSections}
        </>
      )}

      {path === "hdpe_composite" && (
        <>
          <HdpeCard
            value={hdpe}
            onChange={(patch) => setHdpe((h) => ({ ...h, ...patch }))}
          />
          <VendorNoteCard
            title="HDPE vendor note"
            value={vendorNotes.hdpe}
            onChange={(v) => setVendorNotes({ ...vendorNotes, hdpe: v })}
          />
          {backsplash && (
            <SectionGroup title="Backsplash dimensions">
              <BacksplashCard
                row={backsplash}
                onChange={(patch) => setBacksplash((b) => (b ? { ...b, ...patch } : b))}
              />
            </SectionGroup>
          )}
          <SectionGroup title="Countertop">
            <CountertopCard
              levels={ctLevels}
              sel={ctSel}
              onSelChange={setCtSel}
              manual={manualCt}
              onManualChange={(p) => setManualCt((m) => ({ ...m, ...p }))}
            />
            <VendorNoteCard
              title="Granite vendor note"
              value={vendorNotes.granite}
              onChange={(v) => setVendorNotes({ ...vendorNotes, granite: v })}
            />
          </SectionGroup>

          {sharedSections}
        </>
      )}

      {path === "blank" && (
        <>
          <SectionGroup title="Custom categories">
            {jobId ? (
              <CategoryBuilder
                jobId={jobId}
                ensureWritable={ensureWritableJob}
                jobType={jobType}
                laborRows={labor.rows}
                onLaborCategoryAdd={(name) =>
                  setLabor((prev) => {
                    if (prev.rows.some((r) => r.label === name)) return prev;
                    const nextSort =
                      prev.rows.reduce((m, r) => Math.max(m, r.sort_order), -1) + 1;
                    return {
                      ...prev,
                      rows: [
                        ...prev.rows,
                        {
                          id: makeTmpId(),
                          label: name,
                          labor_days: "",
                          day_rate: String(LABOR_DAY_RATE_DEFAULT),
                          sort_order: nextSort,
                          _isNew: true,
                        },
                      ],
                    };
                  })
                }
                onLaborCategoryRename={(oldName, newName) =>
                  setLabor((prev) => ({
                    ...prev,
                    rows: prev.rows.map((r) =>
                      r.label === oldName ? { ...r, label: newName } : r,
                    ),
                  }))
                }
                onLaborCategoryDelete={(name) =>
                  setLabor((prev) => ({
                    ...prev,
                    rows: prev.rows.filter((r) => r.label !== name),
                  }))
                }
              />
            ) : (
              <div className="rounded-[4px] border border-dashed border-[var(--brand-border)] bg-white px-4 py-6 text-[14px] text-[var(--brand-muted)]">
                Loading…
              </div>
            )}
          </SectionGroup>
          {sharedSections}
        </>
      )}
    </div>
  );
}

/* ---------- cards ---------- */

function SectionGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <h2 className="font-display font-bold text-[18px] text-[#111]">{title}</h2>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function CardShell({
  title,
  note,
  complete,
  children,
}: {
  title: string;
  note?: string;
  complete: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-6 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between mb-1">
        <h3 className="font-display font-bold text-[16px] text-[#111]">{title}</h3>
        {complete && (
          <span
            className="inline-flex items-center gap-1.5 text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[#04bcbc]"
            aria-label="Card complete"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
            Complete
          </span>
        )}
      </div>
      {note && <p className="text-[12px] text-[var(--brand-muted)] mb-4">{note}</p>}
      <div className={note ? "" : "mt-4"}>{children}</div>
    </section>
  );
}

function CabinetCard({
  title,
  note,
  row,
  onChange,
}: {
  title: string;
  note?: string;
  row: CabinetRow;
  onChange: (p: Partial<CabinetRow>) => void;
}) {
  const fields: Array<[string, keyof CabinetRow, "decimal" | "integer"]> = [
    ["Height (in)", "height", "decimal"],
    ["Depth (in)", "depth", "decimal"],
    ["Width (in)", "width", "decimal"],
    ["# Uprights", "uprights", "integer"],
    ["# Returns", "returns", "integer"],
    ["# of Width", "width_count", "integer"],
    ["Linear to be Finished (in)", "linear_to_finish", "decimal"],
    ["# Corners in Cabinet", "corner_count", "integer"],
  ];
  const complete = fields.every(([, k]) => row[k] != null && row[k] !== "");
  return (
    <CardShell title={title} note={note} complete={complete}>
      <FieldGrid>
        {fields.map(([label, key, kind]) => (
          <NumberField
            key={key}
            label={label}
            value={row[key] as number | null}
            integer={kind === "integer"}
            onChange={(v) => onChange({ [key]: v } as Partial<CabinetRow>)}
          />
        ))}
      </FieldGrid>
    </CardShell>
  );
}

function BackwallCard({
  title,
  row,
  onChange,
}: {
  title: string;
  row: BackwallRow;
  onChange: (p: Partial<BackwallRow>) => void;
}) {
  const fields: Array<[string, keyof BackwallRow, "decimal" | "integer"]> = [
    ["Height (in)", "height", "decimal"],
    ["Width (in)", "width", "decimal"],
    ["# Uprights", "uprights", "integer"],
    ["Linear to be Finished (in)", "linear_to_finish", "decimal"],
    ["# Corners", "corner_count", "integer"],
  ];
  const complete = fields.every(([, k]) => row[k] != null && row[k] !== "");
  return (
    <CardShell title={title} complete={complete}>
      <FieldGrid>
        {fields.map(([label, key, kind]) => (
          <NumberField
            key={key}
            label={label}
            value={row[key] as number | null}
            integer={kind === "integer"}
            onChange={(v) => onChange({ [key]: v } as Partial<BackwallRow>)}
          />
        ))}
      </FieldGrid>
    </CardShell>
  );
}

function ColumnCard({
  title,
  row,
  onChange,
}: {
  title: string;
  row: ColumnRow;
  onChange: (p: Partial<ColumnRow>) => void;
}) {
  const fields: Array<[string, keyof ColumnRow, "decimal" | "integer"]> = [
    ["Height (in)", "height", "decimal"],
    ["Support Bracket Length (in)", "support_bracket_length", "decimal"],
    ["# Support Brackets", "support_bracket_count", "integer"],
  ];
  const complete = fields.every(([, k]) => row[k] != null && row[k] !== "");
  return (
    <CardShell title={title} complete={complete}>
      <FieldGrid>
        {fields.map(([label, key, kind]) => (
          <NumberField
            key={key}
            label={label}
            value={row[key] as number | null}
            integer={kind === "integer"}
            onChange={(v) => onChange({ [key]: v } as Partial<ColumnRow>)}
          />
        ))}
      </FieldGrid>
    </CardShell>
  );
}

function HdpeCard({
  value,
  onChange,
}: {
  value: HdpeInputs;
  onChange: (p: Partial<HdpeInputs>) => void;
}) {
  const complete = value.total_linear_feet !== "";
  return (
    <CardShell title="Cabinetry" complete={complete}>
      <div className="space-y-4">
        <div className="max-w-xs">
          <FormulaNumberInput
            label="Total Linear Feet"
            value={value.total_linear_feet === "" ? null : Number(value.total_linear_feet)}
            opts={{ min: 0 }}
            onCommit={(v) => onChange({ total_linear_feet: v == null ? "" : String(v) })}
          />
        </div>


        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <TextField label="Color" value={value.color} onChange={(v) => onChange({ color: v })} />
          <TextField label="Door Style" value={value.door_style} onChange={(v) => onChange({ door_style: v })} />
          <TextField label="Handle" value={value.handle} onChange={(v) => onChange({ handle: v })} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormulaNumberInput
            label="# of Drawers"
            value={value.drawer_count === "" ? null : Number(value.drawer_count)}
            opts={{ min: 0, integer: true }}
            onCommit={(v) => onChange({ drawer_count: v == null ? "" : String(v) })}
          />
          <FormulaNumberInput
            label="# of Trash Pullouts"
            value={value.trash_pullout_count === "" ? null : Number(value.trash_pullout_count)}
            opts={{ min: 0, integer: true }}
            onCommit={(v) => onChange({ trash_pullout_count: v == null ? "" : String(v) })}
          />
          <FormulaNumberInput
            label="Cabinet Hardware Allowance ($)"
            value={value.cabinet_hardware_allowance_amount === "" ? null : Number(value.cabinet_hardware_allowance_amount)}
            opts={{ min: 0 }}
            onCommit={(v) =>
              onChange({ cabinet_hardware_allowance_amount: v == null ? "" : String(v) })
            }
          />
        </div>

        <label className="flex items-center gap-2 text-[14px]">
          <input
            type="checkbox"
            checked={value.pvc_ledger_included}
            onChange={(e) => onChange({ pvc_ledger_included: e.target.checked })}
          />
          Include PVC Ledger
        </label>
      </div>
    </CardShell>
  );
}

function TextField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
      />
    </div>
  );
}


function FinishCard({
  value,
  onChange,
  hasTile,
}: {
  value: FinishInputs;
  onChange: (p: Partial<FinishInputs>) => void;
  hasTile: boolean;
}) {
  const isLF = value.kind === "large_format_tile";
  const lfComplete =
    !!value.lf_tile_width_in &&
    !!value.lf_tile_height_in &&
    !!value.lf_waste_extra_pieces;
  const complete = isLF ? lfComplete : true;
  return (
    <CardShell title="Kitchen finish" complete={complete}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label>Kitchen finish</Label>
          <select
            value={value.kind}
            onChange={(e) => onChange({ kind: e.target.value as FinishKind })}
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          >
            <option value="large_format_tile">Large-format Tile</option>
            <option value="normal_tile">Normal Tile</option>
            <option value="stone">Stone</option>
          </select>
        </div>
        {hasTile && (
          <FormulaNumberInput
            label="Tile waste %"
            value={
              value.tile_waste_pct === ""
                ? null
                : Math.round(Number(value.tile_waste_pct) * 10) / 10
            }
            opts={{ min: 0 }}
            suffix="%"
            placeholder="0"
            onCommit={(v) =>
              onChange({
                tile_waste_pct: v == null ? "" : String(Math.round(v * 10) / 10),
              })
            }
          />
        )}
      </div>

      {isLF && (
        <div className="mt-5 space-y-3">
          <div className="rounded-[4px] border border-[#d59a2a]/40 bg-[#fff6e3] px-3 py-2 text-[12px] text-[#8a5a00]">
            Needed to calculate large-format tile SF — the tile area reads 0 until these are filled.
          </div>
          <FieldGrid>
            <FormulaNumberInput
              label="Tile width (in)"
              value={value.lf_tile_width_in === "" ? null : Number(value.lf_tile_width_in)}
              opts={{ min: 0 }}
              onCommit={(v) => onChange({ lf_tile_width_in: v == null ? "" : String(v) })}
            />
            <FormulaNumberInput
              label="Tile height (in)"
              value={value.lf_tile_height_in === "" ? null : Number(value.lf_tile_height_in)}
              opts={{ min: 0 }}
              onCommit={(v) => onChange({ lf_tile_height_in: v == null ? "" : String(v) })}
            />
            <FormulaNumberInput
              label="Waste additional pieces"
              value={value.lf_waste_extra_pieces === "" ? null : Number(value.lf_waste_extra_pieces)}
              opts={{ integer: true, min: 0 }}
              onCommit={(v) => onChange({ lf_waste_extra_pieces: v == null ? "" : String(v) })}
            />
          </FieldGrid>
        </div>
      )}

    </CardShell>
  );
}

/* ---------- primitives ---------- */

function FieldGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">{children}</div>;
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="font-sans font-semibold uppercase tracking-[0.5px] text-[12px] text-[#5a6060]">
      {children}
    </label>
  );
}

function NumberField({
  label,
  value,
  integer,
  onChange,
}: {
  label: string;
  value: number | null;
  integer: boolean;
  onChange: (v: number | null) => void;
}) {
  return (
    <FormulaNumberInput
      label={label}
      value={value}
      opts={integer ? { integer: true, min: 0 } : { min: 0 }}
      onCommit={onChange}
    />
  );
}


function EmptyHint({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-[6px] border border-dashed border-[var(--brand-border)] bg-white p-10 text-center">
      <p className="text-[14px] text-[var(--brand-muted)]">{children}</p>
    </section>
  );
}

function BacksplashCard({
  row,
  onChange,
}: {
  row: BacksplashRow;
  onChange: (p: Partial<BacksplashRow>) => void;
}) {
  const hasGrill = row.type === "A" || row.type === "C" || row.type === "D";
  const hasCeiling = row.type === "C" || row.type === "D";
  const hasTile = row.type === "B" || row.type === "C";
  const required: Array<keyof BacksplashRow> = ["backsplash_height", "total_width"];
  if (hasGrill) required.push("grill_width", "grill_height");
  const complete = required.every((k) => row[k] != null);
  // Display decimal (e.g. 0.20) as percent (e.g. 20). Default to 20% when unset.
  const wasteDecimal = row.tile_waste_pct == null ? 0.2 : row.tile_waste_pct;
  const wastePctDisplay = Math.round(wasteDecimal * 1000) / 10;
  return (
    <CardShell title={`Backsplash (Type ${row.type})`} complete={complete}>
      <FieldGrid>
        <NumberField
          label="Backsplash height (in)"
          value={row.backsplash_height}
          integer={false}
          onChange={(v) => onChange({ backsplash_height: v })}
        />
        <NumberField
          label="Total width (in)"
          value={row.total_width}
          integer={false}
          onChange={(v) => onChange({ total_width: v })}
        />
        {hasGrill && (
          <>
            <NumberField
              label="Width behind grill (in)"
              value={row.grill_width}
              integer={false}
              onChange={(v) => onChange({ grill_width: v })}
            />
            <NumberField
              label="Height behind grill (in)"
              value={row.grill_height}
              integer={false}
              onChange={(v) => onChange({ grill_height: v })}
            />
          </>
        )}
        {hasCeiling && (
          <NumberField
            label="Ceiling height (in)"
            value={row.ceiling_height}
            integer={false}
            onChange={(v) => onChange({ ceiling_height: v })}
          />
        )}
        {hasTile && (
          <FormulaNumberInput
            label="Backsplash tile waste %"
            value={wastePctDisplay}
            opts={{ min: 0 }}
            suffix="%"
            placeholder="20"
            onCommit={(v) =>
              onChange({
                tile_waste_pct:
                  v == null ? null : Math.round(v * 10) / 10 / 100,
              })
            }
          />
        )}
      </FieldGrid>
    </CardShell>
  );
}

function SchluterCard({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const complete = value !== "";
  return (
    <CardShell title="Schluter" complete={complete}>
      <div className="max-w-xs">
        <FormulaNumberInput
          label="Sticks of Schluter"
          value={value === "" ? null : Number(value)}
          opts={{ integer: true, min: 0 }}
          onCommit={(v) => onChange(v == null ? "" : String(v))}
        />
        <p className="mt-1.5 text-[12px] text-[var(--brand-muted)]">Manual count — design-dependent.</p>
      </div>
    </CardShell>

  );
}

function CountertopCard({
  levels,
  sel,
  onSelChange,
  manual,
  onManualChange,
}: {
  levels: CountertopLevel[];
  sel: CountertopSel | null;
  onSelChange: (s: CountertopSel | null) => void;
  manual: ManualCountertop;
  onManualChange: (p: Partial<ManualCountertop>) => void;
}) {
  const types = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const l of levels) {
      if (!seen.has(l.countertop_type)) {
        seen.add(l.countertop_type);
        out.push(l.countertop_type);
      }
    }
    return out;
  }, [levels]);

  const currentType = sel?.countertop_type ?? types[0] ?? "";
  const levelsForType = useMemo(
    () =>
      levels
        .filter((l) => l.countertop_type === currentType)
        .sort((a, b) => a.sort_order - b.sort_order),
    [levels, currentType],
  );
  const currentLevel = levels.find((l) => l.id === sel?.countertop_level_id) ?? null;
  const isPerJob = !!currentLevel?.is_per_job_rate;

  const onTypeChange = (newType: string) => {
    const first =
      levels
        .filter((l) => l.countertop_type === newType)
        .sort((a, b) => a.sort_order - b.sort_order)[0] ?? null;
    if (!first) return;
    onSelChange({
      countertop_type: newType,
      countertop_level_id: first.id,
      price_per_sf: String(first.default_price_per_sf),
    });
  };

  const onLevelChange = (newLevelId: string) => {
    const lvl = levels.find((l) => l.id === newLevelId);
    if (!lvl || !sel) return;
    onSelChange({
      countertop_type: lvl.countertop_type,
      countertop_level_id: lvl.id,
      // Freeze in default rate; owner can edit when is_per_job_rate.
      price_per_sf: String(lvl.default_price_per_sf),
    });
  };

  // Completion: type, level, rate (read-only counts as filled when level set),
  // tops SF, riser width, riser height. 0 counts as filled.
  const rateFilled = isPerJob
    ? sel?.price_per_sf !== "" && sel?.price_per_sf != null
    : !!currentLevel;
  const filledCount =
    (sel?.countertop_type ? 1 : 0) +
    (sel?.countertop_level_id ? 1 : 0) +
    (rateFilled ? 1 : 0) +
    (manual.granite_tops_sf !== "" ? 1 : 0) +
    (manual.riser_width_in !== "" ? 1 : 0) +
    (manual.riser_height_in !== "" ? 1 : 0);
  const complete = filledCount === 6;

  const effectiveRate = isPerJob
    ? sel?.price_per_sf ?? ""
    : currentLevel
      ? String(currentLevel.default_price_per_sf)
      : "";

  return (
    <CardShell title="Countertop" complete={complete}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label>Countertop Type</Label>
          <select
            value={currentType}
            onChange={(e) => onTypeChange(e.target.value)}
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Countertop Level</Label>
          <select
            value={sel?.countertop_level_id ?? ""}
            onChange={(e) => onLevelChange(e.target.value)}
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          >
            {levelsForType.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        {isPerJob ? (
          <FormulaNumberInput
            label="$/SF (this job)"
            value={
              sel?.price_per_sf === "" || sel?.price_per_sf == null
                ? null
                : Number(sel.price_per_sf)
            }
            opts={{ min: 0 }}
            suffix="$"
            onCommit={(v) =>
              sel &&
              onSelChange({
                ...sel,
                price_per_sf: v == null ? "" : String(v),
              })
            }
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label>$/SF (catalog)</Label>
            <div className="h-9 flex items-center rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg)] px-3 text-[14px] font-mono tabular-nums text-[var(--brand-muted)]">
              {effectiveRate === "" ? "—" : `$${Number(effectiveRate).toFixed(2)}`}
            </div>
          </div>
        )}
      </div>

      <div className="mt-5 space-y-3">
        <FieldGrid>
          <NumberField
            label="Tops SF"
            value={manual.granite_tops_sf === "" ? null : Number(manual.granite_tops_sf)}
            integer={false}
            onChange={(v) =>
              onManualChange({ granite_tops_sf: v == null ? "" : String(v) })
            }
          />
          <NumberField
            label="Riser width (in)"
            value={manual.riser_width_in === "" ? null : Number(manual.riser_width_in)}
            integer={false}
            onChange={(v) =>
              onManualChange({ riser_width_in: v == null ? "" : String(v) })
            }
          />
          <NumberField
            label="Riser height (in)"
            value={manual.riser_height_in === "" ? null : Number(manual.riser_height_in)}
            integer={false}
            onChange={(v) =>
              onManualChange({ riser_height_in: v == null ? "" : String(v) })
            }
          />
        </FieldGrid>
        <p className="text-[12px] text-[var(--brand-muted)]">
          Tops SF — measured SF of countertop tops; judgment call. Riser SF is computed from width × height.
        </p>
      </div>
    </CardShell>
  );
}

function TradesCard({
  electric,
  gas,
  plumbing,
  electricTiers,
  gasTiers,
  onElectricChange,
  onGasChange,
  onPlumbingChange,
  electricAddons,
  electricAddonsCatalog,
  onAddElectricAddon,
  onUpdateElectricAddonAmount,
  onRemoveElectricAddon,
  electricNote,
  onElectricNoteChange,
  gasNote,
  onGasNoteChange,
  plumbingNote,
  onPlumbingNoteChange,
}: {
  electric: ElectricState | null;
  gas: GasState | null;
  plumbing: PlumbingState | null;
  electricTiers: ElectricTier[];
  gasTiers: GasTier[];
  onElectricChange: (s: ElectricState | null) => void;
  onGasChange: (s: GasState | null) => void;
  onPlumbingChange: (s: PlumbingState | null) => void;
  electricAddons: ElectricAddonRow[];
  electricAddonsCatalog: ElectricAddonCatalog[];
  onAddElectricAddon: (catalogId: string) => void;
  onUpdateElectricAddonAmount: (rowId: string, v: number | null) => void;
  onRemoveElectricAddon: (rowId: string) => void;
  electricNote: string;
  onElectricNoteChange: (next: string) => void;
  gasNote: string;
  onGasNoteChange: (next: string) => void;
  plumbingNote: string;
  onPlumbingNoteChange: (next: string) => void;

}) {
  const filledFlags: boolean[] = [];
  if (electric) filledFlags.push(electric.amount !== "");
  if (gas) filledFlags.push(gas.amount !== "");
  if (plumbing) filledFlags.push(plumbing.amount !== "");
  const complete = filledFlags.length > 0 && filledFlags.every(Boolean);

  const pickElectricTier = (tid: string) => {
    if (!electric) return;
    const t = electricTiers.find((x) => x.id === tid);
    if (!t) return;
    onElectricChange({
      electric_tier_id: t.id,
      tier_default_amount: Number(t.default_amount),
      amount: String(Number(t.default_amount)),
      is_overridden: false,
    });
  };
  const editElectricAmount = (v: number | null) => {
    if (!electric) return;
    onElectricChange({
      ...electric,
      amount: v == null ? "" : String(v),
      is_overridden: true,
    });
  };
  const resetElectric = () => {
    if (!electric) return;
    const def = electric.tier_default_amount ?? 0;
    onElectricChange({ ...electric, amount: String(def), is_overridden: false });
  };

  const pickGasTier = (tid: string) => {
    if (!gas) return;
    const t = gasTiers.find((x) => x.id === tid);
    if (!t) return;
    onGasChange({
      gas_tier_id: t.id,
      tier_default_amount: Number(t.default_amount),
      tier_trip_count: t.trip_count,
      amount: String(Number(t.default_amount)),
      is_overridden: false,
    });
  };
  const editGasAmount = (v: number | null) => {
    if (!gas) return;
    onGasChange({
      ...gas,
      amount: v == null ? "" : String(v),
      is_overridden: true,
    });
  };
  const resetGas = () => {
    if (!gas) return;
    const def = gas.tier_default_amount ?? 0;
    onGasChange({ ...gas, amount: String(def), is_overridden: false });
  };

  const editPlumbingAmount = (v: number | null) => {
    if (!plumbing) return;
    onPlumbingChange({
      ...plumbing,
      amount: v == null ? "" : String(v),
      is_overridden: true,
    });
  };
  const resetPlumbing = () => {
    if (!plumbing) return;
    onPlumbingChange({ ...plumbing, amount: String(PLUMBING_DEFAULT), is_overridden: false });
  };
  const pickSink = (c: SinkChoice) => {
    if (!plumbing) return;
    onPlumbingChange({ ...plumbing, sink_choice: c });
  };
  const pickFaucet = (c: FaucetChoice) => {
    if (!plumbing) return;
    onPlumbingChange({
      ...plumbing,
      faucet_choice: c,
      // Clear the allowance amount when leaving the allowance choice.
      faucet_allowance_amount: c === "allowance" ? plumbing.faucet_allowance_amount : "",
    });
  };
  const editFaucetAllowance = (v: number | null) => {
    if (!plumbing) return;
    onPlumbingChange({
      ...plumbing,
      faucet_allowance_amount: v == null ? "" : String(v),
    });
  };

  return (
    <CardShell
      title="Trades"
      note="To add or remove a trade, toggle it in Setup."
      complete={complete}
    >
      <div className="space-y-6">
        {electric && (
          <div className="space-y-3">
            <TradeBlock title="Electric">
              <TradeTierSelect
                label="Electric tier"
                options={electricTiers.map((t) => ({
                  id: t.id,
                  label: `${t.label} — $${Number(t.default_amount).toFixed(0)}`,
                }))}
                value={electric.electric_tier_id}
                onChange={pickElectricTier}
              />
              <FormulaNumberInput
                label="Amount"
                value={electric.amount === "" ? null : Number(electric.amount)}
                opts={{ min: 0 }}
                suffix="$"
                onCommit={editElectricAmount}
              />
              <TradeResetRow
                show={electric.is_overridden}
                label="Reset to tier"
                onClick={resetElectric}
              />
            </TradeBlock>
            <ElectricAddonsArea
              applied={electricAddons}
              catalog={electricAddonsCatalog}
              onAdd={onAddElectricAddon}
              onUpdateAmount={onUpdateElectricAddonAmount}
              onRemove={onRemoveElectricAddon}
            />
            <VendorNoteCard
              title="Electric vendor note"
              value={electricNote}
              onChange={onElectricNoteChange}
              trade
            />

          </div>
        )}
        {gas && (
          <div className="space-y-3">
            <TradeBlock title="Gas">
              <TradeTierSelect
                label="Gas tier"
                options={gasTiers.map((t) => ({
                  id: t.id,
                  label: `${t.label} — $${Number(t.default_amount).toFixed(0)}`,
                }))}
                value={gas.gas_tier_id}
                onChange={pickGasTier}
              />
              <FormulaNumberInput
                label="Amount"
                value={gas.amount === "" ? null : Number(gas.amount)}
                opts={{ min: 0 }}
                suffix="$"
                onCommit={editGasAmount}
              />
              <div className="flex flex-col gap-1.5">
                <Label>Trips (from tier)</Label>
                <div className="h-9 flex items-center rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg)] px-3 text-[14px] font-mono tabular-nums text-[var(--brand-muted)]">
                  {gas.tier_trip_count == null ? "—" : gas.tier_trip_count}
                </div>
              </div>
              <TradeResetRow
                show={gas.is_overridden}
                label="Reset to tier"
                onClick={resetGas}
              />
            </TradeBlock>
            <VendorNoteCard
              title="Gas vendor note"
              value={gasNote}
              onChange={onGasNoteChange}
              trade
            />
          </div>
        )}

        {plumbing && (
          <div className="space-y-3">
            <TradeBlock title="Plumbing">
              <FormulaNumberInput
                label="Amount"
                value={plumbing.amount === "" ? null : Number(plumbing.amount)}
                opts={{ min: 0 }}
                suffix="$"
                onCommit={editPlumbingAmount}
              />
              <TradeResetRow
                show={plumbing.is_overridden || Number(plumbing.amount) !== PLUMBING_DEFAULT}
                label={`Reset to $${PLUMBING_DEFAULT}`}
                onClick={resetPlumbing}
              />
              <TradeTierSelect
                label="Sink"
                options={[
                  { id: "none", label: "None" },
                  { id: "standard", label: "Standard sink (bar/prep)" },
                  { id: "full", label: "Full-size kitchen sink" },
                ]}
                value={plumbing.sink_choice}
                onChange={(v) => pickSink(v as SinkChoice)}
              />
              <TradeTierSelect
                label="Faucet"
                options={[
                  { id: "none", label: "None" },
                  { id: "standard", label: "Standard faucet" },
                  { id: "allowance", label: "Faucet allowance" },
                ]}
                value={plumbing.faucet_choice}
                onChange={(v) => pickFaucet(v as FaucetChoice)}
              />
              {plumbing.faucet_choice === "allowance" && (
                <FormulaNumberInput
                  label="Faucet allowance"
                  value={
                    plumbing.faucet_allowance_amount === ""
                      ? null
                      : Number(plumbing.faucet_allowance_amount)
                  }
                  opts={{ min: 0 }}
                  suffix="$"
                  onCommit={editFaucetAllowance}
                />
              )}
            </TradeBlock>
            <VendorNoteCard
              title="Plumbing vendor note"
              value={plumbingNote}
              onChange={onPlumbingNoteChange}
              trade
            />
          </div>
        )}

      </div>
    </CardShell>
  );
}

function TradeBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg)]/30 p-4">
      <h3 className="font-display font-bold text-[16px] text-[var(--brand-ink)] border-l-4 border-teal pl-3 mb-4">
        {title}
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
        {children}
      </div>
    </div>
  );
}

function TradeTierSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function TradeResetRow({
  show,
  label,
  onClick,
}: {
  show: boolean;
  label: string;
  onClick: () => void;
}) {
  if (!show) return <div />;
  return (
    <div className="flex items-end">
      <button
        type="button"
        onClick={onClick}
        className="h-9 px-3 rounded-[4px] border border-[var(--brand-border)] bg-white text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111]"
      >
        {label}
      </button>
    </div>
  );
}

function ElectricAddonsArea({
  applied,
  catalog,
  onAdd,
  onUpdateAmount,
  onRemove,
}: {
  applied: ElectricAddonRow[];
  catalog: ElectricAddonCatalog[];
  onAdd: (catalogId: string) => void;
  onUpdateAmount: (rowId: string, v: number | null) => void;
  onRemove: (rowId: string) => void;
}) {
  const appliedIds = new Set(applied.map((r) => r.electric_addon_id));
  const available = catalog.filter((c) => !appliedIds.has(c.id));
  const disabled = available.length === 0;
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div className="rounded-[4px] border border-[var(--brand-border)] bg-white p-4">
      <div className="flex items-center justify-between mb-3">
        <h5 className="font-sans font-semibold uppercase tracking-[0.5px] text-[12px] text-[#5a6060]">
          Electric add-ons
        </h5>
        <div className="relative">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setPickerOpen((o) => !o)}
            className="h-8 px-3 rounded-[4px] border border-[var(--brand-border)] bg-white text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            + Add add-on
          </button>
          {pickerOpen && !disabled && (
            <div
              role="menu"
              className="absolute right-0 mt-1 z-10 min-w-[260px] rounded-[4px] border border-[var(--brand-border)] bg-white shadow-md"
            >
              {available.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onAdd(c.id);
                  }}
                  className="block w-full text-left px-3 py-2 text-[13px] hover:bg-[var(--brand-bg)]"
                >
                  {c.label} — ${Number(c.default_amount).toFixed(0)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {applied.length === 0 ? (
        <p className="text-[12px] text-[var(--brand-muted)] italic">
          No add-ons yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {applied.map((r) => (
            <li
              key={r.id}
              className="flex items-end gap-3 rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg)]/30 p-3"
            >
              <div className="flex-1 min-w-0">
                <div className="font-sans font-semibold text-[13px] text-[#111] truncate">
                  {r.label}
                </div>
                {r.unit && (
                  <div className="text-[11px] text-[var(--brand-muted)]">
                    per {r.unit}
                  </div>
                )}
              </div>
              <div className="w-[140px]">
                <FormulaNumberInput
                  label="Amount"
                  value={r.amount === "" ? null : Number(r.amount)}
                  opts={{ min: 0 }}
                  suffix="$"
                  onCommit={(v) => onUpdateAmount(r.id, v)}
                />
              </div>
              <button
                type="button"
                aria-label={`Remove ${r.label}`}
                onClick={() => onRemove(r.id)}
                className="h-9 w-9 shrink-0 rounded-[4px] border border-[var(--brand-border)] bg-white text-[16px] text-[var(--brand-muted)] hover:text-[#d64545]"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AppliancesCard({
  catalog,
  brandMarkups,
  applied,
  onAddFromCatalog,
  onAddCustom,
  onUpdateQuantity,
  onRemove,
  jacketMeta,
  jacketSuggestion,
  onPickJacketSuggestion,
  onDismissJacketSuggestion,
  onSwapJacket,
}: {
  catalog: ApplianceCatalogRow[];
  brandMarkups: Record<string, number | null>;
  applied: JobApplianceRow[];
  onAddFromCatalog: (catalogId: string) => void;
  onAddCustom: (input: { category: string; item_name: string; retail_price_map: number; quantity: number }) => void;
  onUpdateQuantity: (rowId: string, v: number | null) => void;
  onRemove: (rowId: string) => void;
  jacketMeta: Record<string, JacketMetaEntry>;
  jacketSuggestion: JacketSuggestion | null;
  onPickJacketSuggestion: (jacketCatalogId: string) => void;
  onDismissJacketSuggestion: () => void;
  onSwapJacket: (currentRowId: string, newJacketCatalogId: string) => void;
}) {
  const [category, setCategory] = useState<string>("");
  const [brand, setBrand] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [browseOpen, setBrowseOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  const categories = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.category))).sort(),
    [catalog],
  );
  const brands = useMemo(
    () => Array.from(new Set(catalog.map((c) => c.brand))).sort(),
    [catalog],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((c) => {
      if (category && c.category !== category) return false;
      if (brand && c.brand !== brand) return false;
      if (q) {
        const hay = `${c.item_name} ${c.model_number ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, category, brand, search]);

  // Completion: optional section — appliances are filled-once-added (quantity
  // shouldn't drag the bar down). Treat as complete whenever it's rendered.
  const complete = applied.every((r) => r.quantity != null && !Number.isNaN(r.quantity));

  const fmt$ = (n: number) =>
    `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

  return (
    <CardShell
      title="Appliances"
      note="Add appliances from the catalog or enter a one-off line. Quantity, retail price, and brand are snapshotted at add time."
      complete={complete}
    >
      <div className="space-y-4">
        {/* Jacket suggestion prompt (not-confident) */}
        {jacketSuggestion && (
          <div className="rounded-[4px] border border-[#a52a2a]/30 bg-[#a52a2a]/5 p-3 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="text-[13px] text-[#111]">
                <span className="font-semibold">This gas grill needs an insulated jacket.</span>{" "}
                <span className="text-[var(--brand-muted)]">
                  Pick a match for {jacketSuggestion.grillName}.
                </span>
              </div>
              <button
                type="button"
                onClick={onDismissJacketSuggestion}
                className="text-[11px] uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111]"
              >
                Skip
              </button>
            </div>
            {jacketSuggestion.ranking.ranked.length === 0 ? (
              <p className="text-[12px] text-[var(--brand-muted)] italic">
                No same-brand jackets found. Add one from the catalog below or skip.
              </p>
            ) : (
              <ul className="space-y-1">
                {jacketSuggestion.ranking.ranked.map((entry, idx) => (
                  <li key={entry.jacket.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onPickJacketSuggestion(entry.jacket.id)}
                      className={
                        "flex-1 text-left px-3 py-1.5 rounded-[4px] border text-[13px] " +
                        (idx === 0
                          ? "border-[#a52a2a]/50 bg-white font-semibold"
                          : "border-[var(--brand-border)] bg-white")
                      }
                    >
                      {entry.jacket.itemName}
                      {entry.jacket.modelNumber ? ` · ${entry.jacket.modelNumber}` : ""}
                      {idx === 0 ? " · best guess" : ""}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Applied list */}
        {applied.length === 0 ? (
          <p className="text-[12px] text-[var(--brand-muted)] italic">
            No appliances added yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {applied.map((r) => {
              const disc = r.brand ? brandMarkups[r.brand] : undefined;
              const profitCaption =
                r.brand == null
                  ? null
                  : disc == null
                    ? "Dealer discount TBD — profit unknown"
                    : `Your cost: ${fmt$(r.retail_price_map * (1 - disc))} · profit ${fmt$(r.retail_price_map * disc)}`;
              return (
                <li
                  key={r.id}
                  className="flex items-end gap-3 rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg)]/30 p-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-sans font-semibold text-[13px] text-[#111] truncate">
                      {r.item_name}
                      {r.brand ? ` · ${r.brand}` : " · Custom"}
                      {r.gas_type ? ` · ${r.gas_type}` : ""}
                    </div>
                    <div className="text-[11px] text-[var(--brand-muted)]">
                      Retail {fmt$(r.retail_price_map)}
                      {r.category ? ` · ${r.category}` : ""}
                    </div>
                    {profitCaption && (
                      <div className="text-[11px] text-[var(--brand-muted)] italic mt-0.5">
                        {profitCaption}
                      </div>
                    )}
                    {r.needs_plumbing && (
                      <div className="text-[11px] text-[#a52a2a] mt-0.5">
                        Needs plumbing — revisit the plumbing trade amount.
                      </div>
                    )}
                    {jacketMeta[r.id] && (
                      <JacketRowChip
                        rowId={r.id}
                        meta={jacketMeta[r.id]}
                        onSwap={onSwapJacket}
                      />
                    )}

                  </div>
                  <div className="w-[100px]">
                    <FormulaNumberInput
                      label="Qty"
                      value={r.quantity}
                      opts={{ integer: true, min: 0 }}
                      onCommit={(v) => onUpdateQuantity(r.id, v)}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${r.item_name}`}
                    title="Remove appliance"
                    onClick={() => onRemove(r.id)}
                    className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-[4px] border border-[var(--brand-border)] bg-white text-[var(--brand-muted)] hover:text-[#d64545] hover:border-[#d64545]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Add controls */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setBrowseOpen((o) => !o);
              if (!browseOpen) setCustomOpen(false);
            }}
            className="h-8 px-3 rounded-[4px] border border-[var(--brand-border)] bg-white text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111]"
          >
            {browseOpen ? "Hide catalog" : "+ Add from catalog"}
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomOpen((o) => !o);
              if (!customOpen) setBrowseOpen(false);
            }}
            className="h-8 px-3 rounded-[4px] border border-[var(--brand-border)] bg-white text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111]"
          >
            {customOpen ? "Cancel custom" : "+ Add custom"}
          </button>
        </div>

        {/* Catalog browser */}
        {browseOpen && (
          <div className="rounded-[4px] border border-[var(--brand-border)] bg-white p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>Category</Label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                >
                  <option value="">All</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Brand</Label>
                <select
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                >
                  <option value="">All</option>
                  {brands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Search</Label>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name or model #"
                  className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                />
              </div>
            </div>
            <div className="max-h-[320px] overflow-y-auto border-t border-[var(--brand-border)] pt-2">
              {filtered.length === 0 ? (
                <p className="text-[12px] text-[var(--brand-muted)] italic py-2">
                  No matches.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--brand-border)]">
                  {filtered.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 py-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] text-[#111] truncate">
                          <span className="font-semibold">{c.item_name}</span>
                          <span className="text-[var(--brand-muted)]">
                            {" · "}
                            {c.brand}
                            {c.gas_type ? ` · ${c.gas_type}` : ""}
                            {c.model_number ? ` · ${c.model_number}` : ""}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--brand-muted)]">
                          {c.category} · Retail {fmt$(c.retail_price_map)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddFromCatalog(c.id)}
                        className="h-8 px-3 rounded-[4px] border border-[var(--brand-border)] bg-white text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111]"
                      >
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Custom appliance form */}
        {customOpen && (
          <CustomApplianceForm
            categories={categories}
            onSubmit={(input) => {
              onAddCustom(input);
              setCustomOpen(false);
            }}
          />
        )}
      </div>
    </CardShell>
  );
}

function CustomApplianceForm({
  categories,
  onSubmit,
}: {
  categories: string[];
  onSubmit: (input: { category: string; item_name: string; retail_price_map: number; quantity: number }) => void;
}) {
  const [category, setCategory] = useState<string>(categories[0] ?? "");
  const [itemName, setItemName] = useState<string>("");
  const [retail, setRetail] = useState<number | null>(null);
  const [qty, setQty] = useState<number | null>(1);

  const canAdd = itemName.trim() !== "" && retail != null && retail >= 0 && qty != null && qty >= 0;

  return (
    <div className="rounded-[4px] border border-[var(--brand-border)] bg-white p-4 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div className="flex flex-col gap-1.5">
          <Label>Category</Label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          >
            <option value="">—</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Item name</Label>
          <input
            type="text"
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="e.g. Custom warming drawer"
            className="h-9 rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
          />
        </div>
        <FormulaNumberInput
          label="Retail price"
          value={retail}
          opts={{ min: 0 }}
          suffix="$"
          onCommit={setRetail}
        />
        <FormulaNumberInput
          label="Qty"
          value={qty}
          opts={{ integer: true, min: 0 }}
          onCommit={setQty}
        />
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          disabled={!canAdd}
          onClick={() => {
            if (!canAdd) return;
            onSubmit({
              category,
              item_name: itemName.trim(),
              retail_price_map: retail!,
              quantity: qty!,
            });
            setItemName("");
            setRetail(null);
            setQty(1);
          }}
          className="h-9 px-4 rounded-[4px] border border-[var(--brand-border)] bg-[#111] text-white text-[12px] font-sans font-semibold uppercase tracking-[0.5px] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Add custom appliance
        </button>
      </div>
    </div>
  );
}

function JacketRowChip({
  rowId,
  meta,
  onSwap,
}: {
  rowId: string;
  meta: JacketMetaEntry;
  onSwap: (currentRowId: string, newJacketCatalogId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const alternates = meta.ranking.ranked.slice(1);
  return (
    <div className="mt-1 flex items-center gap-2 flex-wrap">
      <span className="inline-flex items-center gap-1 rounded-[3px] bg-[#04bcbc]/10 text-[#04bcbc] text-[10px] font-sans font-semibold uppercase tracking-[0.5px] px-1.5 py-0.5">
        {meta.autoMatched ? "Auto-matched jacket — confirm" : "Jacket"}
      </span>
      {alternates.length > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="text-[11px] uppercase tracking-[0.5px] text-[var(--brand-muted)] hover:text-[#111]"
          >
            {open ? "Cancel" : "Swap"}
          </button>
          {open && (
            <div
              role="menu"
              className="absolute left-0 mt-1 z-10 min-w-[260px] rounded-[4px] border border-[var(--brand-border)] bg-white shadow-md"
            >
              {alternates.map((entry) => (
                <button
                  key={entry.jacket.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onSwap(rowId, entry.jacket.id);
                  }}
                  className="block w-full text-left px-3 py-2 text-[12px] hover:bg-[var(--brand-bg)]"
                >
                  {entry.jacket.itemName}
                  {entry.jacket.modelNumber ? ` · ${entry.jacket.modelNumber}` : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


type VendorNotesValue = {
  granite: string;
  hdpe: string;
  gas: string;
  electric: string;
  plumbing: string;
};

function VendorNoteCard({
  title,
  value,
  onChange,
  trade = false,
}: {
  title: string;
  value: string;
  onChange: (next: string) => void;
  trade?: boolean;
}) {
  if (trade) {
    return (
      <div>
        <label className="block font-sans font-semibold uppercase tracking-[0.5px] text-[12px] text-[var(--brand-muted)] mb-2">
          {title}
        </label>
        <textarea
          className="min-h-[80px] w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[14px] shadow-sm placeholder:text-[var(--brand-muted)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          value={value}
          placeholder="Notes for this vendor…"
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    );
  }
  return (
    <CardShell title={title} complete={false}>
      <textarea
        className="min-h-[80px] w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[14px] shadow-sm placeholder:text-[var(--brand-muted)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        value={value}
        placeholder="Notes for this vendor…"
        onChange={(e) => onChange(e.target.value)}
      />
    </CardShell>
  );
}


function LaborCard({
  value,
  onChange,
}: {
  value: LaborState;
  onChange: (updater: (prev: LaborState) => LaborState) => void;
}) {
  const rowsHaveDays = value.rows.length > 0 && value.rows.every((r) => r.labor_days !== "");
  const complete = rowsHaveDays && value.adjustment !== "";

  const updateRow = (id: string, patch: Partial<LaborRow>) =>
    onChange((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  const addRow = () =>
    onChange((prev) => {
      const nextSort =
        prev.rows.reduce((m, r) => Math.max(m, r.sort_order), -1) + 1;
      return {
        ...prev,
        rows: [
          ...prev.rows,
          {
            id: makeTmpId(),
            label: "",
            labor_days: "",
            day_rate: String(LABOR_DAY_RATE_DEFAULT),
            sort_order: nextSort,
            _isNew: true,
          },
        ],
      };
    });
  const deleteRow = (id: string) =>
    onChange((prev) => ({ ...prev, rows: prev.rows.filter((r) => r.id !== id) }));

  return (
    <CardShell title="Labor" complete={complete}>
      <div className="space-y-4">
        {value.rows.length === 0 && (
          <p className="text-[13px] text-[var(--brand-muted)]">
            No labor rows yet. Add one below.
          </p>
        )}
        {value.rows.map((r) => {
          const days = r.labor_days === "" ? null : Number(r.labor_days);
          const rate = r.day_rate === "" ? null : Number(r.day_rate);
          const rowTotal =
            days != null && rate != null
              ? Math.round(days * rate * 100) / 100
              : null;
          return (
            <div
              key={r.id}
              className="rounded-[4px] border border-[var(--brand-border)] p-3"
            >
              <div className="flex items-end gap-3 flex-wrap">
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-[12px] font-semibold text-[#111] mb-1">
                    Label
                  </label>
                  <input
                    type="text"
                    value={r.label}
                    onChange={(e) => updateRow(r.id, { label: e.target.value })}
                    className="w-full rounded-[4px] border border-[var(--brand-border)] px-2 py-1.5 text-[14px]"
                    placeholder="Labor"
                  />
                </div>
                <div className="w-[120px]">
                  <FormulaNumberInput
                    label="Labor days"
                    value={days}
                    opts={{ min: 0 }}
                    onCommit={(v) =>
                      updateRow(r.id, { labor_days: v == null ? "" : String(v) })
                    }
                  />
                </div>
                <div className="w-[130px]">
                  <FormulaNumberInput
                    label="Day rate"
                    value={rate}
                    opts={{ min: 0 }}
                    suffix="$"
                    onCommit={(v) =>
                      updateRow(r.id, { day_rate: v == null ? "" : String(v) })
                    }
                  />
                </div>
                <div className="w-[130px]">
                  <label className="block text-[12px] font-semibold text-[#111] mb-1">
                    Row total (cost)
                  </label>
                  <div className="rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg)] px-2 py-1.5 text-[14px] text-[#111]">
                    {rowTotal == null ? "—" : `$${rowTotal.toLocaleString()}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteRow(r.id)}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--brand-border)] px-2 py-1.5 text-[12px] text-[#111] hover:bg-[var(--brand-bg)]"
                  aria-label="Delete labor row"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          );
        })}
        <div>
          <button
            type="button"
            onClick={addRow}
            className="rounded-[4px] border border-[#111] px-3 py-1.5 text-[13px] text-[#111] hover:bg-[var(--brand-bg)]"
          >
            + Add row
          </button>
          <p className="mt-1.5 text-[12px] text-[var(--brand-muted)]">
            Day rate default $1,500 (2 lead guys), editable. Markup is applied on top.
          </p>
        </div>

        <div className="pt-4 border-t border-[var(--brand-border)]">
          <div className="max-w-xs">
            <FormulaNumberInput
              label="Difficulty / travel adjustment"
              value={value.adjustment === "" ? null : Number(value.adjustment)}
              opts={{}}
              suffix="$"
              onCommit={(v) =>
                onChange((prev) => ({
                  ...prev,
                  adjustment: v == null ? "" : String(v),
                }))
              }
            />
            <p className="mt-1.5 text-[12px] text-[var(--brand-muted)]">
              One value for the whole job. Manual +/- dollars (difficult access, long travel, etc.). Applied flat — not marked up. Can be negative.
            </p>
          </div>
        </div>
      </div>
    </CardShell>
  );
}

/* ---------------- Blank-path builder: categories + manual lines ---------------- */

type CategoryRow = { id: string; name: string; sort_order: number };
type ManualLineRow = {
  id: string;
  section: string;
  sort_order: number;
  description: string;
  unit: string;
  quantity: number;
  unit_cost: number;
  margin_pct: number;
  line_total: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function lineTotalOf(q: number, uc: number, mp: number): number {
  return round2((Number(q) || 0) * (Number(uc) || 0) * (1 + (Number(mp) || 0)));
}
function fmtUSD(n: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
}

function CategoryBuilder({
  jobId,
  ensureWritable,
  jobType,
  laborRows,
  onLaborCategoryAdd,
  onLaborCategoryRename,
  onLaborCategoryDelete,
}: {
  jobId: string;
  ensureWritable?: () => Promise<WritableJob | null>;
  jobType?: JobType | string;
  laborRows?: LaborRow[];
  onLaborCategoryAdd?: (name: string) => void;
  onLaborCategoryRename?: (oldName: string, newName: string) => void;
  onLaborCategoryDelete?: (name: string) => void;
}) {
  const syncLabor = jobType === "Remodel" || jobType === "Other";
  // Copy-on-write: the first write in this session forks a new version, so
  // every mutation resolves its target job + row ids through the fork map.
  const writable = async () => {
    const fork = (await ensureWritable?.()) ?? null;
    return {
      jid: fork?.jobId ?? jobId,
      cid: (id: string) => fork?.idMap?.job_categories?.[id] ?? id,
      lid: (id: string) => fork?.idMap?.line_items?.[id] ?? id,
    };
  };
  const [cats, setCats] = useState<CategoryRow[]>([]);
  const [lines, setLines] = useState<ManualLineRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [{ data: cData, error: cErr }, { data: lData, error: lErr }] = await Promise.all([
        supabase
          .from("job_categories")
          .select("id, name, sort_order")
          .eq("job_id", jobId)
          .order("sort_order", { ascending: true }),
        supabase
          .from("line_items")
          .select("id, section, sort_order, description, unit, quantity, unit_cost, margin_pct, line_total")
          .eq("job_id", jobId)
          .eq("line_source", "manual"),
      ]);
      if (cancelled) return;
      if (cErr) setErr(cErr.message);
      if (lErr) setErr(lErr.message);
      setCats((cData ?? []) as CategoryRow[]);
      setLines(
        ((lData ?? []) as ManualLineRow[]).map((r) => ({
          ...r,
          quantity: Number(r.quantity) || 0,
          unit_cost: Number(r.unit_cost) || 0,
          margin_pct: Number(r.margin_pct) || 0,
          line_total: Number(r.line_total) || 0,
        })),
      );
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  const linesByCat = useMemo(() => {
    const m = new Map<string, ManualLineRow[]>();
    for (const l of lines) {
      const arr = m.get(l.section) ?? [];
      arr.push(l);
      m.set(l.section, arr);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.sort_order - b.sort_order);
    return m;
  }, [lines]);

  const addCategory = async () => {
    const name = newName.trim();
    if (!name) return;
    if (cats.some((c) => c.name === name)) {
      setErr("A category with that name already exists.");
      return;
    }
    const maxSort = cats.reduce((m, c) => Math.max(m, Number(c.sort_order) || 0), 0);
    const { jid } = await writable();
    const { data, error } = await supabase
      .from("job_categories")
      .insert({ job_id: jid, name, sort_order: maxSort + 1 })
      .select("id, name, sort_order")
      .single();
    if (error) {
      setErr(error.message);
      return;
    }
    setCats((prev) => [...prev, data as CategoryRow]);
    setNewName("");
    setErr(null);
    if (syncLabor) onLaborCategoryAdd?.(name);
  };

  const renameCategory = async (cat: CategoryRow, next: string) => {
    const name = next.trim();
    if (!name || name === cat.name) return;
    if (cats.some((c) => c.id !== cat.id && c.name === name)) {
      setErr("A category with that name already exists.");
      return;
    }
    const { jid, cid } = await writable();
    const { error: cErr } = await supabase
      .from("job_categories")
      .update({ name })
      .eq("id", cid(cat.id));
    if (cErr) {
      setErr(cErr.message);
      return;
    }
    const { error: lErr } = await supabase
      .from("line_items")
      .update({ section: name })
      .eq("job_id", jid)
      .eq("line_source", "manual")
      .eq("section", cat.name);
    if (lErr) {
      setErr(lErr.message);
      return;
    }
    setCats((prev) => prev.map((c) => (c.id === cat.id ? { ...c, name } : c)));
    setLines((prev) => prev.map((l) => (l.section === cat.name ? { ...l, section: name } : l)));
    setErr(null);
    if (syncLabor) onLaborCategoryRename?.(cat.name, name);
  };

  const deleteCategory = async (cat: CategoryRow) => {
    const hasLines = (linesByCat.get(cat.name) ?? []).length > 0;
    if (hasLines) {
      setErr(`"${cat.name}": Remove or move its line items first`);
      return;
    }
    if (syncLabor) {
      const row = (laborRows ?? []).find((r) => r.label === cat.name);
      if (row && row.labor_days !== "" && typeof window !== "undefined") {
        const ok = window.confirm(
          `Delete category "${cat.name}"? This also removes its labor row and entered days.`,
        );
        if (!ok) return;
      }
    }
    const { cid } = await writable();
    const { error } = await supabase.from("job_categories").delete().eq("id", cid(cat.id));
    if (error) {
      setErr(error.message);
      return;
    }
    setCats((prev) => prev.filter((c) => c.id !== cat.id));
    setErr(null);
    if (syncLabor) onLaborCategoryDelete?.(cat.name);
  };


  const moveCategory = async (cat: CategoryRow, dir: -1 | 1) => {
    const sorted = [...cats].sort((a, b) => a.sort_order - b.sort_order);
    const idx = sorted.findIndex((c) => c.id === cat.id);
    const swap = sorted[idx + dir];
    if (!swap) return;
    const a = Number(cat.sort_order);
    const b = Number(swap.sort_order);
    const { cid } = await writable();
    const [uA, uB] = await Promise.all([
      supabase.from("job_categories").update({ sort_order: b }).eq("id", cid(cat.id)),
      supabase.from("job_categories").update({ sort_order: a }).eq("id", cid(swap.id)),
    ]);
    if (uA.error || uB.error) {
      setErr((uA.error || uB.error)!.message);
      return;
    }
    setCats((prev) =>
      prev.map((c) =>
        c.id === cat.id ? { ...c, sort_order: b } : c.id === swap.id ? { ...c, sort_order: a } : c,
      ),
    );
  };

  const addLine = async (cat: CategoryRow) => {
    const catLines = linesByCat.get(cat.name) ?? [];
    const maxSort = catLines.reduce((m, l) => Math.max(m, Number(l.sort_order) || 0), 0);
    const { jid } = await writable();
    const { data, error } = await supabase
      .from("line_items")
      .insert({
        job_id: jid,
        section: cat.name,
        sort_order: maxSort + 1,
        line_source: "manual",
        is_overridden: false,
        description: "New line",
        unit: "each",
        quantity: 1,
        unit_cost: 0,
        margin_pct: 0,
        line_total: 0,
        calc_reference: null,
      })
      .select("id, section, sort_order, description, unit, quantity, unit_cost, margin_pct, line_total")
      .single();
    if (error) {
      setErr(error.message);
      return;
    }
    setLines((prev) => [...prev, data as ManualLineRow]);
  };

  const patchLine = async (
    row: ManualLineRow,
    patch: Partial<Pick<ManualLineRow, "description" | "unit" | "quantity" | "unit_cost" | "margin_pct">>,
  ) => {
    const q = patch.quantity ?? row.quantity;
    const uc = patch.unit_cost ?? row.unit_cost;
    const mp = patch.margin_pct ?? row.margin_pct;
    const lt = lineTotalOf(Number(q) || 0, Number(uc) || 0, Number(mp) || 0);
    const next: ManualLineRow = { ...row, ...patch, line_total: lt };
    setLines((prev) => prev.map((l) => (l.id === row.id ? next : l)));
    const { lid } = await writable();
    const { error } = await supabase
      .from("line_items")
      .update({ ...patch, line_total: lt })
      .eq("id", lid(row.id));
    if (error) setErr(error.message);
  };

  const deleteLine = async (row: ManualLineRow) => {
    const prev = lines;
    setLines((p) => p.filter((l) => l.id !== row.id));
    const { lid } = await writable();
    const { error } = await supabase.from("line_items").delete().eq("id", lid(row.id));
    if (error) {
      setErr(error.message);
      setLines(prev);
    }
  };

  const moveLine = async (row: ManualLineRow, dir: -1 | 1) => {
    const arr = linesByCat.get(row.section) ?? [];
    const idx = arr.findIndex((l) => l.id === row.id);
    const swap = arr[idx + dir];
    if (!swap) return;
    const a = Number(row.sort_order);
    const b = Number(swap.sort_order);
    const { lid } = await writable();
    const [uA, uB] = await Promise.all([
      supabase.from("line_items").update({ sort_order: b }).eq("id", lid(row.id)),
      supabase.from("line_items").update({ sort_order: a }).eq("id", lid(swap.id)),
    ]);
    if (uA.error || uB.error) {
      setErr((uA.error || uB.error)!.message);
      return;
    }
    setLines((prev) =>
      prev.map((l) =>
        l.id === row.id ? { ...l, sort_order: b } : l.id === swap.id ? { ...l, sort_order: a } : l,
      ),
    );
  };

  if (loading) {
    return (
      <div className="rounded-[4px] border border-dashed border-[var(--brand-border)] bg-white px-4 py-6 text-[14px] text-[var(--brand-muted)]">
        Loading…
      </div>
    );
  }

  const sortedCats = [...cats].sort((a, b) => a.sort_order - b.sort_order);
  const grandTotal = lines.reduce((s, l) => s + (Number(l.line_total) || 0), 0);

  return (
    <div className="space-y-4">
      {err && (
        <div className="rounded-[4px] border border-[#d64545]/40 bg-[#d64545]/10 px-4 py-2 text-[13px] text-[#a52a2a] flex items-center justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr(null)} className="text-[11px] uppercase tracking-[0.5px]">
            Dismiss
          </button>
        </div>
      )}

      <div className="rounded-[6px] border border-[var(--brand-border)] bg-white p-4 shadow-[var(--shadow-card)]">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[var(--brand-muted)] mb-1">
              Add category
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void addCategory();
              }}
              placeholder="e.g. Demolition, Electrical, Framing…"
              className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
            />
          </div>
          <button
            type="button"
            onClick={() => void addCategory()}
            disabled={!newName.trim()}
            className="inline-flex items-center gap-2 rounded-[4px] border-[1.5px] border-[#04bcbc] bg-transparent px-4 py-2 text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[#111] hover:bg-[rgba(4,188,188,0.10)] disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </div>

      {sortedCats.length === 0 && (
        <div className="rounded-[4px] border border-dashed border-[var(--brand-border)] bg-white px-4 py-6 text-[14px] text-[var(--brand-muted)]">
          No categories yet. Add one to start building line items.
        </div>
      )}

      {sortedCats.map((cat, ci) => {
        const catLines = linesByCat.get(cat.name) ?? [];
        const subtotal = catLines.reduce((s, l) => s + (Number(l.line_total) || 0), 0);
        return (
          <section
            key={cat.id}
            className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden"
          >
            <header className="flex items-center justify-between gap-3 border-b border-[var(--brand-border)] px-4 py-2.5">
              <input
                type="text"
                defaultValue={cat.name}
                aria-label="Category name"
                onBlur={(e) => {
                  const v = e.currentTarget.value;
                  if (v !== cat.name) void renameCategory(cat, v);
                }}
                className="h-8 flex-1 rounded-[4px] border border-transparent hover:border-[var(--brand-border)] focus:border-[var(--brand-border)] bg-transparent px-2 text-[14px] font-display font-bold text-[#111]"
              />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void moveCategory(cat, -1)}
                  disabled={ci === 0}
                  aria-label="Move category up"
                  className="h-7 w-7 rounded-[4px] border border-[var(--brand-border)] text-[12px] disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => void moveCategory(cat, 1)}
                  disabled={ci === sortedCats.length - 1}
                  aria-label="Move category down"
                  className="h-7 w-7 rounded-[4px] border border-[var(--brand-border)] text-[12px] disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => void deleteCategory(cat)}
                  aria-label="Delete category"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-transparent text-[var(--brand-muted)] hover:text-[#d64545] hover:border-[#d64545]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </header>

            <table className="w-full text-[13px]">
              <thead>
                <tr className="bg-black text-white">
                  <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2">Description</th>
                  <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2 w-[120px]">Qty</th>
                  <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2 w-[90px]">Unit</th>
                  <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2 w-[140px]">Unit cost</th>
                  <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2 w-[110px]">Markup %</th>
                  <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-3 py-2 w-[130px]">Line total</th>
                  <th className="px-3 py-2 w-[90px]" />
                </tr>
              </thead>
              <tbody>
                {catLines.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-center text-[var(--brand-muted)] text-[13px]">
                      No line items in this category yet.
                    </td>
                  </tr>
                )}
                {catLines.map((row, li) => (
                  <tr key={row.id} className="border-t border-[var(--brand-border)] align-top">
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        defaultValue={row.description}
                        aria-label="Description"
                        onBlur={(e) => {
                          const v = e.currentTarget.value;
                          if (v !== row.description) void patchLine(row, { description: v });
                        }}
                        className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      <FormulaNumberInput
                        value={Number(row.quantity)}
                        opts={{ min: 0 }}
                        ariaLabel="Quantity"
                        onCommit={(v) => void patchLine(row, { quantity: v ?? 0 })}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        defaultValue={row.unit}
                        aria-label="Unit"
                        onBlur={(e) => {
                          const v = e.currentTarget.value;
                          if (v !== row.unit) void patchLine(row, { unit: v });
                        }}
                        className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-2 text-[14px]"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      <FormulaNumberInput
                        value={Number(row.unit_cost)}
                        opts={{}}
                        ariaLabel="Unit cost"
                        onCommit={(v) => void patchLine(row, { unit_cost: v ?? 0 })}
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      <FormulaNumberInput
                        value={Math.round(Number(row.margin_pct) * 10000) / 100}
                        opts={{ min: 0 }}
                        suffix="%"
                        ariaLabel="Markup %"
                        onCommit={(v) =>
                          void patchLine(row, {
                            margin_pct: v == null ? 0 : Math.round((v / 100) * 10000) / 10000,
                          })
                        }
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                      {fmtUSD(row.line_total)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => void moveLine(row, -1)}
                          disabled={li === 0}
                          aria-label="Move line up"
                          className="h-7 w-7 rounded-[4px] border border-[var(--brand-border)] text-[12px] disabled:opacity-30"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => void moveLine(row, 1)}
                          disabled={li === catLines.length - 1}
                          aria-label="Move line down"
                          className="h-7 w-7 rounded-[4px] border border-[var(--brand-border)] text-[12px] disabled:opacity-30"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteLine(row)}
                          aria-label={`Delete ${row.description}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-transparent text-[var(--brand-muted)] hover:text-[#d64545] hover:border-[#d64545]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-[var(--brand-border)]">
                  <td colSpan={7} className="px-3 py-2 text-left">
                    <button
                      type="button"
                      onClick={() => void addLine(cat)}
                      className="text-[12px] font-sans font-semibold uppercase tracking-[0.5px] text-[#04bcbc] hover:underline"
                    >
                      + Add line
                    </button>
                  </td>
                </tr>
                <tr className="border-t border-[var(--brand-border)] bg-[var(--brand-bg)]">
                  <td colSpan={5} className="px-3 py-2 text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] text-[var(--brand-muted)]">
                    Category subtotal
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                    {fmtUSD(subtotal)}
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </section>
        );
      })}

      {sortedCats.length > 0 && (
        <div className="rounded-[6px] border border-[var(--brand-border)] bg-white px-4 py-3 shadow-[var(--shadow-card)] flex items-center justify-between">
          <span className="font-sans font-semibold uppercase tracking-[0.08em] text-[12px] text-[var(--brand-muted)]">
            Categories total
          </span>
          <span className="font-display font-bold tabular-nums text-[#04bcbc] text-[20px]">
            {fmtUSD(grandTotal)}
          </span>
        </div>
      )}
    </div>
  );
}
