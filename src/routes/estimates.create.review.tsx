import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCreateEstimate } from "./-create-estimate/context";
import { sortSections } from "@/lib/section-order";
import { calculateTakeoff, STONE_CORNER_COVERAGE_SF, type JobInput } from "@/lib/takeoff";
import {
  priceLineItems,
  priceStone,
  priceTile,
  priceBacksplash,
  priceSchluter,
  priceCabinetry,
  priceCountertop,
  priceTrades,
  priceAppliances,
  priceLabor,
  priceStandardItems,
  type PricedLine,
  type TradeAllowanceInputs,
} from "@/lib/pricing";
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


const CLEAN_CORE_NAMES = [
  "Aluminum 2x2 stick",
  "Aluminum 2x3 stick",
  "Durock backer sheet",
  "Schluter strip",
];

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
  const { estimateId, setEstimateId, registerSaver } = useCreateEstimate();

  useEffect(() => {
    if (estimateId) return;
    if (typeof window === "undefined") return;
    const id = new URL(window.location.href).searchParams.get("id");
    if (id) setEstimateId(id);
  }, [estimateId, setEstimateId]);

  const [loaded, setLoaded] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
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
        .select("job_type, name")
        .eq("id", estimateId)
        .maybeSingle();
      if (estErr) throw new Error(estErr.message);
      const jt = ((est?.job_type as JobType) ?? DEFAULT_JOB_TYPE);
      const jtPath = getJobPath(jt);
      setJobType(jt);

      const { data: job, error: jErr } = await supabase
        .from("jobs")
        .select(
          "id, takeoff_name, finish_stone, finish_normal_tile, finish_large_format_tile, tile_waste_pct, lf_grout_width_in, lf_tile_width_in, lf_tile_height_in, lf_waste_extra_pieces, markup_override_pct",
        )
        .eq("estimate_id", estimateId)
        .eq("is_current_version", true)
        .maybeSingle();
      if (jErr) throw new Error(jErr.message);
      if (!job) throw new Error("No current job version found. Finish Setup first.");
      const jid = job.id as string;
      setJobId(jid);
      const jobMarkupOverride = (job as { markup_override_pct: number | null }).markup_override_pct;

      // Load user-defined categories for this job (blank/remodel/other paths)
      const { data: catRows } = await supabase
        .from("job_categories")
        .select("id, name")
        .eq("job_id", jid);
      setUserCategories(((catRows ?? []) as { id: string; name: string }[]));


      // Common: backsplash row
      const { data: bs } = await supabase
        .from("job_backsplashes")
        .select("type, backsplash_height, total_width, grill_width, grill_height, ceiling_height, tile_waste_pct")
        .eq("job_id", jid)
        .maybeSingle();

      // Common: countertop selection (frozen rate + level + type label)
      const { data: ctSelRow } = await supabase
        .from("job_countertop_selection")
        .select("price_per_sf, countertop_level_id")
        .eq("job_id", jid)
        .maybeSingle();
      let ctRate: number | null = null;
      let ctTypeLabel = "";
      let ctLevelLabel = "";
      if (ctSelRow?.countertop_level_id) {
        const { data: lvl } = await supabase
          .from("countertop_levels")
          .select("countertop_type, label")
          .eq("id", ctSelRow.countertop_level_id as string)
          .maybeSingle();
        if (lvl) {
          const t = String(lvl.countertop_type ?? "");
          ctTypeLabel = t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "";
          ctLevelLabel = String(lvl.label ?? "");
        }
        if (ctSelRow.price_per_sf != null) ctRate = Number(ctSelRow.price_per_sf);
      }

      // Common: manual countertop dim inputs (granite tops + riser dims)
      const { data: miCt } = await supabase
        .from("job_manual_inputs")
        .select("granite_tops_sf, riser_width_in, riser_height_in")
        .eq("job_id", jid)
        .maybeSingle();
      const manualCt: {
        graniteTopsSf?: number;
        riserWidthIn?: number;
        riserHeightIn?: number;
      } = {};
      if (miCt?.granite_tops_sf != null) manualCt.graniteTopsSf = Number(miCt.granite_tops_sf);
      if (miCt?.riser_width_in != null) manualCt.riserWidthIn = Number(miCt.riser_width_in);
      if (miCt?.riser_height_in != null) manualCt.riserHeightIn = Number(miCt.riser_height_in);

      const [cmRes, mdRes] = await Promise.all([
        supabase.from("category_markups").select("category, markup_pct"),
        supabase.from("materials").select("name, default_markup_pct").not("default_markup_pct", "is", null),
      ]);
      if (cmRes.error) throw new Error(cmRes.error.message);
      if (mdRes.error) throw new Error(mdRes.error.message);
      const categoryMarkups: Record<string, number> = {};
      for (const r of cmRes.data ?? []) {
        if (r.category != null && r.markup_pct != null) categoryMarkups[String(r.category)] = Number(r.markup_pct);
      }
      const materialDefaults: Record<string, number> = {};
      for (const r of mdRes.data ?? []) {
        if (r.name != null && r.default_markup_pct != null) materialDefaults[String(r.name)] = Number(r.default_markup_pct);
      }
      const markups = {
        systemDefaultPct: 0.3,
        categoryMarkups,
        materialDefaults,
        customerOverridePct: jobMarkupOverride == null ? undefined : Number(jobMarkupOverride),
      };
      const allLines: PricedLine[] = [];
      const idByName: Record<string, string> = {};
      // Snapshot: appliance line calc_reference → model_number, written into
      // line_items.model_number so the Internal + Customer views can show it.
      const modelNumberByRef = new Map<string, string | null>();

      if (jtPath === "hdpe_composite") {
        const { data: hi, error: hErr } = await supabase
          .from("hdpe_job_inputs")
          .select("total_linear_feet, price_per_lf_snapshot, cabinetry_catalog_id")
          .eq("job_id", jid)
          .maybeSingle();
        if (hErr) throw new Error(hErr.message);
        if (!hi || !hi.total_linear_feet || !hi.price_per_lf_snapshot) {
          throw new Error("HDPE cabinetry inputs missing — fill Details first.");
        }
        let productName = "Cabinetry";
        if (hi.cabinetry_catalog_id) {
          const { data: cc } = await supabase
            .from("cabinetry_catalog")
            .select("product_name")
            .eq("id", hi.cabinetry_catalog_id as string)
            .maybeSingle();
          if (cc?.product_name) productName = cc.product_name as string;
        }
        allLines.push(
          ...priceCabinetry(
            Number(hi.total_linear_feet),
            Number(hi.price_per_lf_snapshot),
            productName,
          ),
        );

        // Non-structural takeoff pass for HDPE: covers backsplash + countertop.
        // Structure arrays stay empty; manual carries the countertop dims.
        if (bs || ctRate != null) {
          const bInput: JobInput = {
            backsplash: bs
              ? {
                  type: bs.type as "A" | "B" | "C" | "D",
                  backsplashHeight: Number(bs.backsplash_height ?? 0),
                  totalWidth: Number(bs.total_width ?? 0),
                  grillWidth: Number(bs.grill_width ?? 0),
                  grillHeight: Number(bs.grill_height ?? 0),
                  ceilingHeight: Number(bs.ceiling_height ?? 0),
                  ...(bs.tile_waste_pct == null ? {} : { tileWastePct: Number(bs.tile_waste_pct) }),
                }
              : undefined,
            manual: manualCt,
          };
          const bResult = calculateTakeoff(bInput);
          if (bResult.backsplash) {
            const { data: bsCat, error: bsErr } = await supabase
              .from("backsplash_catalog")
              .select("material, price_per_sf");
            if (bsErr) throw new Error("backsplash_catalog read failed: " + bsErr.message);
            const rate = (m: string) =>
              Number((bsCat ?? []).find((r) => r.material === m)?.price_per_sf);
            allLines.push(
              ...priceBacksplash(
                bResult.backsplash,
                {
                  tilePerSf: rate("tile"),
                  granitePerSf: rate("granite"),
                  stonePerSf: rate("stone"),
                },
                markups,
                {
                  totalWidth: bs?.total_width == null ? undefined : Number(bs.total_width),
                  backsplashHeight: bs?.backsplash_height == null ? undefined : Number(bs.backsplash_height),
                  grillWidth: bs?.grill_width == null ? undefined : Number(bs.grill_width),
                  grillHeight: bs?.grill_height == null ? undefined : Number(bs.grill_height),
                },
              ),
            );
          }
          if (ctRate != null) {
            // NEVER pass result.totalGraniteSf — backsplash already prices its granite.
            allLines.push(
              ...priceCountertop(
                { graniteTopsSf: bResult.graniteTopsSf, graniteRiserSf: bResult.graniteRiserSf },
                ctRate,
                ctTypeLabel,
                ctLevelLabel,
                markups,
              ),
            );
          }
        }
      } else if (jtPath === "framed_finished") {
        // Framed: load all structure rows
        const [{ data: cabs }, { data: backs }, { data: cols }, { data: mi }] = await Promise.all([
          supabase
            .from("job_cabinets")
            .select("kind, height, depth, width, uprights, returns, width_count, linear_to_finish, corner_count")
            .eq("job_id", jid)
            .order("position"),
          supabase
            .from("job_backwalls")
            .select("height, width, uprights, linear_to_finish, corner_count")
            .eq("job_id", jid)
            .order("position"),
          supabase
            .from("job_columns")
            .select("height, support_bracket_length, support_bracket_count")
            .eq("job_id", jid)
            .order("position"),
          supabase
            .from("job_manual_inputs")
            .select("schluter_sticks")
            .eq("job_id", jid)
            .maybeSingle(),
        ]);

        const input: JobInput = {
          takeoffName: (job.takeoff_name as string) ?? est?.name ?? "Takeoff",
          cabinets: ((cabs ?? []) as Array<Record<string, unknown>>).map((r) => ({
            kind: r.kind as "2x2" | "2x3",
            height: r.height == null ? undefined : Number(r.height),
            depth: r.depth == null ? undefined : Number(r.depth),
            width: r.width == null ? undefined : Number(r.width),
            uprights: r.uprights == null ? undefined : Number(r.uprights),
            returns: r.returns == null ? undefined : Number(r.returns),
            widthCount: r.width_count == null ? undefined : Number(r.width_count),
            linearToFinish: r.linear_to_finish == null ? undefined : Number(r.linear_to_finish),
            cornerCount: r.corner_count == null ? undefined : Number(r.corner_count),
          })),
          backwalls: ((backs ?? []) as Array<Record<string, unknown>>).map((r) => ({
            height: r.height == null ? undefined : Number(r.height),
            width: r.width == null ? undefined : Number(r.width),
            uprights: r.uprights == null ? undefined : Number(r.uprights),
            linearToFinish: r.linear_to_finish == null ? undefined : Number(r.linear_to_finish),
            cornerCount: r.corner_count == null ? undefined : Number(r.corner_count),
          })),
          columns: ((cols ?? []) as Array<Record<string, unknown>>).map((r) => ({
            height: r.height == null ? undefined : Number(r.height),
            supportBracketLength:
              r.support_bracket_length == null ? undefined : Number(r.support_bracket_length),
            supportBracketCount:
              r.support_bracket_count == null ? undefined : Number(r.support_bracket_count),
          })),
          finishes: {
            stone: !!job.finish_stone,
            normalTile: !!job.finish_normal_tile,
            largeFormatTile: !!job.finish_large_format_tile,
          },
          tileWastePct: job.tile_waste_pct == null ? undefined : Number(job.tile_waste_pct),
          largeFormat: job.finish_large_format_tile
            ? {
                tileWidthIn:
                  job.lf_tile_width_in == null ? undefined : Number(job.lf_tile_width_in),
                tileHeightIn:
                  job.lf_tile_height_in == null ? undefined : Number(job.lf_tile_height_in),
                wasteExtraPieces:
                  job.lf_waste_extra_pieces == null
                    ? undefined
                    : Number(job.lf_waste_extra_pieces),
              }
            : undefined,
          backsplash: bs
            ? {
                type: bs.type as "A" | "B" | "C" | "D",
                backsplashHeight: bs.backsplash_height == null ? undefined : Number(bs.backsplash_height),
                totalWidth: bs.total_width == null ? undefined : Number(bs.total_width),
                grillWidth: bs.grill_width == null ? undefined : Number(bs.grill_width),
                grillHeight: bs.grill_height == null ? undefined : Number(bs.grill_height),
                ceilingHeight: bs.ceiling_height == null ? undefined : Number(bs.ceiling_height),
                ...(bs.tile_waste_pct == null ? {} : { tileWastePct: Number(bs.tile_waste_pct) }),
              }
            : undefined,
          manual: {
            ...(mi?.schluter_sticks != null
              ? { schluterSticks: Number(mi.schluter_sticks) }
              : {}),
            ...manualCt,
          },
        };

        const result = calculateTakeoff(input);

        // Clean-core pricing
        const { data: mats, error: matsErr } = await supabase
          .from("materials")
          .select("id, name")
          .in("name", CLEAN_CORE_NAMES);
        if (matsErr) throw new Error("materials read failed: " + matsErr.message);
        if (!mats || mats.length === 0) throw new Error("No clean-core materials found.");

        const matIds = mats.map((m) => m.id as string);
        const { data: prc, error: prcErr } = await supabase
          .from("material_prices")
          .select("material_id, unit_cost")
          .eq("is_current", true)
          .in("material_id", matIds);
        if (prcErr) throw prcErr;

        const priceByMat = new Map<string, number>(
          (prc ?? []).map((p) => [p.material_id as string, Number(p.unit_cost)]),
        );
        const prices: Record<string, number> = {};
        for (const m of mats) {
          idByName[m.name as string] = m.id as string;
          const p = priceByMat.get(m.id as string);
          if (p != null) prices[m.name as string] = p;
        }
        allLines.push(...priceLineItems(result, { prices, markups }).lines);

        // Stone
        if (result.stoneFlatsSf != null || result.stoneCorners != null) {
          const { data: stoneCat, error: sErr } = await supabase
            .from("stone_catalog")
            .select("kind, price_per_sf, material_id");
          if (sErr) throw sErr;
          const flats = (stoneCat ?? []).find((s) => s.kind === "flats");
          const corners = (stoneCat ?? []).find((s) => s.kind === "corners");
          if (flats && corners) {
            allLines.push(
              ...priceStone(
                result,
                {
                  flatsPricePerSf: Number(flats.price_per_sf),
                  cornerPricePerSf: Number(corners.price_per_sf),
                  cornerCoverageSf: STONE_CORNER_COVERAGE_SF,
                },
                markups,
              ),
            );
            if (flats.material_id) idByName["Stone flats"] = flats.material_id as string;
            if (corners.material_id) idByName["Stone corners"] = corners.material_id as string;
          }
        }

        // Tile (finish)
        if (result.normalTileSf != null || result.largeFormatTileSf != null) {
          const { data: tileCat, error: tErr } = await supabase
            .from("tile_catalog")
            .select("tile_type, price_per_sf");
          if (tErr) throw new Error("tile_catalog read failed: " + tErr.message);
          const nt = tileCat?.find((t) => t.tile_type === "normal");
          const lft = tileCat?.find((t) => t.tile_type === "large_format");
          if (nt && lft) {
            allLines.push(
              ...priceTile(
                result,
                {
                  normalPricePerSf: Number(nt.price_per_sf),
                  largeFormatPricePerSf: Number(lft.price_per_sf),
                },
                markups,
              ),
            );
          }
        }

        // Backsplash
        if (result.backsplash) {
          const { data: bsCat, error: bcErr } = await supabase
            .from("backsplash_catalog")
            .select("material, price_per_sf");
          if (bcErr) throw new Error("backsplash_catalog read failed: " + bcErr.message);
          const rate = (m: string) =>
            Number((bsCat ?? []).find((r) => r.material === m)?.price_per_sf);
          allLines.push(
            ...priceBacksplash(
              result.backsplash,
              {
                tilePerSf: rate("tile"),
                granitePerSf: rate("granite"),
                stonePerSf: rate("stone"),
              },
              markups,
              {
                totalWidth: bs?.total_width == null ? undefined : Number(bs.total_width),
                backsplashHeight: bs?.backsplash_height == null ? undefined : Number(bs.backsplash_height),
                grillWidth: bs?.grill_width == null ? undefined : Number(bs.grill_width),
                grillHeight: bs?.grill_height == null ? undefined : Number(bs.grill_height),
              },
            ),
          );
        }

        // Schluter
        if (result.schluterSticks && prices["Schluter strip"] != null) {
          allLines.push(
            ...priceSchluter(result.schluterSticks, prices["Schluter strip"], markups),
          );
        }

        // Countertop — NEVER pass result.totalGraniteSf; backsplash owns that.
        if (ctRate != null) {
          allLines.push(
            ...priceCountertop(
              { graniteTopsSf: result.graniteTopsSf, graniteRiserSf: result.graniteRiserSf },
              ctRate,
              ctTypeLabel,
              ctLevelLabel,
              markups,
            ),
          );
        }
      }

      // Plumbing fixture inputs are read in the trades block below and reused
      // by the standard items block; declared here so both blocks can see it.
      let plumbingFixtures: {
        sinkChoice: "standard" | "full" | null;
        faucetChoice: "standard" | "allowance" | null;
        faucetAllowanceAmount: number | null;
      } = { sinkChoice: null, faucetChoice: null, faucetAllowanceAmount: null };

      // Trades — no engine dependency; read trade rows for both job types.
      {
        const [
          { data: eRow, error: eErr },
          { data: eAdd, error: eAErr },
          { data: gRow, error: gErr },
          { data: pRow, error: pErr },
        ] = await Promise.all([
          supabase.from("job_electric").select("amount").eq("job_id", jid).maybeSingle(),
          supabase.from("job_electric_addons").select("id, label, amount, unit").eq("job_id", jid),
          supabase.from("job_gas").select("amount").eq("job_id", jid).maybeSingle(),
          supabase
            .from("job_plumbing")
            .select("amount, sink_material_id, faucet_material_id, faucet_allowance_amount")
            .eq("job_id", jid)
            .maybeSingle(),
        ]);
        if (eErr) throw new Error("job_electric read failed: " + eErr.message);
        if (eAErr) throw new Error("job_electric_addons read failed: " + eAErr.message);
        if (gErr) throw new Error("job_gas read failed: " + gErr.message);
        if (pErr) throw new Error("job_plumbing read failed: " + pErr.message);

        const tradesInput: TradeAllowanceInputs = {
          electricAmount: eRow ? Number(eRow.amount ?? 0) : undefined,
          electricAddons: (eAdd ?? []).map((a) => ({
            id: a.id as string,
            label: (a.label as string) ?? "Add-on",
            amount: Number(a.amount ?? 0),
            unit: (a.unit as string | null) ?? undefined,
          })),
          gasAmount: gRow ? Number(gRow.amount ?? 0) : undefined,
          plumbingAmount: pRow ? Number(pRow.amount ?? 0) : undefined,
        };
        allLines.push(...priceTrades(tradesInput, markups));

        // Resolve sink/faucet FK ids → sku → choice for priceStandardItems below.
        if (pRow) {
          const ids = [pRow.sink_material_id, pRow.faucet_material_id].filter(
            (x): x is string => !!x,
          );
          let skuById = new Map<string, string>();
          if (ids.length > 0) {
            const { data: pMats, error: pmErr } = await supabase
              .from("materials")
              .select("id, sku")
              .in("id", ids);
            if (pmErr) throw new Error("materials (plumbing fixtures) read failed: " + pmErr.message);
            skuById = new Map((pMats ?? []).map((m) => [m.id as string, m.sku as string]));
          }
          const sinkSku = pRow.sink_material_id ? skuById.get(pRow.sink_material_id as string) ?? null : null;
          const faucetSku = pRow.faucet_material_id ? skuById.get(pRow.faucet_material_id as string) ?? null : null;
          plumbingFixtures = {
            sinkChoice:
              sinkSku === "PLUMB-SINK-STD" ? "standard"
              : sinkSku === "PLUMB-SINK-FULL" ? "full"
              : null,
            faucetChoice:
              faucetSku === "PLUMB-FAUCET-STD" ? "standard"
              : faucetSku === "PLUMB-FAUCET-ALLOW" ? "allowance"
              : null,
            faucetAllowanceAmount:
              pRow.faucet_allowance_amount == null
                ? null
                : Number(pRow.faucet_allowance_amount),
          };
        }
      }

      // Appliances — billed at snapshot retail (MAP); internal Unit Cost / Margin / Profit
      // reflect Josh's true dealer cost via brand_markup.dealer_discount_pct (snapshotted
      // on the row; fallback to current brand_markup lookup; fallback to 0).
      {
        const { data: aRows, error: aErr } = await supabase
          .from("job_appliances")
          .select("id, item_name, brand, model_number, retail_price_map, quantity, dealer_discount_pct")
          .eq("job_id", jid);
        if (aErr) throw new Error("job_appliances read failed: " + aErr.message);
        const rows = (aRows ?? []) as Array<Record<string, unknown>>;

        // Fallback lookup for rows with NULL snapshot (added before this change).
        const brandsNeedingLookup = Array.from(
          new Set(
            rows
              .filter((r) => r.dealer_discount_pct == null && r.brand != null)
              .map((r) => r.brand as string),
          ),
        );
        const brandDisc = new Map<string, number | null>();
        if (brandsNeedingLookup.length > 0) {
          const { data: bm, error: bmErr } = await supabase
            .from("brand_markup")
            .select("brand, dealer_discount_pct")
            .in("brand", brandsNeedingLookup);
          if (bmErr) throw new Error("brand_markup read failed: " + bmErr.message);
          for (const r of (bm ?? []) as Array<Record<string, unknown>>) {
            brandDisc.set(
              r.brand as string,
              r.dealer_discount_pct == null ? null : Number(r.dealer_discount_pct),
            );
          }
        }

        // Snapshot appliance model_number onto line_items.model_number,
        // keyed by the appliance:<id> calc_reference used below.
        for (const r of rows) {
          const id = r.id as string;
          const mn = (r.model_number as string | null) ?? null;
          modelNumberByRef.set(`appliance:${id}`, mn);
        }

        const items = rows.map((r) => ({
          id: r.id as string,
          itemName: (r.item_name as string) ?? "Appliance",
          brand: (r.brand as string | null) ?? null,
          retailPriceMap: Number(r.retail_price_map ?? 0),
          quantity: Number(r.quantity ?? 1),
        }));
        const applianceLines = priceAppliances(items);

        // Override per-line internal cost numbers with true dealer cost.
        // Customer-facing line_total is unchanged (still qty × MAP).
        for (let i = 0; i < applianceLines.length; i++) {
          const r = rows[i];
          const snap = r.dealer_discount_pct;
          const disc =
            snap != null
              ? Number(snap)
              : (() => {
                  const b = r.brand as string | null;
                  const v = b != null ? brandDisc.get(b) : null;
                  return v == null ? 0 : v;
                })();
          const safeDisc = disc >= 1 ? 0 : disc; // guard against pathological data
          const line = applianceLines[i];
          const retail = line.unitCost; // priceAppliances set this to retail MAP
          line.unitCost = Math.round(retail * (1 - safeDisc) * 100) / 100;
          line.marginPct = safeDisc === 0 ? 0 : safeDisc / (1 - safeDisc);
          // lineTotal intentionally unchanged.
        }
        allLines.push(...applianceLines);
      }


      // Labor — MANY rows per version; per-version adjustment lives on jobs.
      {
        const [{ data: lRows, error: lErr }, { data: adjRow, error: adjErr }] =
          await Promise.all([
            supabase
              .from("job_labor")
              .select("id, label, labor_days, day_rate, sort_order")
              .eq("job_id", jid)
              .order("sort_order"),
            supabase
              .from("jobs")
              .select("labor_difficulty_travel_adjustment")
              .eq("id", jid)
              .maybeSingle(),
          ]);
        if (lErr) throw new Error("job_labor read failed: " + lErr.message);
        if (adjErr) throw new Error("jobs adjustment read failed: " + adjErr.message);
        const laborRows = ((lRows ?? []) as Array<Record<string, unknown>>).map((r) => ({
          id: r.id as string,
          label: ((r.label as string | null) ?? "").trim() || "Labor",
          laborDays: r.labor_days == null ? 0 : Number(r.labor_days),
          dayRate: r.day_rate == null ? 0 : Number(r.day_rate),
        }));
        const laborAdj =
          (adjRow as { labor_difficulty_travel_adjustment: number | null } | null)
            ?.labor_difficulty_travel_adjustment ?? 0;
        allLines.push(...priceLabor(laborRows, Number(laborAdj), markups));
      }


      // Standard items — universal nails catch-all (always) + HDPE inclusions
      // (HDPE only). No engine dependency; reads hdpe_job_inputs directly.
      if (jtPath !== "blank") {
        const stdJobType: "framed_finished" | "hdpe_composite" = jtPath;
        let hdpeInputs: {
          drawerCount?: number | null;
          trashPulloutCount?: number | null;
          pvcLedgerIncluded?: boolean | null;
          cabinetHardwareAllowanceAmount?: number | null;
        } | undefined;
        if (jtPath === "hdpe_composite") {
          const { data: hi, error: hiErr } = await supabase
            .from("hdpe_job_inputs")
            .select("drawer_count, trash_pullout_count, pvc_ledger_included, cabinet_hardware_allowance_amount")
            .eq("job_id", jid)
            .maybeSingle();
          if (hiErr) throw new Error("hdpe_job_inputs read failed: " + hiErr.message);
          const r = (hi ?? {}) as Record<string, unknown>;
          hdpeInputs = {
            drawerCount: r.drawer_count == null ? 0 : Number(r.drawer_count),
            trashPulloutCount: r.trash_pullout_count == null ? 0 : Number(r.trash_pullout_count),
            pvcLedgerIncluded: !!r.pvc_ledger_included,
            cabinetHardwareAllowanceAmount:
              r.cabinet_hardware_allowance_amount == null
                ? 0
                : Number(r.cabinet_hardware_allowance_amount),
          };
        }

        // Collect names that priceStandardItems will look up (fixed-cost lines only).
        const stdNames: string[] = ["Nails, screws, hardware & misc material"];
        if (jtPath === "hdpe_composite") {
          if ((hdpeInputs?.drawerCount ?? 0) > 0) stdNames.push("Drawer slides (stainless)");
          if ((hdpeInputs?.trashPulloutCount ?? 0) > 0) stdNames.push("Trash-pullout slides (stainless)");
          if (hdpeInputs?.pvcLedgerIncluded) stdNames.push("PVC ledger for cabinet mounting");
        }
        // Plumbing fixtures — fixed-cost lines need a price lookup.
        if (plumbingFixtures.sinkChoice === "standard") stdNames.push("Standard sink (bar/prep)");
        if (plumbingFixtures.sinkChoice === "full") stdNames.push("Full-size kitchen sink");
        if (plumbingFixtures.faucetChoice === "standard") stdNames.push("Standard faucet");

        // Allowance lines need material_id resolution but NOT a price lookup.
        const extraAllowNames: string[] = [];
        if (jtPath === "hdpe_composite") extraAllowNames.push("Cabinet hardware allowance");
        if (plumbingFixtures.faucetChoice === "allowance") extraAllowNames.push("Faucet allowance");
        const allNames = Array.from(new Set([...stdNames, ...extraAllowNames]));

        const { data: stdMats, error: smErr } = await supabase
          .from("materials")
          .select("id, name")
          .in("name", allNames);
        if (smErr) throw new Error("materials read failed: " + smErr.message);
        const stdMatIds = (stdMats ?? []).map((m) => m.id as string);
        const { data: stdPrc, error: spErr } = await supabase
          .from("material_prices")
          .select("material_id, unit_cost")
          .eq("is_current", true)
          .in("material_id", stdMatIds);
        if (spErr) throw new Error("material_prices read failed: " + spErr.message);
        const stdPriceByMat = new Map<string, number>(
          (stdPrc ?? []).map((p) => [p.material_id as string, Number(p.unit_cost)]),
        );
        const stdPrices: Record<string, number> = {};
        for (const m of stdMats ?? []) {
          const nm = m.name as string;
          idByName[nm] = m.id as string;
          const c = stdPriceByMat.get(m.id as string);
          if (c != null) stdPrices[nm] = c;
        }

        const stdLines = priceStandardItems({
          jobType: stdJobType,
          prices: stdPrices,
          markups,
          ...(hdpeInputs ? { hdpe: hdpeInputs } : {}),
          plumbing: {
            sinkChoice: plumbingFixtures.sinkChoice,
            faucetChoice: plumbingFixtures.faucetChoice,
            faucetAllowanceAmount: plumbingFixtures.faucetAllowanceAmount,
          },
        });
        allLines.push(...stdLines);
      }

      // Customer-document grouping: co-locate the plumbing trade hook-up
      // allowance and the sink/faucet fixture lines under a single "Plumbing"
      // heading. The frozen pricing modules emit these into different sections
      // ("trades" vs "materials"); we rebrand at the persistence layer only.
      for (const l of allLines) {
        if (
          l.calcReference === "trade:plumbing" ||
          l.calcReference === "plumbing:sink" ||
          l.calcReference === "plumbing:faucet"
        ) {
          l.section = "plumbing";
        }
      }







      // Upsert by calc_reference: match existing computed rows, update them; insert new; delete leftover.
      // Respect override-lock: if is_overridden, only refresh computed_* columns; leave canonical values.
      const { data: existing, error: exErr } = await supabase
        .from("line_items")
        .select("id, calc_reference, is_overridden")
        .eq("job_id", jid)
        .eq("line_source", "computed");
      if (exErr) throw new Error("line_items read failed: " + exErr.message);

      const existingByRef = new Map<string, { id: string; is_overridden: boolean }>();
      const orphanIds: string[] = [];
      for (const r of (existing ?? []) as { id: string; calc_reference: string | null; is_overridden: boolean }[]) {
        if (r.calc_reference) existingByRef.set(r.calc_reference, { id: r.id, is_overridden: !!r.is_overridden });
        else orphanIds.push(r.id);
      }

      const newRefs = new Set(allLines.map((l) => l.calcReference));
      const toDelete = [
        ...orphanIds,
        ...Array.from(existingByRef.entries())
          .filter(([ref]) => !newRefs.has(ref))
          .map(([, v]) => v.id),
      ];

      for (const line of allLines) {
        const existingRow = existingByRef.get(line.calcReference);
        const isCountertop = line.calcReference.startsWith("countertop:");
        const basePayload: Record<string, unknown> = {
          job_id: jid,
          line_source: "computed",
          section: line.section,
          sort_order: line.sortOrder,
          description: line.description,
          unit: line.unit,
          computed_quantity: line.quantity,
          computed_unit_cost: line.unitCost,
          computed_margin_pct: line.marginPct,
          calc_reference: line.calcReference,
          material_id: idByName[line.materialName] ?? null,
          model_number: modelNumberByRef.get(line.calcReference) ?? null,
        };
        // Default show_price/show_cost stay FALSE for all lines (DB default);
        // Josh toggles per-line visibility manually.
        if (existingRow) {
          const payload = existingRow.is_overridden
            ? basePayload
            : {
                ...basePayload,
                quantity: line.quantity,
                unit_cost: line.unitCost,
                margin_pct: line.marginPct,
                line_total: line.lineTotal,
              };
          const { error: uErr } = await supabase
            .from("line_items")
            .update(payload)
            .eq("id", existingRow.id);
          if (uErr) throw new Error("line_items update failed: " + uErr.message);
        } else {
          const insertPayload = {
            ...basePayload,
            quantity: line.quantity,
            unit_cost: line.unitCost,
            margin_pct: line.marginPct,
            line_total: line.lineTotal,
            is_overridden: false,
          };
          const { error: iErr } = await supabase.from("line_items").insert(insertPayload);
          if (iErr) throw new Error("line_items insert failed: " + iErr.message);
        }
      }

      if (toDelete.length) {
        const { error: dErr } = await supabase
          .from("line_items")
          .delete()
          .in("id", toDelete);
        if (dErr) throw new Error("line_items delete failed: " + dErr.message);
      }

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

  const commitEdit = useCallback(
    async (row: LineRow, field: "quantity" | "unit_cost" | "margin_pct", next: number | null) => {
      const v = next == null ? 0 : Number(next);
      const q = field === "quantity" ? v : Number(row.quantity) || 0;
      const uc = field === "unit_cost" ? v : Number(row.unit_cost) || 0;
      const mp = field === "margin_pct" ? v : Number(row.margin_pct) || 0;
      const lt = computeLineTotal(q, uc, mp);
      setLines((prev) =>
        prev.map((r) =>
          r.id === row.id
            ? { ...r, [field]: v, line_total: lt, is_overridden: true }
            : r,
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
        .eq("id", row.id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [],
  );

  const resetRow = useCallback(async (row: LineRow) => {
    const q = Number(row.computed_quantity ?? row.quantity) || 0;
    const uc = Number(row.computed_unit_cost ?? row.unit_cost) || 0;
    const mp = Number(row.computed_margin_pct ?? row.margin_pct) || 0;
    const lt = computeLineTotal(q, uc, mp);
    setLines((prev) =>
      prev.map((r) =>
        r.id === row.id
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
      .eq("id", row.id);
    if (uErr) setError("Reset failed: " + uErr.message);
  }, []);

  const commitText = useCallback(
    async (row: LineRow, field: "description" | "unit", value: string) => {
      setLines((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, [field]: value } : r)),
      );
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ [field]: value })
        .eq("id", row.id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [],
  );

  const commitLabel = useCallback(
    async (row: LineRow, value: string) => {
      const trimmed = value.trim();
      const next = trimmed.length ? trimmed : null;
      if ((row.display_label ?? null) === next) return;
      setLines((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, display_label: next } : r)),
      );
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ display_label: next })
        .eq("id", row.id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [],
  );

  const [extraEditing, setExtraEditing] = useState<Record<string, boolean>>({});
  const commitExtraDetails = useCallback(
    async (row: LineRow, value: string) => {
      const trimmed = value.replace(/\s+$/g, "");
      const next = trimmed.length ? trimmed : null;
      if ((row.extra_details ?? null) === next) return;
      setLines((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, extra_details: next } : r)),
      );
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ extra_details: next })
        .eq("id", row.id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [],
  );

  const addManualLine = useCallback(
    async (section: string, sortOrder: number) => {
      if (!jobId) return;
      const payload = {
        job_id: jobId,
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
    [jobId],
  );

  const deleteRow = useCallback(async (row: LineRow) => {
    const prevLines = lines;
    setLines((prev) => prev.filter((r) => r.id !== row.id));
    const { error: dErr } = await supabase.from("line_items").delete().eq("id", row.id);
    if (dErr) {
      setError("Delete failed: " + dErr.message);
      setLines(prevLines);
    }
  }, [lines]);

  const setDisplayMode = useCallback(
    async (row: LineRow, mode: DisplayMode) => {
      const show_price = mode === "price";
      const show_cost = mode === "cost";
      setLines((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, show_price, show_cost } : r)),
      );
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ show_price, show_cost })
        .eq("id", row.id);
      if (uErr) setError("Save failed: " + uErr.message);
    },
    [],
  );

  const bulkSetDisplayMode = useCallback(
    async (mode: "price" | "cost") => {
      if (!jobId) return;
      const show_price = mode === "price";
      const show_cost = mode === "cost";
      setLines((prev) => prev.map((r) => ({ ...r, show_price, show_cost })));
      const { error: uErr } = await supabase
        .from("line_items")
        .update({ show_price, show_cost })
        .eq("job_id", jobId);
      if (uErr) setError("Bulk update failed: " + uErr.message);
    },
    [jobId],
  );

  const userCategoryByName = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    for (const c of userCategories) m.set(c.name, c);
    return m;
  }, [userCategories]);

  const isRemodelOrOther = jobType === "Remodel" || jobType === "Other";

  const confirmDeleteCategory = useCallback(async () => {
    if (!pendingCatDelete || !jobId) return;
    setDeletingCat(true);
    try {
      const { name, id } = pendingCatDelete;
      const { error: liErr } = await supabase
        .from("line_items")
        .delete()
        .eq("job_id", jobId)
        .eq("section", name);
      if (liErr) throw new Error("Line delete failed: " + liErr.message);

      if (isRemodelOrOther) {
        const { error: lbErr } = await supabase
          .from("job_labor")
          .delete()
          .eq("job_id", jobId)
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
  }, [pendingCatDelete, jobId, isRemodelOrOther]);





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
